package gg.fearlessforecast.draftlint

import com.google.gson.annotations.SerializedName

data class LintResponse(
    val series: String = "",
    val summary: LintSummary = LintSummary(),
    val diagnostics: List<LintDiagnostic> = emptyList(),
)

data class LintSummary(
    val errors: Int = 0,
    val warnings: Int = 0,
    val info: Int = 0,
)

data class LintDiagnostic(
    val line: Int = 1,
    val col: Int = 1,
    val len: Int = 1,
    val severity: String = "info",
    val code: String = "",
    val message: String = "",
    val source: String = "",
    val fixes: List<LintFix> = emptyList(),
)

data class LintFix(
    val label: String = "",
    val replacement: String = "",
)

data class SeriesFacts(
    val id: String = "",
    val date: String = "",
    val league: String = "",
    val fearless: String = "both",
    val champions: List<String> = emptyList(),
    val teams: List<LintTeam> = emptyList(),
    val cloud9: LintTeam? = null,
    @SerializedName("meta_bans") val metaBans: List<MetaBan> = emptyList(),
    val games: List<LintGame> = emptyList(),
)

data class LintTeam(
    val id: String = "",
    val name: String = "",
    val players: List<LintPlayer> = emptyList(),
)

data class LintPlayer(
    val id: String = "",
    val name: String = "",
    val role: String = "",
    val pool: List<PoolChampion> = emptyList(),
)

data class PoolChampion(
    val champion: String = "",
    val games: Int = 0,
)

data class MetaBan(
    val champion: String = "",
    val games: Int = 0,
)

data class LintGame(
    val number: Int = 0,
    val teams: List<GameTeam> = emptyList(),
)

data class GameTeam(
    val id: String = "",
    val name: String = "",
    val picks: List<GamePick> = emptyList(),
    val bans: List<GameBan> = emptyList(),
)

data class GamePick(
    val champion: String = "",
    val role: String = "",
    val player: String = "",
)

data class GameBan(
    val champion: String = "",
    val phase: Int = 1,
)