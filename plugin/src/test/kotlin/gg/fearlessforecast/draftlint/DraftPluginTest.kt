package gg.fearlessforecast.draftlint

import com.google.gson.Gson
import com.intellij.ide.structureView.TreeBasedStructureViewBuilder
import com.intellij.lang.annotation.HighlightSeverity
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.editor.colors.EditorColorsManager
import com.intellij.openapi.util.Disposer
import com.intellij.psi.PsiErrorElement
import com.intellij.psi.tree.IElementType
import com.intellij.psi.util.PsiTreeUtil
import com.intellij.testFramework.fixtures.BasePlatformTestCase
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

class DraftPluginTest : BasePlatformTestCase() {
    private lateinit var fake: RecordedDraftLintClient
    private lateinit var realClient: DraftLintClient

    override fun getTestDataPath(): String = "src/test/testData"

    override fun setUp() {
        super.setUp()
        val service = DraftLintService.getInstance()
        realClient = service.client
        fake = RecordedDraftLintClient(File(testDataPath))
        service.client = fake
        service.clearCaches()
    }

    override fun tearDown() {
        try {
            DraftLintService.getInstance().client = realClient
            DraftLintService.getInstance().clearCaches()
        } finally {
            super.tearDown()
        }
    }

    fun testParsesSeriesGamesAndPicks() {
        val file = myFixture.configureByFile("week.draft") as DraftFile
        assertNull(PsiTreeUtil.findChildOfType(file, PsiErrorElement::class.java))
        assertEquals("3000378", file.header?.seriesId)
        assertEquals(2, file.playedThrough)
        assertEquals(listOf(3, 4), file.games.map { it.number })
        val firstGame = file.games.first().picks.map { "${it.role}: ${it.champion}" }
        assertEquals(listOf("top: Gnar", "jungle: Vi", "mid: Seraphine", "bot: Varus", "support: Leona"), firstGame)
    }

    fun testReportsMalformedLinesWithParseErrors() {
        val file = myFixture.configureByText(DraftFileType, "series 3000378\ngame 3\njungle Vi\nhello\n")
        val errors = PsiTreeUtil.findChildrenOfType(file, PsiErrorElement::class.java).map { it.errorDescription }
        assertTrue(errors.toString(), "Expected ':'" in errors)
        assertTrue(errors.toString(), errors.any { it.startsWith("Expected 'series") })
    }

    fun testLexerAndHighlighterColourEveryPart() {
        val tokens = lex("series 3000378 # played through 2\ngame 3\nmid: Aurelion Sol\n")
        assertEquals(
            listOf(
                DraftTokenTypes.SERIES, DraftTokenTypes.NUMBER, DraftTokenTypes.COMMENT, DraftTokenTypes.EOL,
                DraftTokenTypes.GAME, DraftTokenTypes.NUMBER, DraftTokenTypes.EOL,
                DraftTokenTypes.ROLE, DraftTokenTypes.COLON, DraftTokenTypes.CHAMPION, DraftTokenTypes.EOL,
            ),
            tokens.map { it.first },
        )
        assertEquals("Aurelion Sol", tokens.single { it.first == DraftTokenTypes.CHAMPION }.second)
        val highlighter = DraftSyntaxHighlighter()
        assertEquals(DraftSyntaxHighlighter.HEADER, highlighter.getTokenHighlights(DraftTokenTypes.GAME).single())
        assertEquals(DraftSyntaxHighlighter.ROLE, highlighter.getTokenHighlights(DraftTokenTypes.ROLE).single())
        assertEquals(DraftSyntaxHighlighter.CHAMPION, highlighter.getTokenHighlights(DraftTokenTypes.CHAMPION).single())
        assertEquals(DraftSyntaxHighlighter.COMMENT, highlighter.getTokenHighlights(DraftTokenTypes.COMMENT).single())
    }

