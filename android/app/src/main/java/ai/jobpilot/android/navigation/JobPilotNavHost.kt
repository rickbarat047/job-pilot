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
import ai.jobpilot.android.ui.discover.DiscoverScreen

object JobPilotRoutes {
    const val DISCOVER = "discover"
    const val JOB_DETAILS = "job/{role}"

    fun jobDetails(role: String): String = "job/${Uri.encode(role)}"
}

@Composable
fun JobPilotNavHost(
    modifier: Modifier = Modifier,
    navController: NavHostController = rememberNavController(),
    appState: JobPilotAppState = remember { JobPilotAppState() },
) {
    NavHost(
        navController = navController,
        startDestination = JobPilotRoutes.DISCOVER,
        modifier = modifier,
    ) {
        composable(JobPilotRoutes.DISCOVER) {
            DiscoverScreen(
                usePreviewFrame = false,
                savedJobIds = appState.savedRoles(),
                onToggleSaved = appState::toggleSaved,
                onJobClick = { role -> navController.navigate(JobPilotRoutes.jobDetails(role)) },
            )
        }
        composable(
            route = JobPilotRoutes.JOB_DETAILS,
            arguments = listOf(navArgument("role") { type = NavType.StringType }),
        ) { entry ->
            val role = entry.arguments?.getString("role").orEmpty()
            val job = DashboardSampleData.opportunities.firstOrNull { it.role == role }
                ?: DashboardSampleData.opportunities.first()
            JobDetailsScreen(
                job = job,
                usePreviewFrame = false,
                saved = appState.isSaved(job.role),
                onToggleSaved = { appState.toggleSaved(job.role) },
                onBack = { navController.popBackStack() },
            )
        }
    }
}
