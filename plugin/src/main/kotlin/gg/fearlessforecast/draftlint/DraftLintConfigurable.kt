package gg.fearlessforecast.draftlint

import com.intellij.openapi.options.Configurable
import com.intellij.ui.components.JBLabel
import com.intellij.util.ui.FormBuilder
import javax.swing.JComponent
import javax.swing.JTextField

class DraftLintConfigurable : Configurable {
    private var baseUrlField: JTextField? = null

    override fun getDisplayName(): String = "Draft Linter"

    override fun createComponent(): JComponent {
        val field = JTextField(DraftLintSettings.getInstance().baseUrl, 40)
        baseUrlField = field
        return FormBuilder.createFormBuilder()
            .addLabeledComponent(JBLabel("Lint service URL:"), field)
            .addComponent(JBLabel("Defaults to the Fearless Forecast service."))
            .panel
    }

    override fun isModified(): Boolean = baseUrlField?.text != DraftLintSettings.getInstance().baseUrl

    override fun apply() {
        baseUrlField?.text?.let { DraftLintSettings.getInstance().baseUrl = it }
        DraftLintService.getInstance().clearCaches()
    }

    override fun reset() {
        baseUrlField?.text = DraftLintSettings.getInstance().baseUrl
    }

    override fun disposeUIResources() {
        baseUrlField = null
    }
}