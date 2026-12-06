package ai.jobpilot.android.ui.details

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ai.jobpilot.android.ui.components.PhoneFrame
import ai.jobpilot.android.ui.theme.DeepGreen
import ai.jobpilot.android.ui.theme.MutedSage
import ai.jobpilot.android.ui.theme.Paper
import ai.jobpilot.android.ui.theme.SoftBorder

/** Explicit not-found state for an unknown job id; never falls back to another job. */
@Composable
internal fun JobNotFoundScreen(
    jobId: String,
    onBack: () -> Unit,
    usePreviewFrame: Boolean = true,
) {
    PhoneFrame(usePreviewFrame) {
        Column(Modifier.fillMaxSize().padding(horizontal = 22.dp)) {
            Spacer(Modifier.height(16.dp))
            CircleIconButton(Icons.AutoMirrored.Filled.ArrowBack, "Back", onBack)
            Spacer(Modifier.height(28.dp))
            Text("Job not found", style = MaterialTheme.typography.headlineMedium)
            Spacer(Modifier.height(8.dp))
            Text(
                "We could not find a job for this link. It may have been removed or the link may be incorrect.",
                style = MaterialTheme.typography.bodyMedium,
            )
            Spacer(Modifier.height(8.dp))
            Text(
                "Reference: ${jobId.ifBlank { "unknown" }}",
                fontSize = 10.sp,
                color = MutedSage,
            )
            Spacer(Modifier.height(24.dp))
            Surface(
                shape = RoundedCornerShape(100.dp),
                color = Paper,
                border = BorderStroke(1.dp, SoftBorder),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
                    .clickable(onClick = onBack),
            ) {
                Column(
                    Modifier.fillMaxSize(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = androidx.compose.foundation.layout.Arrangement.Center,
                ) {
                    Text("Back to Discover", fontSize = 13.sp, color = DeepGreen)
                }
            }
        }
    }
}
