package ai.jobpilot.android

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NativeNavigationTest {

    @get:Rule
    val composeRule = createAndroidComposeRule<MainActivity>()

    @Test
    fun discoverScreenRendersWithBottomNavigation() {
        composeRule.onNodeWithText("Find a career that", substring = true).assertIsDisplayed()
        composeRule.onNodeWithContentDescription("Home").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("Discover").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("Applications").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("Profile").assertIsDisplayed()
    }

    @Test
    fun discoverNavigatesToDetailsAndBack() {
        composeRule.onNodeWithTag("job-card-Senior Android Engineer").performClick()
        composeRule.onNodeWithText("About this role").assertIsDisplayed()
        composeRule.onNodeWithText("Apply now").assertIsDisplayed()

        composeRule.runOnUiThread {
            composeRule.activity.onBackPressedDispatcher.onBackPressed()
        }
        composeRule.waitForIdle()
        composeRule.onNodeWithText("Find a career that", substring = true).assertIsDisplayed()
    }

    @Test
    fun savedJobIsRetainedAcrossDiscoverAndDetails() {
        composeRule.onAllNodesWithContentDescription("Save job")[0].performClick()
        composeRule.onNodeWithTag("job-card-Senior Android Engineer").performClick()

        composeRule.onAllNodesWithContentDescription("Remove from saved")[0].assertIsDisplayed()
        composeRule.onAllNodesWithContentDescription("Remove from saved")[0].performClick()
        composeRule.onAllNodesWithContentDescription("Save job")[0].assertIsDisplayed()
    }
}
