package gg.fearlessforecast.draftlint

import com.intellij.openapi.editor.DefaultLanguageHighlighterColors
import com.intellij.openapi.editor.HighlighterColors
import com.intellij.openapi.editor.colors.TextAttributesKey
import com.intellij.openapi.fileTypes.SyntaxHighlighter
import com.intellij.openapi.fileTypes.SyntaxHighlighterBase
import com.intellij.openapi.fileTypes.SyntaxHighlighterFactory
import com.intellij.openapi.project.Project
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.psi.tree.IElementType

class DraftSyntaxHighlighter : SyntaxHighlighterBase() {
    override fun getHighlightingLexer() = DraftLexer()

    override fun getTokenHighlights(tokenType: IElementType): Array<TextAttributesKey> = when (tokenType) {
        DraftTokenTypes.SERIES, DraftTokenTypes.GAME, DraftTokenTypes.BANS, DraftTokenTypes.POOL -> pack(HEADER)
        DraftTokenTypes.NUMBER -> pack(NUMBER)
        DraftTokenTypes.ROLE -> pack(ROLE)
        DraftTokenTypes.CHAMPION -> pack(CHAMPION)
        DraftTokenTypes.COMMENT -> pack(COMMENT)
        DraftTokenTypes.BAD_CHARACTER -> pack(HighlighterColors.BAD_CHARACTER)
        else -> emptyArray()
    }

    companion object {
        @JvmField val HEADER = TextAttributesKey.createTextAttributesKey("DRAFT_HEADER", DefaultLanguageHighlighterColors.KEYWORD)
        @JvmField val NUMBER = TextAttributesKey.createTextAttributesKey("DRAFT_NUMBER", DefaultLanguageHighlighterColors.NUMBER)
        @JvmField val ROLE = TextAttributesKey.createTextAttributesKey("DRAFT_ROLE", DefaultLanguageHighlighterColors.METADATA)
        @JvmField val CHAMPION = TextAttributesKey.createTextAttributesKey("DRAFT_CHAMPION", DefaultLanguageHighlighterColors.CONSTANT)
        @JvmField val COMMENT = TextAttributesKey.createTextAttributesKey("DRAFT_COMMENT", DefaultLanguageHighlighterColors.LINE_COMMENT)
    }
}

class DraftSyntaxHighlighterFactory : SyntaxHighlighterFactory() {
    override fun getSyntaxHighlighter(project: Project?, virtualFile: VirtualFile?): SyntaxHighlighter = DraftSyntaxHighlighter()
}