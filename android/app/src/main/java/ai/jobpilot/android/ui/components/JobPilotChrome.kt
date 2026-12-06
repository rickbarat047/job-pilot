package ai.jobpilot.android.ui.components

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ai.jobpilot.android.ui.theme.*

// Shared frame, backdrop and brand pieces
// ---------------------------------------------------------------------------

@Composable
internal fun PhoneFrame(usePreviewFrame: Boolean = true, content: @Composable () -> Unit) {
    if (!usePreviewFrame) {
        Box(Modifier.fillMaxSize().background(SageScreen)) {
            content()
        }
        return
    }
    Box(
        Modifier
            .fillMaxSize()
            .background(Botanical)
            .padding(10.dp),
    ) {
        Box(
            Modifier
                .fillMaxSize()
                .clip(RoundedCornerShape(30.dp))
                .background(SageScreen),
        ) {
            Canvas(Modifier.fillMaxSize()) {
                drawCircle(
                    Paper.copy(alpha = 0.35f),
                    radius = size.width * 0.55f,
                    center = Offset(size.width * 1.02f, size.height * 0.06f),
                )
                drawCircle(
                    SageSecondary.copy(alpha = 0.22f),
                    radius = size.width * 0.42f,
                    center = Offset(-size.width * 0.08f, size.height * 0.78f),
                )
                drawCircle(
                    DeepGreen.copy(alpha = 0.04f),
                    radius = size.width * 0.26f,
                    center = Offset(size.width * 0.86f, size.height * 0.92f),
                )
            }
            content()
        }
    }
}

@Composable
internal fun BrandHeader() {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(13.dp).background(DeepGreen, RoundedCornerShape(2.dp)))
        Spacer(Modifier.width(6.dp))
        Box(Modifier.size(6.dp).offset(y = 4.dp).background(SageSecondary, RoundedCornerShape(1.dp)))
        Spacer(Modifier.width(10.dp))
        Text(
            "JobPilot",
            fontFamily = FontFamily.Serif,
            fontSize = 24.sp,
            color = ForestInk,
            letterSpacing = 0.5.sp,
        )
        Spacer(Modifier.weight(1f))
        Surface(
            shape = CircleShape,
            color = Paper.copy(alpha = 0.7f),
            border = BorderStroke(1.dp, SoftBorder),
            modifier = Modifier.size(34.dp),
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(Icons.Filled.Menu, contentDescription = "Menu", tint = ForestInk, modifier = Modifier.size(17.dp))
            }
        }
    }
}

// ---------------------------------------------------------------------------
