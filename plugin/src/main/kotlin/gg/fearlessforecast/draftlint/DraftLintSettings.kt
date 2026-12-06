package gg.fearlessforecast.draftlint

import com.intellij.openapi.components.PersistentStateComponent
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.State
import com.intellij.openapi.components.Storage
import com.intellij.openapi.components.service

/** The lint service URL; `-Ddraftlint.baseUrl=...` overrides it, which the sandbox IDE uses for a local server. */
@Service(Service.Level.APP)
@State(name = "DraftLintSettings", storages = [Storage("draftLinter.xml")])
class DraftLintSettings : PersistentStateComponent<DraftLintSettings.StoredState> {
    private var state = StoredState()

    var baseUrl: String
        get() = System.getProperty("draftlint.baseUrl")?.takeIf(String::isNotBlank) ?: state.baseUrl
        set(value) {
            state.baseUrl = value.trim().trimEnd('/')
        }

    override fun getState(): StoredState = state

    override fun loadState(state: StoredState) {
        this.state = state
    }

    class StoredState {
        var baseUrl: String = DEFAULT_BASE_URL
    }

    companion object {
        const val DEFAULT_BASE_URL = "https://hk-cloud9.fly.dev"

        fun getInstance(): DraftLintSettings = service()
    }
}