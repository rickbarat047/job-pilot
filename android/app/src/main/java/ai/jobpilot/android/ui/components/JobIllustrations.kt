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

// Job illustrations - original Compose Canvas artwork
// ---------------------------------------------------------------------------

@Composable
internal fun JobIllustration(role: String, modifier: Modifier = Modifier) {
    when (role) {
        "Senior Android Engineer" -> AndroidEngineerIllustration(modifier)
        "Product Engineer" -> ProductEngineerIllustration(modifier)
        else -> KotlinDeveloperIllustration(modifier)
    }
}

@Composable
internal fun AndroidEngineerIllustration(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val w = size.width
        val h = size.height
        val unit = h / 100f

        // Layered organic background.
        drawCircle(SageSecondary.copy(alpha = 0.38f), radius = h * 0.44f, center = Offset(w * 0.20f, h * 0.28f))
        drawCircle(Paper.copy(alpha = 0.45f), radius = h * 0.30f, center = Offset(w * 0.84f, h * 0.82f))
        drawCircle(DeepGreen.copy(alpha = 0.06f), radius = h * 0.18f, center = Offset(w * 0.88f, h * 0.20f))

        // Phone silhouette.
        val phoneW = w * 0.32f
        val phoneH = h * 0.76f
        val phoneX = w * 0.34f
        val phoneY = h * 0.12f
        drawRoundRect(
            Paper.copy(alpha = 0.94f),
            topLeft = Offset(phoneX, phoneY),
            size = Size(phoneW, phoneH),
            cornerRadius = CornerRadius(phoneW * 0.14f),
        )
        drawRoundRect(
            DeepGreen.copy(alpha = 0.16f),
            topLeft = Offset(phoneX, phoneY),
            size = Size(phoneW, phoneH),
            cornerRadius = CornerRadius(phoneW * 0.14f),
            style = Stroke(width = 1.dp.toPx()),
        )

        // Screen.
        val inset = phoneW * 0.07f
        drawRoundRect(
            SageScreen,
            topLeft = Offset(phoneX + inset, phoneY + inset),
            size = Size(phoneW - inset * 2, phoneH - inset * 2),
            cornerRadius = CornerRadius(phoneW * 0.10f),
        )

        // Status bar and header.
        drawRoundRect(
            ForestInk.copy(alpha = 0.35f),
            topLeft = Offset(phoneX + phoneW * 0.34f, phoneY + phoneH * 0.055f),
            size = Size(phoneW * 0.32f, 1.6.dp.toPx()),
            cornerRadius = CornerRadius(1.dp.toPx()),
        )
        drawRoundRect(
            DeepGreen,
            topLeft = Offset(phoneX + phoneW * 0.14f, phoneY + phoneH * 0.12f),
            size = Size(phoneW * 0.46f, phoneH * 0.035f),
            cornerRadius = CornerRadius(3.dp.toPx()),
        )
        drawRoundRect(
            MutedSage.copy(alpha = 0.5f),
            topLeft = Offset(phoneX + phoneW * 0.14f, phoneY + phoneH * 0.17f),
            size = Size(phoneW * 0.30f, phoneH * 0.022f),
            cornerRadius = CornerRadius(2.dp.toPx()),
        )

        // UI cards inside the phone.
        drawRoundRect(
            Paper,
            topLeft = Offset(phoneX + phoneW * 0.12f, phoneY + phoneH * 0.24f),
            size = Size(phoneW * 0.76f, phoneH * 0.17f),
            cornerRadius = CornerRadius(6.dp.toPx()),
        )
        drawRoundRect(
            DeepGreen.copy(alpha = 0.20f),
            topLeft = Offset(phoneX + phoneW * 0.18f, phoneY + phoneH * 0.28f),
            size = Size(phoneW * 0.30f, phoneH * 0.022f),
            cornerRadius = CornerRadius(2.dp.toPx()),
        )
        drawRoundRect(
            SageSecondary,
            topLeft = Offset(phoneX + phoneW * 0.18f, phoneY + phoneH * 0.33f),
            size = Size(phoneW * 0.44f, phoneH * 0.018f),
            cornerRadius = CornerRadius(2.dp.toPx()),
        )
        drawRoundRect(
            DeepGreen.copy(alpha = 0.55f),
            topLeft = Offset(phoneX + phoneW * 0.18f, phoneY + phoneH * 0.37f),
            size = Size(phoneW * 0.20f, phoneH * 0.018f),
            cornerRadius = CornerRadius(2.dp.toPx()),
        )

        drawRoundRect(
            Paper.copy(alpha = 0.85f),
            topLeft = Offset(phoneX + phoneW * 0.12f, phoneY + phoneH * 0.45f),
            size = Size(phoneW * 0.76f, phoneH * 0.12f),
            cornerRadius = CornerRadius(6.dp.toPx()),
        )
        drawCircle(
            SageSecondary,
            radius = phoneW * 0.07f,
            center = Offset(phoneX + phoneW * 0.24f, phoneY + phoneH * 0.51f),
        )
        drawRoundRect(
            MutedSage.copy(alpha = 0.5f),
            topLeft = Offset(phoneX + phoneW * 0.36f, phoneY + phoneH * 0.48f),
            size = Size(phoneW * 0.36f, phoneH * 0.018f),
            cornerRadius = CornerRadius(2.dp.toPx()),
        )
        drawRoundRect(
            SageSecondary,
            topLeft = Offset(phoneX + phoneW * 0.36f, phoneY + phoneH * 0.52f),
            size = Size(phoneW * 0.24f, phoneH * 0.014f),
            cornerRadius = CornerRadius(2.dp.toPx()),
        )

        // Code detail lines.
        val codeStart = phoneY + phoneH * 0.64f
        val widths = listOf(0.44f, 0.60f, 0.34f, 0.52f, 0.28f)
        widths.forEachIndexed { index, fraction ->
            drawRoundRect(
                color = if (index % 2 == 0) DeepGreen.copy(alpha = 0.55f) else MutedSage.copy(alpha = 0.45f),
                topLeft = Offset(phoneX + phoneW * (0.16f + if (index % 3 == 1) 0.06f else 0f), codeStart + index * unit * 5.2f),
                size = Size(phoneW * fraction, 1.8.dp.toPx()),
                cornerRadius = CornerRadius(1.dp.toPx()),
            )
        }

        // Floating UI chip.
        drawRoundRect(
            Paper.copy(alpha = 0.96f),
            topLeft = Offset(w * 0.66f, h * 0.30f),
            size = Size(w * 0.22f, h * 0.15f),
            cornerRadius = CornerRadius(8.dp.toPx()),
        )
        drawCircle(DeepGreen, radius = 2.4.dp.toPx(), center = Offset(w * 0.70f, h * 0.35f))
        drawRoundRect(
            SageSecondary,
            topLeft = Offset(w * 0.735f, h * 0.345f),
            size = Size(w * 0.10f, 1.6.dp.toPx()),
            cornerRadius = CornerRadius(1.dp.toPx()),
        )
        drawRoundRect(
            MutedSage.copy(alpha = 0.5f),
            topLeft = Offset(w * 0.70f, h * 0.39f),
            size = Size(w * 0.13f, 1.6.dp.toPx()),
            cornerRadius = CornerRadius(1.dp.toPx()),
        )
    }
}

