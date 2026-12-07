package gg.fearlessforecast.draftlint

import com.intellij.extapi.psi.ASTWrapperPsiElement
import com.intellij.extapi.psi.PsiFileBase
import com.intellij.lang.ASTNode
import com.intellij.psi.FileViewProvider
import com.intellij.psi.PsiElement

class DraftFile(viewProvider: FileViewProvider) : PsiFileBase(viewProvider, DraftLanguage) {
    override fun getFileType() = DraftFileType
    val header: DraftHeader? get() = findChildByClass(DraftHeader::class.java)
    val games: List<DraftGame> get() = findChildrenByClass(DraftGame::class.java).toList()

    /** The `# played through N` marker: real games after N must not inform this plan. */
    val playedThrough: Int? get() = PLAYED_THROUGH.find(text)?.groupValues?.get(1)?.toIntOrNull()

    private companion object {
        val PLAYED_THROUGH = Regex("^\\s*series\\b.*?played\\s+through\\s+(\\d+)", setOf(RegexOption.IGNORE_CASE, RegexOption.MULTILINE))
    }
}

class DraftHeader(node: ASTNode) : ASTWrapperPsiElement(node) {
    val seriesId: String? get() = findChildByType<PsiElement>(DraftTokenTypes.NUMBER)?.text
}

class DraftGame(node: ASTNode) : ASTWrapperPsiElement(node) {
    val number: Int? get() = findChildByType<PsiElement>(DraftTokenTypes.NUMBER)?.text?.toIntOrNull()
    val picks: List<DraftPick> get() = findChildrenByClass(DraftPick::class.java).toList()
}

class DraftPick(node: ASTNode) : ASTWrapperPsiElement(node) {
    val role: String? get() = findChildByType<PsiElement>(DraftTokenTypes.ROLE)?.text?.lowercase()
    val championElement: PsiElement? get() = findChildByType<PsiElement>(DraftTokenTypes.CHAMPION)
    val champion: String? get() = championElement?.text
}