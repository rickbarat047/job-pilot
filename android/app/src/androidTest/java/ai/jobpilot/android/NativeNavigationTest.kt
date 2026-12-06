package ai.jobpilot.android

import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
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

    private fun pressBack() {
        composeRule.runOnUiThread {
            composeRule.activity.onBackPressedDispatcher.onBackPressed()
        }
        composeRule.waitForIdle()
    }

    /** The featured card is a merged clickable node containing its title. */
    private fun openSeniorJob() {
        composeRule.onNode(hasText("Senior Android Engineer") and hasClickAction()).performClick()
    }

    @Test
    fun discoverLaunches() {
        composeRule.onNodeWithText("Find a career that", substring = true).assertIsDisplayed()
        composeRule.onNodeWithContentDescription("Home").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("Discover").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("Applications").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("Profile").assertIsDisplayed()
    }

    @Test
    fun featuredJobsAreVisible() {
        composeRule.onNodeWithText("Senior Android Engineer").assertIsDisplayed()
        composeRule.onNodeWithText("Senior Android Engineer").assertIsDisplayed()
    }

    @Test
    fun openingJobShowsTheCorrectDetailsContent() {
        openSeniorJob()

        composeRule.onNodeWithText("Senior Android Engineer").assertIsDisplayed()
        composeRule.onAllNodesWithText("₹28–36L")[0].assertIsDisplayed()
        composeRule.onAllNodesWithText("92% match")[0].assertIsDisplayed()
        composeRule.onNodeWithText("About this role").assertIsDisplayed()
        composeRule.onNodeWithText("Apply now").assertIsDisplayed()
        composeRule.onNodeWithText("Role overview").assertIsDisplayed()
    }

    @Test
    fun backReturnsToDiscover() {
        openSeniorJob()
        composeRule.onNodeWithText("About this role").assertIsDisplayed()

        pressBack()

        composeRule.onNodeWithText("Find a career that", substring = true).assertIsDisplayed()
    }

    @Test
    fun favouriteStateSurvivesNavigation() {
        composeRule.onAllNodesWithContentDescription("Save job")[0].performClick()
        openSeniorJob()

        composeRule.onAllNodesWithContentDescription("Remove from saved")[0].assertIsDisplayed()
    }

    @Test
    fun unfavouritingFromDetailsUpdatesDiscover() {
        composeRule.onAllNodesWithContentDescription("Save job")[0].performClick()
        openSeniorJob()
        composeRule.onAllNodesWithContentDescription("Remove from saved")[0].performClick()

        pressBack()

        composeRule.onAllNodesWithContentDescription("Remove from saved").assertCountEquals(0)
    }

    @Test
    fun applicationsPlaceholderOpensAndBackReturnsToDiscover() {
        composeRule.onNodeWithContentDescription("Applications").performClick()

        composeRule.onNodeWithText("Coming soon").assertIsDisplayed()

        pressBack()

        composeRule.onNodeWithText("Find a career that", substring = true).assertIsDisplayed()
    }

    @Test
    fun profilePlaceholderOpens() {
        composeRule.onNodeWithContentDescription("Profile").performClick()

        composeRule.onNodeWithText("Coming soon").assertIsDisplayed()
    }

    @Test
    fun homeReturnsToDiscover() {
        composeRule.onNodeWithContentDescription("Applications").performClick()
        composeRule.onNodeWithText("Coming soon").assertIsDisplayed()

        composeRule.onNodeWithContentDescription("Home").performClick()

        composeRule.onNodeWithText("Find a career that", substring = true).assertIsDisplayed()
    }
}