@Composable
internal fun ProductEngineerIllustration(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val w = size.width
        val h = size.height

        // Layered background surfaces.
        rotate(-8f, pivot = Offset(w * 0.5f, h * 0.5f)) {
            drawRoundRect(
                SageSecondary.copy(alpha = 0.35f),
                topLeft = Offset(w * 0.14f, h * 0.20f),
                size = Size(w * 0.62f, h * 0.58f),
                cornerRadius = CornerRadius(16.dp.toPx()),
            )
        }
        drawCircle(Paper.copy(alpha = 0.40f), radius = h * 0.34f, center = Offset(w * 0.86f, h * 0.24f))

        // Main dashboard panel.
        val panelX = w * 0.20f
        val panelY = h * 0.16f
        val panelW = w * 0.54f
        val panelH = h * 0.54f
        drawRoundRect(
            Paper.copy(alpha = 0.96f),
            topLeft = Offset(panelX, panelY),
            size = Size(panelW, panelH),
            cornerRadius = CornerRadius(12.dp.toPx()),
        )
        drawRoundRect(
            DeepGreen.copy(alpha = 0.12f),
            topLeft = Offset(panelX, panelY),
            size = Size(panelW, panelH),
            cornerRadius = CornerRadius(12.dp.toPx()),
            style = Stroke(width = 1.dp.toPx()),
        )

        // Window dots and sidebar.
        listOf(0.06f, 0.11f, 0.16f).forEach { offsetFraction ->
            drawCircle(
                SageSecondary,
                radius = 2.dp.toPx(),
                center = Offset(panelX + panelW * offsetFraction, panelY + panelH * 0.07f),
            )
        }
        drawRoundRect(
            SageTint,
            topLeft = Offset(panelX + panelW * 0.06f, panelY + panelH * 0.15f),
            size = Size(panelW * 0.20f, panelH * 0.70f),
            cornerRadius = CornerRadius(6.dp.toPx()),
        )
        drawRoundRect(
            DeepGreen.copy(alpha = 0.35f),
            topLeft = Offset(panelX + panelW * 0.10f, panelY + panelH * 0.22f),
            size = Size(panelW * 0.12f, 2.dp.toPx()),
            cornerRadius = CornerRadius(1.dp.toPx()),
        )
        drawRoundRect(
            SageSecondary,
            topLeft = Offset(panelX + panelW * 0.10f, panelY + panelH * 0.29f),
            size = Size(panelW * 0.09f, 2.dp.toPx()),
            cornerRadius = CornerRadius(1.dp.toPx()),
        )
        drawRoundRect(
            SageSecondary,
            topLeft = Offset(panelX + panelW * 0.10f, panelY + panelH * 0.35f),
            size = Size(panelW * 0.11f, 2.dp.toPx()),
            cornerRadius = CornerRadius(1.dp.toPx()),
        )

        // Bar chart.
        val chartX = panelX + panelW * 0.32f
        val chartBottom = panelY + panelH * 0.58f
        val barWidth = panelW * 0.055f
        val barHeights = listOf(0.20f, 0.30f, 0.16f, 0.26f)
        barHeights.forEachIndexed { index, fraction ->
            drawRoundRect(
                if (index == 1) DeepGreen else SageSecondary,
                topLeft = Offset(chartX + index * barWidth * 1.7f, chartBottom - panelH * fraction),
                size = Size(barWidth, panelH * fraction),
                cornerRadius = CornerRadius(2.dp.toPx()),
            )
        }
        drawLine(
            SoftBorder,
            start = Offset(chartX, chartBottom + 2.dp.toPx()),
            end = Offset(chartX + barWidth * 7f, chartBottom + 2.dp.toPx()),
            strokeWidth = 1.dp.toPx(),
        )

        // Line chart card.
        drawRoundRect(
            Paper,
            topLeft = Offset(panelX + panelW * 0.06f, panelY + panelH * 0.62f),
            size = Size(panelW * 0.86f, panelH * 0.28f),
            cornerRadius = CornerRadius(6.dp.toPx()),
        )
        val linePath = Path().apply {
            moveTo(panelX + panelW * 0.12f, panelY + panelH * 0.80f)
            lineTo(panelX + panelW * 0.28f, panelY + panelH * 0.74f)
            lineTo(panelX + panelW * 0.44f, panelY + panelH * 0.78f)
            lineTo(panelX + panelW * 0.60f, panelY + panelH * 0.68f)
            lineTo(panelX + panelW * 0.78f, panelY + panelH * 0.72f)
        }
        drawPath(linePath, DeepGreen, style = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round))
        listOf(0.12f to 0.80f, 0.28f to 0.74f, 0.44f to 0.78f, 0.60f to 0.68f, 0.78f to 0.72f).forEach { (x, y) ->
            drawCircle(Paper, radius = 2.4.dp.toPx(), center = Offset(panelX + panelW * x, panelY + panelH * y))
            drawCircle(DeepGreen, radius = 1.4.dp.toPx(), center = Offset(panelX + panelW * x, panelY + panelH * y))
        }

        // Floating metric card.
        drawRoundRect(
            DeepGreen,
            topLeft = Offset(w * 0.62f, h * 0.52f),
            size = Size(w * 0.22f, h * 0.20f),
            cornerRadius = CornerRadius(10.dp.toPx()),
        )
        drawCircle(
            SageSecondary,
            radius = 3.dp.toPx(),
            center = Offset(w * 0.67f, h * 0.57f),
        )
        drawRoundRect(
            Paper.copy(alpha = 0.7f),
            topLeft = Offset(w * 0.66f, h * 0.62f),
            size = Size(w * 0.13f, 1.8.dp.toPx()),
            cornerRadius = CornerRadius(1.dp.toPx()),
        )
        drawRoundRect(
            Paper.copy(alpha = 0.45f),
            topLeft = Offset(w * 0.66f, h * 0.66f),
            size = Size(w * 0.09f, 1.8.dp.toPx()),
            cornerRadius = CornerRadius(1.dp.toPx()),
        )

        // Donut accent.
        drawCircle(
            SageSecondary,
            radius = h * 0.075f,
            center = Offset(w * 0.82f, h * 0.78f),
        )
        drawCircle(
            Paper,
            radius = h * 0.045f,
            center = Offset(w * 0.82f, h * 0.78f),
        )
    }
}