    fun testParsesMatchdayGamesRecordedByHand() {
        val text = "series next vs LYON played through 2\ngame 1 played\nbans: Ahri\nLYON bans: Vi, Ahri, Rakan, phase 2: Lulu\n" +
            "LYON picks: Orianna\nmid: Azir\ngame 2 # played\nTeam Liquid picks:\ngame 3\nmid: Syndra\n"
        val file = myFixture.configureByText(DraftFileType, text) as DraftFile
        assertNull(PsiTreeUtil.findChildOfType(file, PsiErrorElement::class.java))
        assertEquals(listOf(1, 2, 3), file.games.map { it.number })
        assertEquals(2, file.playedThrough)
        val teamLines = file.games.flatMap { game -> game.node.getChildren(null).filter { it.elementType == DraftElementTypes.TEAM_LINE } }
        assertEquals(listOf("LYON bans: Vi, Ahri, Rakan, phase 2: Lulu", "LYON picks: Orianna", "Team Liquid picks:"), teamLines.map { it.text })
        assertEquals(listOf("mid: Azir"), file.games.first().picks.map { "${it.role}: ${it.champion}" })

        val real = myFixture.configureByText(DraftFileType, "series 3000378 played through 4\ngame 5 played\nLYON bans: Vi\n") as DraftFile
        assertNull(PsiTreeUtil.findChildOfType(real, PsiErrorElement::class.java))
        assertEquals("3000378", real.header?.seriesId)
        assertEquals(4, real.playedThrough)

        val bad = myFixture.configureByText(DraftFileType, "series 3000378\ngame 3\nLYON hello: Vi\n")
        val errors = PsiTreeUtil.findChildrenOfType(bad, PsiErrorElement::class.java).map { it.errorDescription }
        assertTrue(errors.toString(), errors.any { it.contains("'<team> bans:'") })
    }

    fun testParsesBansPoolLinesAndTheUpcomingSeriesHeader() {
        val text = "series next vs Team Liquid Alienware bo3\npool Tactical: Jinx, Xayah\ngame 1\nbans: Vi, Nocturne\nmid: Azir\n"
        val file = myFixture.configureByText(DraftFileType, text) as DraftFile
        assertNull(PsiTreeUtil.findChildOfType(file, PsiErrorElement::class.java))
        assertNull(file.header?.seriesId)
        assertEquals(listOf("mid: Azir"), file.games.single().picks.map { "${it.role}: ${it.champion}" })
        val tokens = lex("bans: Vi, Nocturne\n")
        assertEquals(listOf(DraftTokenTypes.BANS, DraftTokenTypes.COLON, DraftTokenTypes.CHAMPION, DraftTokenTypes.EOL), tokens.map { it.first })
        assertEquals("Vi, Nocturne", tokens.single { it.first == DraftTokenTypes.CHAMPION }.second)
        assertEquals(DraftSyntaxHighlighter.HEADER, DraftSyntaxHighlighter().getTokenHighlights(DraftTokenTypes.BANS).single())
        val broken = myFixture.configureByText(DraftFileType, "series 3000378\ngame 3\nbans Vi\n")
        val errors = PsiTreeUtil.findChildrenOfType(broken, PsiErrorElement::class.java).map { it.errorDescription }
        assertTrue(errors.toString(), "Expected ':'" in errors)
    }

    fun testInspectionShowsTheEngineDiagnosticsOnTheLyonPlan() {
        configureLinted("week.draft")
        val problems = myFixture.doHighlighting().filter { it.description != null }
        val vi = problems.single { it.description.startsWith("LYON banned Vi") }
        assertEquals(HighlightSeverity.WARNING, vi.severity)
        assertEquals("Vi", myFixture.file.text.substring(vi.startOffset, vi.endOffset))
        val gnar = problems.single { it.description.startsWith("Gnar was already picked") }
        assertEquals(HighlightSeverity.ERROR, gnar.severity)
        assertEquals("Gnar", myFixture.file.text.substring(gnar.startOffset, gnar.endOffset))
    }

    fun testExternalAnnotatorCallsLintOutsideReadActionAndEdt() {
        configureLinted("week.draft")
        myFixture.doHighlighting()
        assertTrue("The external annotator should call the fake service", fake.lintThreadStates.isNotEmpty())
        assertTrue("Lint must not run inside a read action: ${fake.lintThreadStates}", fake.lintThreadStates.none { it.first })
        assertTrue("Lint must not run on the EDT: ${fake.lintThreadStates}", fake.lintThreadStates.none { it.second })
    }

