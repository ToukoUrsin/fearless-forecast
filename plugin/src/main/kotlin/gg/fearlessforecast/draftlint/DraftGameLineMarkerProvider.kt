package gg.fearlessforecast.draftlint

import com.intellij.codeInsight.daemon.GutterIconNavigationHandler
import com.intellij.codeInsight.daemon.LineMarkerInfo
import com.intellij.codeInsight.daemon.LineMarkerProviderDescriptor
import com.intellij.icons.AllIcons
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.editor.markup.GutterIconRenderer
import com.intellij.openapi.progress.ProgressIndicator
import com.intellij.openapi.progress.Task
import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.MessageType
import com.intellij.openapi.ui.popup.Balloon
import com.intellij.openapi.ui.popup.JBPopupFactory
import com.intellij.psi.PsiElement
import com.intellij.ui.awt.RelativePoint
import java.awt.event.MouseEvent
import java.util.function.Supplier
import javax.swing.Icon

/** A gutter icon on every `game N` line; clicking it shows what was already banned and picked before that game. */
class DraftGameLineMarkerProvider : LineMarkerProviderDescriptor() {
    override fun getName(): String = "Draft game facts"

    override fun getIcon(): Icon = AllIcons.General.Information

    override fun getLineMarkerInfo(element: PsiElement): LineMarkerInfo<*>? {
        if (element.node.elementType != DraftTokenTypes.GAME) return null
        val game = element.parent as? DraftGame ?: return null
        val number = game.number ?: return null
        return LineMarkerInfo(
            element,
            element.textRange,
            icon,
            { "Series facts before game $number" },
            GutterIconNavigationHandler<PsiElement> { event, target -> showFacts(event, target, number) },
            GutterIconRenderer.Alignment.LEFT,
            Supplier { "Series facts before game $number" },
        )
    }

    private fun showFacts(event: MouseEvent, element: PsiElement, number: Int) {
        val file = element.containingFile as? DraftFile ?: return
        val series = file.header?.seriesId ?: return
        val playedThrough = file.playedThrough
        loadInBackground(file.project, "Loading series $series") {
            val facts = DraftLintService.getInstance().seriesFactsOrNull(series)
            val html = facts?.let { GameFacts.describe(it, number, playedThrough) } ?: "Draft Linter service unreachable"
            ApplicationManager.getApplication().invokeLater {
                JBPopupFactory.getInstance()
                    .createHtmlTextBalloonBuilder(html, MessageType.INFO, null)
                    .createBalloon()
                    .show(RelativePoint(event), Balloon.Position.atRight)
            }
        }
    }

    private fun loadInBackground(project: Project, title: String, action: () -> Unit) {
        object : Task.Backgroundable(project, title, false) {
            override fun run(indicator: ProgressIndicator) = action()
        }.queue()
    }
}

/** Renders the played games before [gameNumber]; games after the plan's "played through" marker stay hidden. */
object GameFacts {
    fun describe(facts: SeriesFacts, gameNumber: Int, playedThrough: Int?): String {
        val lastShown = minOf(gameNumber - 1, playedThrough ?: Int.MAX_VALUE)
        val games = facts.games.filter { it.number <= lastShown }.sortedBy { it.number }
        if (games.isEmpty()) return "<b>Game $gameNumber</b><br>No games played before it in this series."
        return buildString {
            append("<b>Before game $gameNumber</b>")
            for (game in games) {
                append("<br><br><b>Game ${game.number}</b>")
                for (team in game.teams) {
                    append("<br>${escape(team.name)} picked ${names(team.picks.map { it.champion })}")
                    append("<br>${escape(team.name)} banned ${names(team.bans.map { it.champion })}")
                }
            }
        }
    }

    private fun names(champions: List<String>): String =
        champions.joinToString(", ") { escape(it) }.ifEmpty { "nothing" }

    private fun escape(text: String): String =
        text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
}
