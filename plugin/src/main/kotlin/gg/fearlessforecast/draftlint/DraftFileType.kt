package gg.fearlessforecast.draftlint

import com.intellij.openapi.fileTypes.LanguageFileType
import com.intellij.openapi.util.IconLoader
import javax.swing.Icon

object DraftFileType : LanguageFileType(DraftLanguage) {
    override fun getName() = "Draft plan"
    override fun getDescription() = "Fearless Forecast draft plan"
    override fun getDefaultExtension() = "draft"
    override fun getIcon(): Icon = IconLoader.getIcon("/icons/draft.svg", javaClass)
}