    fun testInfoDrawsNoSquiggleAndRangesStayInsideTheLine() {
        val text = "series 3000378\ngame 3\nmid: Ahri\n"
        fake.responses[text] = LintResponse(
            series = "3000378",
            diagnostics = listOf(
                LintDiagnostic(3, 6, 4, "info", "META_BAN", "Ahri is on the meta ban list.", "Meta ban list"),
                LintDiagnostic(9, 40, 9, "error", "PLAN_SYNTAX", "Past the end.", "Parser"),
            ),
        )
        myFixture.configureByText(DraftFileType, text)
        myFixture.enableInspections(DraftLintInspection())
        val problems = myFixture.doHighlighting().filter { it.description != null }
        val note = problems.single { it.description == "Ahri is on the meta ban list." }
        assertEquals(HighlightSeverity.INFORMATION, note.severity)
        assertEquals("Ahri", text.substring(note.startOffset, note.endOffset))
        val drawn = note.getTextAttributes(null, EditorColorsManager.getInstance().globalScheme)
        assertTrue("An info note must draw no squiggle: $drawn", drawn == null || (drawn.effectType == null || drawn.effectColor == null) && drawn.backgroundColor == null)
        val clamped = problems.single { it.description == "Past the end." }
        assertTrue(clamped.endOffset <= text.length && clamped.startOffset < clamped.endOffset)
    }

    fun testRepeatBanFixSwapsTheLineAndTheWarningGoes() {
        configureLinted("week.draft")
        myFixture.doHighlighting()
        myFixture.editor.caretModel.moveToOffset(myFixture.file.text.indexOf("Vi\n"))
        myFixture.launchAction(myFixture.findSingleIntention("Swap to Sejuani (Cloud9's jungle, 15 games)"))
        myFixture.checkResultByFile("week-fixed.draft")
        val problems = myFixture.doHighlighting().mapNotNull { it.description }
        assertFalse(problems.toString(), problems.any { it.contains("banned Vi") })
        assertTrue(problems.toString(), problems.any { it.startsWith("Gnar was already picked") })
    }

    fun testRepeatBanFixesKeepEngineOrder() {
        configureLinted("week.draft")
        myFixture.doHighlighting()
        myFixture.editor.caretModel.moveToOffset(myFixture.file.text.indexOf("Vi\n"))
        val expected = Gson().fromJson(File(testDataPath, "week.lint.json").readText(), LintResponse::class.java)
            .diagnostics.single { it.code == "REPEAT_BAN" }.fixes.map { it.label }
        val actual = myFixture.availableIntentions.map { it.text }.filter { it.startsWith("Swap to ") }
        assertEquals(expected, actual)
        assertEquals("Swap to Sejuani (Cloud9's jungle, 15 games)", actual.first())
    }

    fun testFearlessFixOffersTheSamePlayersChampions() {
        configureLinted("week.draft")
        myFixture.doHighlighting()
        myFixture.editor.caretModel.moveToOffset(myFixture.file.text.indexOf("Gnar"))
        val labels = myFixture.availableIntentions.map { it.text }
        assertTrue(labels.toString(), "Swap to Renekton (Cloud9's top, 20 games)" in labels)
        myFixture.launchAction(myFixture.findSingleIntention("Swap to Ambessa (Cloud9's top, 16 games)"))
        assertTrue(myFixture.editor.document.text.contains("game 3\ntop: Ambessa\n"))
    }

    fun testUnreachableServiceGivesOneWeakWarningAndNoException() {
        fake.offline = true
        configureLinted("week.draft")
        val problems = myFixture.doHighlighting().filter { it.description != null }
        val unreachable = problems.single()
        assertEquals("Draft Linter service unreachable", unreachable.description)
        assertEquals(HighlightSeverity.WEAK_WARNING, unreachable.severity)
        assertEquals(0, unreachable.startOffset)
    }

    fun testLintAnswersAreCachedByContent() {
        val text = File(testDataPath, "week.draft").readText()
        val service = DraftLintService.getInstance()
        service.lint(text)
        service.lint(text)
        assertEquals(1, fake.lintCalls)
        service.lint("$text\n")
        assertEquals(2, fake.lintCalls)
    }

    fun testCompletesChampionNamesFromTheSeries() {
        myFixture.configureByText(DraftFileType, "series 3000378\ngame 3\nmid: Se<caret>\n")
        myFixture.enableInspections(DraftLintInspection())
        myFixture.doHighlighting()
        assertTrue(fake.factsLoaded.await(5, TimeUnit.SECONDS))
        val names = myFixture.completeBasic().map { it.lookupString }
        assertTrue(names.toString(), names.containsAll(listOf("Sejuani", "Seraphine")))
    }

