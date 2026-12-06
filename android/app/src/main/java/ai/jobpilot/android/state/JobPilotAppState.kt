package ai.jobpilot.android.state

import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.snapshots.SnapshotStateMap

/**
 * Activity-scoped UI state for the native app foundation.
 *
 * Saved jobs are keyed by stable job ids (never titles or roles) and live
 * outside the navigation graph so a favourite toggled on Discover is still
 * selected in Job Details and after navigating back.
 */
class JobPilotAppState {
    val savedJobs: SnapshotStateMap<String, Boolean> = mutableStateMapOf()

    fun isSaved(jobId: String): Boolean = savedJobs[jobId] == true

    fun toggleSaved(jobId: String) {
        savedJobs[jobId] = !isSaved(jobId)
    }

    fun savedJobIds(): Set<String> = savedJobs.filterValues { it }.keys
}
