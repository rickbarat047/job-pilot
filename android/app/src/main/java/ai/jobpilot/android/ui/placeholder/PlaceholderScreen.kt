package ai.jobpilot.android.ui.placeholder

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import ai.jobpilot.android.ui.components.BrandHeader
import ai.jobpilot.android.ui.components.PhoneFrame
import ai.jobpilot.android.ui.discover.DiscoverBottomBar
import ai.jobpilot.android.ui.theme.MutedSage
import ai.jobpilot.android.ui.theme.Paper
import ai.jobpilot.android.ui.theme.SoftBorder

/**
 * Lightweight native destination for bottom-navigation areas that are not
 * implemented yet. It intentionally reads as a placeholder, not a feature.
 */
@Composable
internal fun PlaceholderScreen(
    title: String,
    selectedDestination: String,
    onDestinationSelected: (String) -> Unit,
    usePreviewFrame: Boolean = true,
) {
    PhoneFrame(usePreviewFrame) {
        Column(Modifier.fillMaxSize()) {
            Column(
                Modifier
                    .weight(1f)
                    .padding(horizontal = 20.dp),
            ) {
                Spacer(Modifier.height(18.dp))
                BrandHeader()
                Spacer(Modifier.height(40.dp))
                Text(title, style = MaterialTheme.typography.headlineMedium)
                Spacer(Modifier.height(8.dp))
                Text(
                    "This area of the native app is being prepared.",
                    style = MaterialTheme.typography.bodyMedium,
                )
                Spacer(Modifier.height(24.dp))
                Surface(
                    shape = RoundedCornerShape(24.dp),
                    color = Paper.copy(alpha = 0.7f),
                    border = BorderStroke(1.dp, SoftBorder),
                ) {
                    Column(Modifier.padding(24.dp)) {
                        Text("Coming soon", style = MaterialTheme.typography.titleLarge)
                        Spacer(Modifier.height(8.dp))
                        Text(
                            "We are building this experience next. For now, use Discover to browse roles.",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        Spacer(Modifier.height(12.dp))
                        Text(
                            "No data is loaded in this placeholder.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MutedSage,
                        )
                    }
                }
            }
            DiscoverBottomBar(selectedDestination, onDestinationSelected)
        }
    }
}
