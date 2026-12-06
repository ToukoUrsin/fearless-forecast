package gg.fearlessforecast.draftlint

import com.intellij.openapi.fileTypes.SyntaxHighlighter
import com.intellij.openapi.options.colors.AttributesDescriptor
import com.intellij.openapi.options.colors.ColorDescriptor
import com.intellij.openapi.options.colors.ColorSettingsPage
import javax.swing.Icon

class DraftColorSettingsPage : ColorSettingsPage {
    override fun getDisplayName(): String = "Draft plan"
    override fun getIcon(): Icon = DraftFileType.icon
    override fun getHighlighter(): SyntaxHighlighter = DraftSyntaxHighlighter()
    override fun getDemoText() = """series 3000378 # played through 2

game 3
jungle: Vi
mid: Seraphine
""".trimIndent()

    override fun getAdditionalHighlightingTagToDescriptorMap() = mapOf(
        "header" to DraftSyntaxHighlighter.HEADER,
        "number" to DraftSyntaxHighlighter.NUMBER,
        "role" to DraftSyntaxHighlighter.ROLE,
        "champion" to DraftSyntaxHighlighter.CHAMPION,
        "comment" to DraftSyntaxHighlighter.COMMENT,
    )

    override fun getAttributeDescriptors() = arrayOf(
        AttributesDescriptor("Series and game", DraftSyntaxHighlighter.HEADER),
        AttributesDescriptor("Number", DraftSyntaxHighlighter.NUMBER),
        AttributesDescriptor("Role", DraftSyntaxHighlighter.ROLE),
        AttributesDescriptor("Champion", DraftSyntaxHighlighter.CHAMPION),
        AttributesDescriptor("Comment", DraftSyntaxHighlighter.COMMENT),
    )

    override fun getColorDescriptors(): Array<ColorDescriptor> = ColorDescriptor.EMPTY_ARRAY
}