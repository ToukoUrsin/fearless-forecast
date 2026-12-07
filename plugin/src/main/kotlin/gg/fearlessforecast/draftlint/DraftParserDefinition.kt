package gg.fearlessforecast.draftlint

import com.intellij.extapi.psi.ASTWrapperPsiElement
import com.intellij.lang.ASTNode
import com.intellij.lang.ParserDefinition
import com.intellij.lang.PsiParser
import com.intellij.psi.FileViewProvider
import com.intellij.psi.PsiElement
import com.intellij.psi.PsiFile
import com.intellij.psi.tree.IFileElementType
import com.intellij.psi.tree.TokenSet

class DraftParserDefinition : ParserDefinition {
    override fun createLexer(project: com.intellij.openapi.project.Project?) = DraftLexer()
    override fun createParser(project: com.intellij.openapi.project.Project?): PsiParser = DraftParser()
    override fun getFileNodeType() = FILE
    override fun getWhitespaceTokens(): TokenSet = DraftTokenTypes.WHITESPACE
    override fun getCommentTokens(): TokenSet = DraftTokenTypes.COMMENTS
    override fun getStringLiteralElements(): TokenSet = TokenSet.EMPTY
    override fun createElement(node: ASTNode): PsiElement = when (node.elementType) {
        DraftElementTypes.HEADER -> DraftHeader(node)
        DraftElementTypes.GAME_BLOCK -> DraftGame(node)
        DraftElementTypes.PICK -> DraftPick(node)
        DraftElementTypes.BANS_LINE, DraftElementTypes.POOL_LINE, DraftElementTypes.TEAM_LINE -> ASTWrapperPsiElement(node)
        else -> throw IllegalArgumentException("Unknown Draft element ${node.elementType}")
    }
    override fun createFile(viewProvider: FileViewProvider): PsiFile = DraftFile(viewProvider)

    companion object {
        @JvmField val FILE = IFileElementType(DraftLanguage)
    }
}