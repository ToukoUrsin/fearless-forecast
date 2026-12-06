package gg.fearlessforecast.draftlint

import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service
import com.intellij.openapi.diagnostic.thisLogger
import com.intellij.openapi.progress.ProcessCanceledException
import java.nio.charset.StandardCharsets
import java.security.MessageDigest

/** Talks to the lint service and caches answers by plan content, so re-highlighting an unchanged file costs nothing. */
@Service(Service.Level.APP)
class DraftLintService {
    @Volatile
    var client: DraftLintClient = HttpDraftLintClient()

    private val lintCache = BoundedCache<LintResponse>()
    private val factsCache = BoundedCache<SeriesFacts>()

    fun lint(text: String): LintResponse {
        val baseUrl = DraftLintSettings.getInstance().baseUrl
        return lintCache.getOrPut(sha256("$baseUrl\n$text")) { client.lint(baseUrl, seriesId(text), text) }
    }

    fun seriesFacts(series: String): SeriesFacts {
        val baseUrl = DraftLintSettings.getInstance().baseUrl
        return factsCache.getOrPut("$baseUrl\n$series") { client.seriesFacts(baseUrl, series) }
    }

    /** Series facts, or null when the service cannot be reached; cancellation still propagates. */
    fun seriesFactsOrNull(series: String): SeriesFacts? = try {
        seriesFacts(series)
    } catch (cancelled: ProcessCanceledException) {
        throw cancelled
    } catch (failure: Exception) {
        thisLogger().info("Series facts for $series unavailable", failure)
        null
    }

    fun clearCaches() {
        lintCache.clear()
        factsCache.clear()
    }

    private fun seriesId(text: String): String = SERIES_HEADER.find(text)?.groupValues?.get(1).orEmpty()

    private fun sha256(text: String): String = MessageDigest.getInstance("SHA-256")
        .digest(text.toByteArray(StandardCharsets.UTF_8))
        .joinToString("") { "%02x".format(it) }

    private class BoundedCache<V : Any> {
        private val entries = object : LinkedHashMap<String, V>(16, 0.75f, true) {
            override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, V>): Boolean = size > MAX_ENTRIES
        }

        fun getOrPut(key: String, compute: () -> V): V {
            synchronized(entries) { entries[key] }?.let { return it }
            val value = compute()
            synchronized(entries) { entries[key] = value }
            return value
        }

        fun clear() = synchronized(entries) { entries.clear() }
    }

    companion object {
        private const val MAX_ENTRIES = 64
        private val SERIES_HEADER = Regex("(?m)^\\s*series\\s+(\\S+)")

        fun getInstance(): DraftLintService = service()
    }
}
