package gg.fearlessforecast.draftlint

import com.intellij.psi.tree.IElementType

object DraftElementTypes {
    @JvmField val HEADER = IElementType("DRAFT_HEADER", DraftLanguage)
    @JvmField val GAME_BLOCK = IElementType("DRAFT_GAME", DraftLanguage)
    @JvmField val PICK = IElementType("DRAFT_PICK", DraftLanguage)
    @JvmField val BANS_LINE = IElementType("DRAFT_BANS", DraftLanguage)
    @JvmField val POOL_LINE = IElementType("DRAFT_POOL", DraftLanguage)
    @JvmField val TEAM_LINE = IElementType("DRAFT_TEAM_LINE", DraftLanguage)
}