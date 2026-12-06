package ai.jobpilot.android.model

/**
 * Sample-only display models for the Compose preview.
 *
 * These are intentionally separate from future repository/API models: nothing here
 * is wired to the backend, and no field is trusted as real data.
 */
data class SampleJobOpportunity(
    val id: String,
    val role: String,
    val company: String,
    val location: String,
    val matchPercent: Int,
    val salary: String,
    val employment: String,
)

data class SampleApplicationStage(
    val label: String,
    val count: Int,
)

data class SampleDashboardStat(
    val value: String,
    val label: String,
)
