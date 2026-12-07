import { access, readFile, stat } from "node:fs/promises";
import { createServer as httpServer } from "node:http";
import { gzipSync } from "node:zlib";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { lint, lintNext, nextSeriesFacts, parsePlan, sortDiagnostics, summary } from "../web/js/lint.js";
import { forecastForm, forecastRate, formFile, formGame, planForecasts } from "../web/js/lint-forecast.js";
import { prepare } from "../web/js/model.js";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const DEFAULT_WEB = resolve(HERE, "../web");
const DEFAULT_LINT = resolve(DEFAULT_WEB, "data/lint");
const BODY_LIMIT = 1024 * 1024;
const TYPES = {
  ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8", ".ico": "image/x-icon",
  ".js": "application/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8", ".woff": "font/woff", ".woff2": "font/woff2",
};
const GZIP_TYPES = new Set(["text/css; charset=utf-8", "application/javascript; charset=utf-8", "application/json; charset=utf-8",
  "image/svg+xml"]);

function send(res, status, body, type, headers = {}) {
  res.writeHead(status, { "Content-Type": type, "X-Content-Type-Options": "nosniff", ...headers });
  res.end(body);
}

function sendJson(res, status, body, headers = {}) {
  send(res, status, JSON.stringify(body), "application/json; charset=utf-8", { "Cache-Control": "no-store", ...headers });
}

function safeId(value) {
  return /^[A-Za-z0-9_-]+$/.test(value) && value !== "." && value !== "..";
}

async function readBody(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > BODY_LIMIT) {
      const error = new Error("Request body is too large.");
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

// The request as {series, plan, playedThrough}. JSON: {series, plan} or {series, text}. A text/plain body is a whole
// .draft file: the series comes from its header ("series 3000378 ..." or "series next vs LYON").
async function readRequest(req) {
  const raw = await readBody(req);
  if (/^text\/plain\b/i.test(req.headers["content-type"] || "")) {
    const header = parsePlan(raw);
    if (!header.seriesId) throw badRequest("A text/plain body is a whole .draft file: start it with 'series <id>' or 'series next vs <team>'.");
    return { series: header.seriesId, plan: raw };
  }
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    throw badRequest("Request body must be valid JSON, or a .draft file sent as text/plain.");
  }
  if (body && typeof body === "object" && body.plan === undefined && typeof body.text === "string") return { ...body, plan: body.text };
  return body;
}

// The API returns the fields of the documented schema (docs/lint-api.md); the engine's extra board fields
// (PRESSURE_BAN's game, champion, player, role) stay in the page.
const FIELDS = ["line", "col", "len", "severity", "code", "message", "source", "fixes", "evidence"];

function contract(diagnostics) {
  return diagnostics.map((item) => Object.fromEntries(FIELDS.filter((key) => item[key] !== undefined).map((key) => [key, item[key]])));
}

async function api(req, res, url, lintDir, assets) {
  if (url.pathname === "/api/lint" && req.method === "POST") {
    try {
      const body = await readRequest(req);
      const series = typeof body?.series === "string" ? body.series
        : typeof body?.series === "number" && Number.isSafeInteger(body.series) ? String(body.series) : "";
      if (!body || !series || typeof body.plan !== "string" || !safeId(series)) {
        return sendJson(res, 400, { error: "Expected a series id and plan text." });
      }
      // An upcoming series: "next" (the team from the plan's "series next vs <team>" header) or "next-<team id>". A plan
      // whose header says "series next vs <team>" is linted as that upcoming series whatever id came with it.
      const upcoming = series === "next" || series.startsWith("next-") || parsePlan(body.plan).seriesId === "next";
      const facts = JSON.parse(await readFile(resolve(lintDir, upcoming ? "next.json" : `${series}.json`), "utf8"));
      const through = body.playedThrough;
      if (through !== undefined && through !== null && !(Number.isInteger(through) && through >= 0 && through <= 5)) {
        return sendJson(res, 400, { error: "playedThrough must be an integer from 0 to 5." });
      }
      // A 'played through' header in the plan wins; the JSON field only stands in when the header has none.
      const plan = parsePlan(body.plan, { playedThrough: through ?? null });
      const rates = await assets.lintRates();
      if (upcoming) {
        const team = series.startsWith("next-") ? series.slice("next-".length) : "";
        const diagnostics = lintNext(plan, facts, { rates, team });
        const resolved = nextSeriesFacts(facts, plan.next?.team || team, plan.next?.bestOf);
        if (resolved.facts) diagnostics.push(...await forecastNotes(plan, resolved.facts, series, assets));
        sortDiagnostics(diagnostics);
        return sendJson(res, 200, { series, diagnostics: contract(diagnostics), summary: summary(diagnostics) });
      }
      const diagnostics = lint(plan, facts, { rates });
      diagnostics.push(...await forecastNotes(plan, facts, series, assets));
      sortDiagnostics(diagnostics);
      return sendJson(res, 200, { series, diagnostics: contract(diagnostics), summary: summary(diagnostics) });
    } catch (error) {
      if (error.code === "ENOENT") return sendJson(res, 404, { error: "Series not found." });
      return sendJson(res, error.status || 500, { error: error.status ? error.message : "Could not lint this plan." });
    }
  }
  if (url.pathname.startsWith("/api/lint")) {
    return sendJson(res, 405, { error: "Use POST /api/lint." }, { Allow: "POST" });
  }
  const match = url.pathname.match(/^\/api\/series\/([^/]+)$/);
  if (match && req.method === "GET") {
    let id;
    try {
      id = decodeURIComponent(match[1]);
    } catch {
      return sendJson(res, 404, { error: "Series not found." });
    }
    if (!safeId(id)) return sendJson(res, 404, { error: "Series not found." });
    try {
      const json = await readFile(resolve(lintDir, `${id}.json`));
      return send(res, 200, json, "application/json; charset=utf-8", { "Cache-Control": "public, max-age=300" });
    } catch {
      return sendJson(res, 404, { error: "Series not found." });
    }
  }
  if (url.pathname.startsWith("/api/")) return sendJson(res, 404, { error: "API route not found." });
  return false;
}

