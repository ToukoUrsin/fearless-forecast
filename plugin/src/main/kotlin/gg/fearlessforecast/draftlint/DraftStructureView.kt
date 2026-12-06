package gg.fearlessforecast.draftlint

import com.intellij.ide.structureView.StructureViewBuilder
import com.intellij.ide.structureView.StructureViewModel
import com.intellij.ide.structureView.StructureViewTreeElement
import com.intellij.ide.structureView.TreeBasedStructureViewBuilder
import com.intellij.ide.structureView.StructureViewModelBase
import com.intellij.ide.util.treeView.smartTree.TreeElement
import com.intellij.lang.PsiStructureViewFactory
import com.intellij.navigation.ItemPresentation
import com.intellij.openapi.editor.Editor
import com.intellij.psi.PsiElement
import com.intellij.psi.PsiFile
import javax.swing.Icon

class DraftStructureViewFactory : PsiStructureViewFactory {
    override fun getStructureViewBuilder(psiFile: PsiFile): StructureViewBuilder = DraftStructureViewBuilder(psiFile)
}

private class DraftStructureViewBuilder(private val file: PsiFile) : TreeBasedStructureViewBuilder() {
    override fun createStructureViewModel(editor: Editor?): StructureViewModel =
        DraftStructureViewModel(file, editor)
}

private class DraftStructureViewModel(private val file: PsiFile, editor: Editor?) :
    com.intellij.ide.structureView.TextEditorBasedStructureViewModel(editor, file) {
    override fun getRoot(): StructureViewTreeElement = DraftStructureElement(file)

    override fun getSuitableClasses(): Array<Class<out PsiElement>> =
        arrayOf(DraftFile::class.java, DraftGame::class.java, DraftPick::class.java)
}

private class DraftStructureElement(private val element: PsiElement) : StructureViewTreeElement {
    override fun getValue(): Any = element

    override fun getPresentation(): ItemPresentation = object : ItemPresentation {
        override fun getPresentableText(): String = when (element) {
            is DraftFile -> element.name
            is DraftGame -> element.number?.let { "Game $it" } ?: "Game"
            is DraftPick -> "${element.role}: ${element.champion}"
            else -> element.text
        }

        override fun getLocationString(): String? = null
        override fun getIcon(unused: Boolean): Icon = DraftFileType.icon
    }

    override fun getChildren(): Array<TreeElement> = when (element) {
        is DraftFile -> element.games.map(::DraftStructureElement).toTypedArray()
        is DraftGame -> element.picks.map(::DraftStructureElement).toTypedArray()
        else -> emptyArray()
    }
}
