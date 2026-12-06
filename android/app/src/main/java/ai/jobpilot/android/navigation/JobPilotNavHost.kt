package ai.jobpilot.android.navigation

import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import ai.jobpilot.android.data.sample.DashboardSampleData
import ai.jobpilot.android.state.JobPilotAppState
import ai.jobpilot.android.ui.details.JobDetailsScreen
import ai.jobpilot.android.ui.details.JobNotFoundScreen
import ai.jobpilot.android.ui.discover.DiscoverScreen
import ai.jobpilot.android.ui.placeholder.PlaceholderScreen

object JobPilotRoutes {
    const val DISCOVER = "discover"
    const val APPLICATIONS = "applications"
    const val PROFILE = "profile"
    const val JOB_DETAILS = "job/{jobId}"

    fun jobDetails(jobId: String): String = "job/${Uri.encode(jobId)}"
}

private const val BOTTOM_HOME = "Home"
private const val BOTTOM_DISCOVER = "Discover"
private const val BOTTOM_APPLICATIONS = "Applications"
private const val BOTTOM_PROFILE = "Profile"

@Composable
fun JobPilotNavHost(
    modifier: Modifier = Modifier,
    navController: NavHostController = rememberNavController(),
    appState: JobPilotAppState = remember { JobPilotAppState() },
) {
    val navigateToBottomDestination: (String) -> Unit = { destination ->
        when (destination) {
            BOTTOM_HOME, BOTTOM_DISCOVER -> navController.navigate(JobPilotRoutes.DISCOVER) {
                popUpTo(JobPilotRoutes.DISCOVER) { inclusive = false }
                launchSingleTop = true
            }

            BOTTOM_APPLICATIONS -> navController.navigate(JobPilotRoutes.APPLICATIONS) {
                launchSingleTop = true
            }

            BOTTOM_PROFILE -> navController.navigate(JobPilotRoutes.PROFILE) {
                launchSingleTop = true
            }
        }
    }

    NavHost(
        navController = navController,
        startDestination = JobPilotRoutes.DISCOVER,
        modifier = modifier,
    ) {
        composable(JobPilotRoutes.DISCOVER) {
            DiscoverScreen(
                usePreviewFrame = false,
                savedJobIds = appState.savedJobIds(),
                onToggleSaved = appState::toggleSaved,
                onJobClick = { jobId -> navController.navigate(JobPilotRoutes.jobDetails(jobId)) },
                selectedDestination = BOTTOM_DISCOVER,
                onDestinationSelected = navigateToBottomDestination,
            )
        }
        composable(JobPilotRoutes.APPLICATIONS) {
            PlaceholderScreen(
                title = "Applications",
                selectedDestination = BOTTOM_APPLICATIONS,
                onDestinationSelected = navigateToBottomDestination,
            )
        }
        composable(JobPilotRoutes.PROFILE) {
            PlaceholderScreen(
                title = "Profile",
                selectedDestination = BOTTOM_PROFILE,
                onDestinationSelected = navigateToBottomDestination,
            )
        }
        composable(
            route = JobPilotRoutes.JOB_DETAILS,
            arguments = listOf(navArgument("jobId") { type = NavType.StringType }),
        ) { entry ->
            val jobId = entry.arguments?.getString("jobId").orEmpty()
            val job = DashboardSampleData.byId(jobId)
            if (job == null) {
                JobNotFoundScreen(
                    jobId = jobId,
                    onBack = { navController.popBackStack() },
                )
            } else {
                JobDetailsScreen(
                    job = job,
                    usePreviewFrame = false,
                    saved = appState.isSaved(job.id),
                    onToggleSaved = { appState.toggleSaved(job.id) },
                    onBack = { navController.popBackStack() },
                )
            }
        }
    }
}
