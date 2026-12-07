package gg.fearlessforecast.draftlint

import com.intellij.codeInsight.completion.CompletionContributor
import com.intellij.codeInsight.completion.CompletionParameters
import com.intellij.codeInsight.completion.CompletionProvider
import com.intellij.codeInsight.completion.CompletionResultSet
import com.intellij.codeInsight.completion.CompletionType
import com.intellij.codeInsight.lookup.LookupElementBuilder
import com.intellij.patterns.PlatformPatterns
import com.intellij.util.ProcessingContext

/** Completes champion names after `role:` from the series facts; offers nothing while the service is unreachable. */
class DraftCompletionContributor : CompletionContributor() {
    init {
        extend(CompletionType.BASIC, PlatformPatterns.psiElement(DraftTokenTypes.CHAMPION), ChampionProvider())
    }

    private class ChampionProvider : CompletionProvider<CompletionParameters>() {
        override fun addCompletions(parameters: CompletionParameters, context: ProcessingContext, result: CompletionResultSet) {
            val file = parameters.originalFile as? DraftFile ?: return
            val series = file.header?.seriesId ?: return
            val service = DraftLintService.getInstance()
            val facts = service.cachedSeriesFacts(series) ?: run {
                service.prefetchSeriesFacts(series)
                return
            }
            val matcher = result.withPrefixMatcher(typedName(parameters))
            for (champion in champions(facts)) matcher.addElement(LookupElementBuilder.create(champion))
        }

        /** Champion names can contain spaces ("Aurelion Sol"), so the prefix is everything typed after the colon. */
        private fun typedName(parameters: CompletionParameters): String {
            val position = parameters.position
            return position.text.take(parameters.offset - position.textRange.startOffset)
        }

        private fun champions(facts: SeriesFacts): List<String> {
            val pooled = facts.teams.flatMap { team -> team.players.flatMap { player -> player.pool.map { it.champion } } }
            return (facts.champions + pooled).distinct().sorted()
        }
    }
}
