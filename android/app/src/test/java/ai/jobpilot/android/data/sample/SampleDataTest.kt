package ai.jobpilot.android.data.sample

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SampleDataTest {

    @Test
    fun everyJobHasAUniqueStableId() {
        val ids = DashboardSampleData.opportunities.map { it.id }

        assertEquals(ids.size, ids.toSet().size)
        assertTrue(ids.all { it.startsWith("job-") })
        assertTrue(ids.none { it.isBlank() })
    }

    @Test
    fun byIdResolvesTheExactJob() {
        val job = DashboardSampleData.byId("job-product-engineer")

        assertEquals("Product Engineer", job?.role)
        assertEquals("SaaS platform", job?.company)
    }

    @Test
    fun unknownIdReturnsNullInsteadOfFallingBack() {
        assertNull(DashboardSampleData.byId("job-does-not-exist"))
    }
}
