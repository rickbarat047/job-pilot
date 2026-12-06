package ai.jobpilot.android

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.ui.Modifier
import ai.jobpilot.android.navigation.JobPilotNavHost
import ai.jobpilot.android.ui.theme.JobPilotTheme

/**
 * Native Compose entry point (debug builds only for now).
 *
 * The production launcher remains the Trusted Web Activity in LauncherActivity;
 * this Activity is declared in src/debug/AndroidManifest.xml so the TWA release
 * behavior is untouched while native screens are developed.
 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            JobPilotTheme {
                JobPilotNavHost(
                    modifier = Modifier
                        .fillMaxSize()
                        .safeDrawingPadding(),
                )
            }
        }
    }
}