// FORECAST_BAN notes from the same model as the board; none when the model, teams or a team are missing. A past series
// reads the form as of the plan's next game (lint/form/, ff/form_export.py) and gets no notes without it: the latest
// form would use games played after the game planned. Only an upcoming series reads the latest form.
async function forecastNotes(plan, facts, series, assets) {
  const forecast = await assets.forecast();
  if (!forecast) return [];
  let snapshot = null;
  if (!facts.next) {
    snapshot = await readFile(resolve(assets.lintDir, "form", formFile(series, formGame(facts, plan))), "utf8")
      .then(JSON.parse).catch(() => null);
    if (!snapshot) return [];
  }
  const setup = forecastForm({ teamsDoc: forecast.teams, snapshot, facts });
  if (!setup) return [];
  return planForecasts({ facts, plan, model: forecast.model, setup, rate: forecastRate(forecast.numbers) }).diagnostics;
}

function readJsonFile(path) {
  return readFile(path, "utf8").then(JSON.parse);
}

async function notFound(res, webRoot, method) {
  try {
    const page = await readFile(resolve(webRoot, "404.html"));
    send(res, 404, method === "HEAD" ? "" : page, TYPES[".html"], { "Cache-Control": "no-cache" });
  } catch {
    send(res, 404, "Not found", "text/plain; charset=utf-8", { "Cache-Control": "no-cache" });
  }
}

async function staticFile(req, res, url, webRoot) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return notFound(res, webRoot, req.method);
  }
  if (pathname === "/404.html") return notFound(res, webRoot, req.method);
  if (pathname === "/") pathname = "/index.html";
  let file = resolve(webRoot, `.${pathname}`);
  if (file !== webRoot && !file.startsWith(`${webRoot}${sep}`)) return notFound(res, webRoot, req.method);
  try {
    if ((await stat(file)).isDirectory()) file = resolve(file, "index.html");
    await access(file);
    const body = await readFile(file);
    const type = TYPES[extname(file).toLowerCase()] || "application/octet-stream";
    const headers = { "Cache-Control": pathname === "/index.html" ? "no-cache"
      : pathname.startsWith("/data/") ? "public, max-age=300"
        : pathname.startsWith("/fonts/") ? "public, max-age=31536000, immutable" : "no-cache" };
    if (req.method !== "HEAD" && body.length >= 512 && GZIP_TYPES.has(type)
      && /\bgzip\b/.test(req.headers["accept-encoding"] || "")) {
      headers["Content-Encoding"] = "gzip";
      headers.Vary = "Accept-Encoding";
      return send(res, 200, gzipSync(body), type, headers);
    }
    return send(res, 200, req.method === "HEAD" ? "" : body, type, headers);
  } catch {
    return notFound(res, webRoot, req.method);
  }
}

export function createServer({ webRoot = DEFAULT_WEB, lintDir = DEFAULT_LINT, numbersPath = null, dataRoot = null } = {}) {
  const root = resolve(webRoot);
  const data = resolve(lintDir);
  const modelData = resolve(dataRoot || resolve(root, "data"));
  const numbers = resolve(numbersPath || resolve(modelData, "numbers.json"));
  let numbersPromise;
  let forecastPromise;
  const numbersDoc = () => (numbersPromise ||= readJsonFile(numbers).catch(() => null));
  const assets = {
    dataRoot: modelData,
    lintDir: data,
    lintRates: async () => (await numbersDoc())?.lint || null,
    forecast: () => (forecastPromise ||= Promise.all([readJsonFile(resolve(modelData, "model.json")),
      readJsonFile(resolve(modelData, "teams.json")), numbersDoc()])
      .then(([model, teams, doc]) => ({ model: prepare(model), teams, numbers: doc })).catch(() => null)),
  };
  return httpServer(async (req, res) => {
    let url;
    try {
      url = new URL(req.url, "http://localhost");
    } catch {
      return notFound(res, root, req.method);
    }
    try {
      if (await api(req, res, url, data, assets) !== false) return;
      if (req.method !== "GET" && req.method !== "HEAD") return notFound(res, root, req.method);
      return await staticFile(req, res, url, root);
    } catch {
      return sendJson(res, 500, { error: "Server error." });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT || 8080);
  createServer().listen(port, "0.0.0.0", () => process.stdout.write(`Fearless Forecast listening on ${port}\n`));
}