    fun testCompletionKeepsSpacesInChampionNames() {
        myFixture.configureByText(DraftFileType, "series 3000378\ngame 3\nmid: Aurelion S<caret>\n")
        myFixture.enableInspections(DraftLintInspection())
        myFixture.doHighlighting()
        assertTrue(fake.factsLoaded.await(5, TimeUnit.SECONDS))
        myFixture.completeBasic()
        assertEquals("series 3000378\ngame 3\nmid: Aurelion Sol\n", myFixture.editor.document.text)
    }

    fun testStructureViewListsGamesAndPicks() {
        val file = myFixture.configureByFile("week.draft")
        val builder = DraftStructureViewFactory().getStructureViewBuilder(file) as TreeBasedStructureViewBuilder
        val model = builder.createStructureViewModel(null)
        try {
            val games = model.root.children
            assertEquals(listOf("Game 3", "Game 4"), games.map { it.presentation.presentableText })
            assertEquals("top: Gnar", games.first().children.first().presentation.presentableText)
            assertEquals(3, games.last().children.size)
        } finally {
            Disposer.dispose(model)
        }
    }

    fun testGutterIconOnEveryGameLine() {
        myFixture.configureByFile("week.draft")
        val tooltips = myFixture.findAllGutters().mapNotNull { it.tooltipText }.sorted()
        assertEquals(listOf("Series facts before game 3", "Series facts before game 4"), tooltips)
    }

    fun testGameFactsShowOnlyGamesAlreadyPlayed() {
        val facts = fake.seriesFacts("", "3000378")
        val beforeGame3 = GameFacts.describe(facts, 3, 2)
        assertTrue(beforeGame3, beforeGame3.contains("<b>Game 1</b>") && beforeGame3.contains("<b>Game 2</b>"))
        assertTrue(beforeGame3, beforeGame3.contains("LYON banned Vi, Nocturne, Qiyana, Locke, Akali"))
        assertTrue(beforeGame3, beforeGame3.contains("Cloud9 Kia picked Lulu, Yunara, Skarner, Gnar, Aurora"))
        val beforeGame2 = GameFacts.describe(facts, 4, 1)
        assertFalse(beforeGame2, beforeGame2.contains("<b>Game 2</b>"))
        assertTrue(GameFacts.describe(facts, 1, 0).contains("No games played before it"))
    }

    private fun configureLinted(path: String) {
        myFixture.configureByFile(path)
        myFixture.enableInspections(DraftLintInspection())
    }

    private fun lex(text: String): List<Pair<IElementType, String>> {
        val lexer = DraftLexer()
        lexer.start(text)
        val tokens = mutableListOf<Pair<IElementType, String>>()
        while (true) {
            val type = lexer.tokenType ?: return tokens
            if (type != DraftTokenTypes.WHITE_SPACE) tokens += type to text.substring(lexer.tokenStart, lexer.tokenEnd)
            lexer.advance()
        }
    }

    /** Answers with responses recorded from the real engine (web/js/lint.js) on the LYON series 3000378. */
    private class RecordedDraftLintClient(private val dir: File) : DraftLintClient {
        private val gson = Gson()
        private val recorded = listOf("week", "week-fixed").associate { name ->
            File(dir, "$name.draft").readText() to File(dir, "$name.lint.json").readText()
        }
        val responses = mutableMapOf<String, LintResponse>()
        var offline = false
        var lintCalls = 0
        val lintThreadStates = mutableListOf<Pair<Boolean, Boolean>>()
        val factsLoaded = CountDownLatch(1)

        override fun lint(baseUrl: String, series: String, plan: String): LintResponse {
            lintCalls++
            lintThreadStates += ApplicationManager.getApplication().isReadAccessAllowed to
                ApplicationManager.getApplication().isDispatchThread
            check(!offline) { "Connection refused" }
            responses[plan]?.let { return it }
            val json = recorded[plan] ?: return LintResponse(series = series)
            return gson.fromJson(json, LintResponse::class.java)
        }

        override fun seriesFacts(baseUrl: String, series: String): SeriesFacts {
            check(!offline) { "Connection refused" }
            factsLoaded.countDown()
            return gson.fromJson(File(dir, "series-$series.json").readText(), SeriesFacts::class.java)
        }
    }
}
