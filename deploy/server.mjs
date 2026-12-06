import { access, readFile, stat } from "node:fs/promises";
import { createServer as httpServer } from "node:http";
import { gzipSync } from "node:zlib";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { lint, parsePlan, summary } from "../web/js/lint.js";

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

async function readJson(req) {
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
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.status = 400;
    throw error;
  }
}

async function api(req, res, url, lintDir, repeatRate) {
  if (url.pathname === "/api/lint" && req.method === "POST") {
    try {
      const body = await readJson(req);
      if (!body || typeof body.series !== "string" || typeof body.plan !== "string" || !safeId(body.series)) {
        return sendJson(res, 400, { error: "Expected a series id and plan text." });
      }
      const facts = JSON.parse(await readFile(resolve(lintDir, `${body.series}.json`), "utf8"));
      const diagnostics = lint(parsePlan(body.plan), facts, { repeatRate: await repeatRate() });
      return sendJson(res, 200, { series: body.series, diagnostics, summary: summary(diagnostics) });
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

export function createServer({ webRoot = DEFAULT_WEB, lintDir = DEFAULT_LINT, numbersPath = null } = {}) {
  const root = resolve(webRoot);
  const data = resolve(lintDir);
  const numbers = resolve(numbersPath || resolve(root, "data/numbers.json"));
  let repeatRatePromise;
  const repeatRate = () => {
    repeatRatePromise ||= readFile(numbers, "utf8").then((text) => {
      const value = Number(JSON.parse(text).lint?.methods?.repeat_ban?.precision);
      return Number.isFinite(value) ? value : null;
    }).catch(() => null);
    return repeatRatePromise;
  };
  return httpServer(async (req, res) => {
    let url;
    try {
      url = new URL(req.url, "http://localhost");
    } catch {
      return notFound(res, root, req.method);
    }
    try {
      if (await api(req, res, url, data, repeatRate) !== false) return;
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