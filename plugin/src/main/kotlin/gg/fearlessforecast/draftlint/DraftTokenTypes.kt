package gg.fearlessforecast.draftlint

import com.intellij.psi.TokenType
import com.intellij.psi.tree.IElementType
import com.intellij.psi.tree.TokenSet

object DraftTokenTypes {
    @JvmField val SERIES = IElementType("SERIES", DraftLanguage)
    @JvmField val GAME = IElementType("GAME", DraftLanguage)
    @JvmField val NUMBER = IElementType("NUMBER", DraftLanguage)
    @JvmField val ROLE = IElementType("ROLE", DraftLanguage)
    @JvmField val BANS = IElementType("BANS", DraftLanguage)
    @JvmField val POOL = IElementType("POOL", DraftLanguage)
    @JvmField val COLON = IElementType("COLON", DraftLanguage)
    @JvmField val CHAMPION = IElementType("CHAMPION", DraftLanguage)
    @JvmField val COMMENT = IElementType("COMMENT", DraftLanguage)
    @JvmField val IDENT = IElementType("IDENT", DraftLanguage)
    @JvmField val EOL = IElementType("EOL", DraftLanguage)
    @JvmField val BAD_CHARACTER = TokenType.BAD_CHARACTER
    @JvmField val WHITE_SPACE = TokenType.WHITE_SPACE

    @JvmField val COMMENTS = TokenSet.create(COMMENT)
    @JvmField val WHITESPACE = TokenSet.create(WHITE_SPACE)
}