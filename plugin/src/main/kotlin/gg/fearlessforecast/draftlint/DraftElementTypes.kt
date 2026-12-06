package gg.fearlessforecast.draftlint

import com.intellij.psi.tree.IElementType

object DraftElementTypes {
    @JvmField val HEADER = IElementType("DRAFT_HEADER", DraftLanguage)
    @JvmField val GAME_BLOCK = IElementType("DRAFT_GAME", DraftLanguage)
    @JvmField val PICK = IElementType("DRAFT_PICK", DraftLanguage)
}