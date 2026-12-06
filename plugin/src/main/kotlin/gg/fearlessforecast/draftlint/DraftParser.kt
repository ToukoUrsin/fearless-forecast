package gg.fearlessforecast.draftlint

import com.intellij.lang.ASTNode
import com.intellij.lang.PsiBuilder
import com.intellij.lang.PsiParser
import com.intellij.psi.tree.IElementType

/** file := line*; header := 'series' NUMBER; game := 'game' NUMBER pick*; pick := ROLE ':' CHAMPION. */
class DraftParser : PsiParser {
    override fun parse(root: IElementType, builder: PsiBuilder): ASTNode {
        val file = builder.mark()
        while (!builder.eof()) {
            when (builder.tokenType) {
                DraftTokenTypes.EOL -> builder.advanceLexer()
                DraftTokenTypes.SERIES -> builder.parseLine(DraftElementTypes.HEADER, DraftTokenTypes.NUMBER, "series id")
                DraftTokenTypes.GAME -> builder.parseGame()
                else -> builder.parseUnexpectedLine()
            }
        }
        file.done(root)
        return builder.treeBuilt
    }

    private fun PsiBuilder.parseGame() {
        val game = mark()
        parseLineBody(DraftTokenTypes.NUMBER, "game number")
        while (!eof() && tokenType != DraftTokenTypes.GAME && tokenType != DraftTokenTypes.SERIES) {
            when (tokenType) {
                DraftTokenTypes.EOL -> advanceLexer()
                DraftTokenTypes.ROLE -> parsePick()
                else -> parseUnexpectedLine()
            }
        }
        game.done(DraftElementTypes.GAME_BLOCK)
    }

    private fun PsiBuilder.parsePick() {
        val pick = mark()
        advanceLexer()
        if (expect(DraftTokenTypes.COLON, "':'")) expect(DraftTokenTypes.CHAMPION, "champion name")
        finishLine()
        pick.done(DraftElementTypes.PICK)
    }

    private fun PsiBuilder.parseLine(type: IElementType, argument: IElementType, argumentName: String) {
        val line = mark()
        parseLineBody(argument, argumentName)
        line.done(type)
    }

    private fun PsiBuilder.parseLineBody(argument: IElementType, argumentName: String) {
        advanceLexer()
        expect(argument, argumentName)
        finishLine()
    }

    private fun PsiBuilder.parseUnexpectedLine() {
        val error = mark()
        while (!eof() && tokenType != DraftTokenTypes.EOL) advanceLexer()
        error.error("Expected 'series <id>', 'game N' or 'role: Champion'")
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
