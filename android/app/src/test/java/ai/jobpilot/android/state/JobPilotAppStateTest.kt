package ai.jobpilot.android.state

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class JobPilotAppStateTest {

    @Test
    fun favouritesAreKeyedByStableJobId() {
        val state = JobPilotAppState()

        state.toggleSaved("job-senior-android-engineer")

        assertTrue(state.isSaved("job-senior-android-engineer"))
        assertFalse(state.isSaved("job-product-engineer"))
        assertEquals(setOf("job-senior-android-engineer"), state.savedJobIds())
    }

    @Test
    fun togglingTwiceRemovesTheFavourite() {
        val state = JobPilotAppState()

        state.toggleSaved("job-kotlin-developer")
        state.toggleSaved("job-kotlin-developer")

        assertFalse(state.isSaved("job-kotlin-developer"))
        assertTrue(state.savedJobIds().isEmpty())
    }
}