@Composable
internal fun KotlinDeveloperIllustration(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val w = size.width
        val h = size.height

        // Geometric background and bracket motifs.
        drawCircle(SageSecondary.copy(alpha = 0.35f), radius = h * 0.40f, center = Offset(w * 0.82f, h * 0.28f))
        drawCircle(Paper.copy(alpha = 0.40f), radius = h * 0.26f, center = Offset(w * 0.16f, h * 0.78f))
        drawLine(
            DeepGreen.copy(alpha = 0.25f),
            start = Offset(w * 0.08f, h * 0.24f),
            end = Offset(w * 0.14f, h * 0.30f),
            strokeWidth = 2.dp.toPx(),
            cap = StrokeCap.Round,
        )
        drawLine(
            DeepGreen.copy(alpha = 0.25f),
            start = Offset(w * 0.14f, h * 0.30f),
            end = Offset(w * 0.08f, h * 0.36f),
            strokeWidth = 2.dp.toPx(),
            cap = StrokeCap.Round,
        )
        drawLine(
            DeepGreen.copy(alpha = 0.25f),
            start = Offset(w * 0.92f, h * 0.62f),
            end = Offset(w * 0.98f, h * 0.68f),
            strokeWidth = 2.dp.toPx(),
            cap = StrokeCap.Round,
        )
        drawLine(
            DeepGreen.copy(alpha = 0.25f),
            start = Offset(w * 0.98f, h * 0.68f),
            end = Offset(w * 0.92f, h * 0.74f),
            strokeWidth = 2.dp.toPx(),
            cap = StrokeCap.Round,
        )

        // Editor window.
        val editorX = w * 0.16f
        val editorY = h * 0.16f
        val editorW = w * 0.62f
        val editorH = h * 0.62f
        drawRoundRect(
            DeepGreen,
            topLeft = Offset(editorX, editorY),
            size = Size(editorW, editorH),
            cornerRadius = CornerRadius(10.dp.toPx()),
        )
        // Title bar.
        drawRoundRect(
            ForestInk,
            topLeft = Offset(editorX, editorY),
            size = Size(editorW, editorH * 0.14f),
            cornerRadius = CornerRadius(10.dp.toPx()),
        )
        listOf(0.05f, 0.10f, 0.15f).forEach { offsetFraction ->
            drawCircle(
                SageSecondary,
                radius = 2.dp.toPx(),
                center = Offset(editorX + editorW * offsetFraction, editorY + editorH * 0.07f),
            )
        }

        // Code lines with indentation.
        val lineStartY = editorY + editorH * 0.26f
        data class CodeLine(val indent: Float, val width: Float, val color: Color)
        val lines = listOf(
            CodeLine(0.04f, 0.34f, SageSecondary),
            CodeLine(0.10f, 0.42f, Paper.copy(alpha = 0.55f)),
            CodeLine(0.10f, 0.28f, SageSecondary.copy(alpha = 0.8f)),
            CodeLine(0.16f, 0.36f, Paper.copy(alpha = 0.40f)),
            CodeLine(0.16f, 0.22f, SageSecondary),
            CodeLine(0.10f, 0.30f, Paper.copy(alpha = 0.50f)),
            CodeLine(0.04f, 0.24f, SageSecondary.copy(alpha = 0.8f)),
        )
        lines.forEachIndexed { index, line ->
            drawRoundRect(
                line.color,
                topLeft = Offset(editorX + editorW * line.indent, lineStartY + index * editorH * 0.075f),
                size = Size(editorW * line.width, 1.8.dp.toPx()),
                cornerRadius = CornerRadius(1.dp.toPx()),
            )
        }

        // Terminal strip.
        drawRoundRect(
            ForestInk.copy(alpha = 0.65f),
            topLeft = Offset(editorX + editorW * 0.06f, editorY + editorH * 0.82f),
            size = Size(editorW * 0.70f, editorH * 0.10f),
            cornerRadius = CornerRadius(4.dp.toPx()),
        )
        drawLine(
            SageSecondary,
            start = Offset(editorX + editorW * 0.10f, editorY + editorH * 0.855f),
            end = Offset(editorX + editorW * 0.13f, editorY + editorH * 0.87f),
            strokeWidth = 1.6.dp.toPx(),
            cap = StrokeCap.Round,
        )
        drawLine(
            SageSecondary,
            start = Offset(editorX + editorW * 0.13f, editorY + editorH * 0.87f),
            end = Offset(editorX + editorW * 0.10f, editorY + editorH * 0.885f),
            strokeWidth = 1.6.dp.toPx(),
            cap = StrokeCap.Round,
        )
        drawRoundRect(
            SageSecondary.copy(alpha = 0.7f),
            topLeft = Offset(editorX + editorW * 0.16f, editorY + editorH * 0.865f),
            size = Size(editorW * 0.22f, 1.6.dp.toPx()),
            cornerRadius = CornerRadius(1.dp.toPx()),
        )

        // Floating code chip.
        drawRoundRect(
            Paper.copy(alpha = 0.96f),
            topLeft = Offset(w * 0.64f, h * 0.58f),
            size = Size(w * 0.22f, h * 0.17f),
            cornerRadius = CornerRadius(8.dp.toPx()),
        )
        drawRoundRect(
            DeepGreen.copy(alpha = 0.55f),
            topLeft = Offset(w * 0.68f, h * 0.63f),
            size = Size(w * 0.10f, 1.8.dp.toPx()),
            cornerRadius = CornerRadius(1.dp.toPx()),
        )
        drawRoundRect(
            SageSecondary,
            topLeft = Offset(w * 0.68f, h * 0.67f),
            size = Size(w * 0.14f, 1.8.dp.toPx()),
            cornerRadius = CornerRadius(1.dp.toPx()),
        )
        drawRoundRect(
            MutedSage.copy(alpha = 0.5f),
            topLeft = Offset(w * 0.68f, h * 0.71f),
            size = Size(w * 0.08f, 1.8.dp.toPx()),
            cornerRadius = CornerRadius(1.dp.toPx()),
        )
    }
}

// ---------------------------------------------------------------------------
