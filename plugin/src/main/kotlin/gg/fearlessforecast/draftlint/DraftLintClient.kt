package gg.fearlessforecast.draftlint

import com.google.gson.Gson
import com.intellij.util.io.HttpRequests
import java.net.URLEncoder
import java.nio.charset.StandardCharsets

/** The two calls of the lint service contract (docs/lint-api.md). */
interface DraftLintClient {
    fun lint(baseUrl: String, series: String, plan: String): LintResponse

    fun seriesFacts(baseUrl: String, series: String): SeriesFacts
}

/** Uses the platform's HttpRequests, so IDE proxy settings apply; any HTTP or JSON failure surfaces as an exception. */
class HttpDraftLintClient : DraftLintClient {
    private val gson = Gson()

    override fun lint(baseUrl: String, series: String, plan: String): LintResponse {
        val payload = gson.toJson(LintRequest(series, plan))
        val body = HttpRequests.post(url(baseUrl, "api/lint"), "application/json")
            .connectTimeout(TIMEOUT_MS)
            .readTimeout(TIMEOUT_MS)
            .connect { request ->
                request.write(payload)
                request.readString()
            }
        return parse(body, LintResponse::class.java)
    }

    override fun seriesFacts(baseUrl: String, series: String): SeriesFacts {
        val encoded = URLEncoder.encode(series, StandardCharsets.UTF_8)
        val body = HttpRequests.request(url(baseUrl, "api/series/$encoded"))
            .connectTimeout(TIMEOUT_MS)
            .readTimeout(TIMEOUT_MS)
            .readString()
        return parse(body, SeriesFacts::class.java)
    }

    private fun <T : Any> parse(body: String, type: Class<T>): T =
        checkNotNull(gson.fromJson(body, type)) { "Empty response from the Draft Linter service" }

    private fun url(baseUrl: String, path: String): String = "${baseUrl.trimEnd('/')}/$path"

    private data class LintRequest(val series: String, val plan: String)

    private companion object {
        const val TIMEOUT_MS = 5_000
    }
}
