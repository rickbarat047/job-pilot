package ai.jobpilot.android.data.sample

import ai.jobpilot.android.model.SampleApplicationStage
import ai.jobpilot.android.model.SampleDashboardStat
import ai.jobpilot.android.model.SampleJobOpportunity

object DashboardSampleData {
    const val userName = "Rick"

    val stats = listOf(
        SampleDashboardStat(value = "24", label = "Matches"),
        SampleDashboardStat(value = "8", label = "Applied"),
        SampleDashboardStat(value = "3", label = "Interviews"),
    )

    val stages = listOf(
        SampleApplicationStage(label = "Saved", count = 12),
        SampleApplicationStage(label = "Applied", count = 8),
        SampleApplicationStage(label = "Interview", count = 3),
        SampleApplicationStage(label = "Offer", count = 1),
    )

    val opportunities = listOf(
        SampleJobOpportunity(
            id = "job-senior-android-engineer",
            role = "Senior Android Engineer",
            company = "Fintech scale-up",
            location = "Bengaluru · Hybrid",
            matchPercent = 92,
            salary = "₹28–36L",
            employment = "Full-time · Hybrid",
        ),
        SampleJobOpportunity(
            id = "job-product-engineer",
            role = "Product Engineer",
            company = "SaaS platform",
            location = "Remote (India)",
            matchPercent = 87,
            salary = "₹22–30L",
            employment = "Full-time · Remote",
        ),
        SampleJobOpportunity(
            id = "job-kotlin-developer",
            role = "Kotlin Developer",
            company = "Global IT services",
            location = "Hyderabad · On-site",
            matchPercent = 81,
            salary = "₹18–24L",
            employment = "Full-time · On-site",
        ),
    )

    /** Resolves a job by its stable id; returns null instead of falling back. */
    fun byId(id: String): SampleJobOpportunity? = opportunities.firstOrNull { it.id == id }
}
