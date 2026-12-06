package ai.jobpilot.android

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import ai.jobpilot.android.ui.details.JobNotFoundScreen
import ai.jobpilot.android.ui.theme.JobPilotTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class JobNotFoundTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun invalidJobIdShowsNotFoundState() {
        composeRule.setContent {
            JobPilotTheme {
                JobNotFoundScreen(jobId = "job-missing", onBack = {})
            }
        }

        composeRule.onNodeWithText("Job not found").assertIsDisplayed()
        composeRule.onNodeWithText("Reference: job-missing").assertIsDisplayed()
        composeRule.onNodeWithText("Back to Discover").assertIsDisplayed()
    }
}
