package ai.jobpilot.android.state

import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.snapshots.SnapshotStateMap

/**
 * Activity-scoped UI state for the native app foundation.
 *
 * Saved jobs live outside the navigation graph so a favourite toggled on
 * Discover is still selected in Job Details and after navigating back.
 */
class JobPilotAppState {
    val savedJobs: SnapshotStateMap<String, Boolean> = mutableStateMapOf()

    fun isSaved(role: String): Boolean = savedJobs[role] == true

    fun toggleSaved(role: String) {
        savedJobs[role] = !isSaved(role)
    }

    fun savedRoles(): Set<String> = savedJobs.filterValues { it }.keys
}
