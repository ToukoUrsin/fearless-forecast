package gg.fearlessforecast.draftlint

import com.intellij.lang.ASTNode
import com.intellij.lang.PsiBuilder
import com.intellij.lang.PsiParser
import com.intellij.psi.tree.IElementType

/**
 * file := line*; header := 'series' (NUMBER | 'next' 'vs' team); game := 'game' NUMBER (pick | bans)*;
 * pick := ROLE ':' CHAMPION; bans := 'bans' ':' CHAMPION (the comma list is one token); pool := 'pool' player ':' CHAMPION.
 */
class DraftParser : PsiParser {
    override fun parse(root: IElementType, builder: PsiBuilder): ASTNode {
        val file = builder.mark()
        while (!builder.eof()) {
            when (builder.tokenType) {
                DraftTokenTypes.EOL -> builder.advanceLexer()
                DraftTokenTypes.SERIES -> builder.parseHeader()
                DraftTokenTypes.GAME -> builder.parseGame()
                DraftTokenTypes.POOL -> builder.parsePool()
                else -> builder.parseUnexpectedLine()
            }
        }
        file.done(root)
        return builder.treeBuilt
    }

    /** `series 3000378` or, for an upcoming series, `series next vs LYON` (the team name is checked by the engine). */
    private fun PsiBuilder.parseHeader() {
        val line = mark()
        advanceLexer()
        if (tokenType == DraftTokenTypes.IDENT && tokenText.equals("next", ignoreCase = true)) {
            while (!eof() && tokenType != DraftTokenTypes.EOL) advanceLexer()
        } else {
            expect(DraftTokenTypes.NUMBER, "series id")
            finishLine()
        }
        line.done(DraftElementTypes.HEADER)
    }

    private fun PsiBuilder.parseGame() {
        val game = mark()
        parseLineBody(DraftTokenTypes.NUMBER, "game number")
        while (!eof() && tokenType != DraftTokenTypes.GAME && tokenType != DraftTokenTypes.SERIES) {
            when (tokenType) {
                DraftTokenTypes.EOL -> advanceLexer()
                DraftTokenTypes.ROLE -> parseEntry(DraftElementTypes.PICK)
                DraftTokenTypes.BANS -> parseEntry(DraftElementTypes.BANS_LINE)
                DraftTokenTypes.POOL -> parsePool()
                else -> parseUnexpectedLine()
            }
        }
        game.done(DraftElementTypes.GAME_BLOCK)
    }

    private fun PsiBuilder.parseEntry(type: IElementType) {
        val entry = mark()
        advanceLexer()
        if (expect(DraftTokenTypes.COLON, "':'")) expect(DraftTokenTypes.CHAMPION, "champion name")
        finishLine()
        entry.done(type)
    }

    private fun PsiBuilder.parsePool() {
        val pool = mark()
        advanceLexer()
        while (!eof() && tokenType != DraftTokenTypes.COLON && tokenType != DraftTokenTypes.EOL) advanceLexer()
        if (expect(DraftTokenTypes.COLON, "':'")) expect(DraftTokenTypes.CHAMPION, "champion names")
        finishLine()
        pool.done(DraftElementTypes.POOL_LINE)
    }

    private fun PsiBuilder.parseLineBody(argument: IElementType, argumentName: String) {
        advanceLexer()
        expect(argument, argumentName)
        finishLine()
    }

    private fun PsiBuilder.parseUnexpectedLine() {
        val error = mark()
        while (!eof() && tokenType != DraftTokenTypes.EOL) advanceLexer()
        error.error("Expected 'series <id>', 'game N', 'role: Champion' or 'bans: Champion, ...'")
    }

    private fun PsiBuilder.expect(type: IElementType, name: String): Boolean {
        if (tokenType == type) {
            advanceLexer()
            return true
        }
        error("Expected $name")
        return false
    }

    private fun PsiBuilder.finishLine() {
        if (eof() || tokenType == DraftTokenTypes.EOL) return
        val extra = mark()
        while (!eof() && tokenType != DraftTokenTypes.EOL) advanceLexer()
        extra.error("Unexpected text at the end of the line")
    }
}
