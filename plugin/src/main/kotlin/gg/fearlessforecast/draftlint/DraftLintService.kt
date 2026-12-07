package gg.fearlessforecast.draftlint

import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service
import com.intellij.openapi.diagnostic.thisLogger
import com.intellij.openapi.progress.ProcessCanceledException
import com.intellij.openapi.Disposable
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.atomic.AtomicLong

/** Talks to the lint service and caches answers by plan content, so re-highlighting an unchanged file costs nothing. */
@Service(Service.Level.APP)
class DraftLintService : Disposable {
    @Volatile
    var client: DraftLintClient = HttpDraftLintClient()

    private val lintCache = BoundedCache<LintResponse>()
    private val factsCache = BoundedCache<SeriesFacts>()
    private val pendingFacts = ConcurrentHashMap.newKeySet<String>()
    private val cacheGeneration = AtomicLong()
    private val networkExecutor = Executors.newFixedThreadPool(4) { runnable ->
        Thread(runnable, "Draft Linter network").apply { isDaemon = true }
    }

    fun lint(text: String): LintResponse {
        val baseUrl = DraftLintSettings.getInstance().baseUrl
        return lintCache.getOrPut(sha256("$baseUrl\n$text")) { client.lint(baseUrl, seriesId(text), text) }
    }

    fun lintAsync(text: String): Future<LintResponse> = networkExecutor.submit(Callable { lint(text) })

    fun seriesFacts(series: String): SeriesFacts {
        val baseUrl = DraftLintSettings.getInstance().baseUrl
        return factsCache.getOrPut(factsKey(baseUrl, series)) { client.seriesFacts(baseUrl, series) }
    }

    /** Returns only facts already in memory; completion must never wait for the service. */
    fun cachedSeriesFacts(series: String): SeriesFacts? {
        val baseUrl = DraftLintSettings.getInstance().baseUrl
        return factsCache.get(factsKey(baseUrl, series))
    }

    /** Warms the completion cache without doing network work on the completion thread. */
    fun prefetchSeriesFacts(series: String) {
        val baseUrl = DraftLintSettings.getInstance().baseUrl
        val key = factsKey(baseUrl, series)
        val generation = cacheGeneration.get()
        val pendingKey = "$generation\n$key"
        val requestClient = client
        if (factsCache.get(key) != null || !pendingFacts.add(pendingKey)) return
        networkExecutor.execute {
            try {
                val facts = requestClient.seriesFacts(baseUrl, series)
                if (cacheGeneration.get() == generation) factsCache.put(key, facts)
            } catch (_: ProcessCanceledException) {
                // A canceled background prefetch can be retried on the next completion request.
            } catch (failure: Exception) {
                thisLogger().info("Series facts for $series unavailable", failure)
            } finally {
                pendingFacts.remove(pendingKey)
            }
        }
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
        cacheGeneration.incrementAndGet()
        pendingFacts.clear()
        lintCache.clear()
        factsCache.clear()
    }

    override fun dispose() {
        networkExecutor.shutdownNow()
    }

    private fun seriesId(text: String): String = SERIES_HEADER.find(text)?.groupValues?.get(1).orEmpty()

    private fun factsKey(baseUrl: String, series: String): String = "$baseUrl\n$series"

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

        fun get(key: String): V? = synchronized(entries) { entries[key] }

        fun put(key: String, value: V) = synchronized(entries) { entries[key] = value }

        fun clear() = synchronized(entries) { entries.clear() }
    }

    companion object {
        private const val MAX_ENTRIES = 64
        private val SERIES_HEADER = Regex("(?m)^\\s*series\\s+(\\S+)")

        fun getInstance(): DraftLintService = service()
    }
}
