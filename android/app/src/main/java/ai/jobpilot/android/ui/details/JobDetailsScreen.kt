package ai.jobpilot.android.ui.details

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
import ai.jobpilot.android.ui.components.*
import ai.jobpilot.android.data.sample.DashboardSampleData
import ai.jobpilot.android.model.*

// Screen B - Job details
// ---------------------------------------------------------------------------

@Composable
internal fun JobDetailsScreen(
    job: SampleJobOpportunity = DashboardSampleData.opportunities.first(),
    usePreviewFrame: Boolean = true,
    saved: Boolean = false,
    onToggleSaved: () -> Unit = {},
    onBack: () -> Unit = {},
) {
    PhoneFrame(usePreviewFrame) {
        Column(Modifier.fillMaxSize()) {
            Column(
                Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 22.dp),
            ) {
                Spacer(Modifier.height(16.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    CircleIconButton(Icons.AutoMirrored.Filled.ArrowBack, "Back", onBack)
                    Spacer(Modifier.weight(1f))
                    CircleIconButton(
                        if (saved) Icons.Filled.Favorite else Icons.Filled.FavoriteBorder,
                        if (saved) "Remove from saved" else "Save job",
                    ) { onToggleSaved() }
                }
                Spacer(Modifier.height(12.dp))
                Box(
                    Modifier
                        .fillMaxWidth()
                        .height(200.dp)
                        .clip(RoundedCornerShape(24.dp))
                        .background(SageTint.copy(alpha = 0.55f))
                        .border(1.dp, SoftBorder.copy(alpha = 0.7f), RoundedCornerShape(24.dp)),
                ) {
                    JobIllustration(job.role, Modifier.fillMaxSize())
                }
                Spacer(Modifier.height(16.dp))
                Text(
                    job.role,
                    style = MaterialTheme.typography.headlineMedium,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    job.company,
                    fontSize = 13.sp,
                    color = ForestInk,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(2.dp))
                Text(
                    job.location,
                    fontSize = 12.sp,
                    color = MutedSage,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(10.dp))
                Surface(
                    shape = RoundedCornerShape(100.dp),
                    color = SageTint,
                    border = BorderStroke(1.dp, SoftBorder),
                    modifier = Modifier.align(Alignment.CenterHorizontally),
                ) {
                    Text(
                        "${job.matchPercent}% match",
                        fontSize = 11.sp,
                        color = DeepGreen,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
                    )
                }
                Spacer(Modifier.height(12.dp))
                Text(
                    job.salary,
                    fontFamily = FontFamily.Serif,
                    fontSize = 30.sp,
                    color = DeepGreen,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(16.dp))
                JobQuickFacts(job)
                Spacer(Modifier.height(20.dp))
                Box(Modifier.fillMaxWidth().height(1.dp).background(SoftBorder))
                Spacer(Modifier.height(18.dp))
                Text("About this role", style = MaterialTheme.typography.titleLarge)
                Spacer(Modifier.height(8.dp))
                Text(
                    "A role focused on building and improving Android experiences within a fintech product environment.",
                    style = MaterialTheme.typography.bodyMedium,
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    "Illustrative sample content",
                    fontSize = 10.sp,
                    color = MutedSage.copy(alpha = 0.8f),
                    fontStyle = androidx.compose.ui.text.font.FontStyle.Italic,
                )
                Spacer(Modifier.height(14.dp))
                ExpandableDetailSection(
                    "Role overview",
                    "Role details will appear here from the job listing.",
                    defaultExpanded = true,
                )
                ExpandableDetailSection("Employment details", "${job.employment} · ${job.location}")
                ExpandableDetailSection("Application information", "Applications are submitted through JobPilot after you approve them.")
                Spacer(Modifier.height(20.dp))
            }
            ApplyBar()
        }
    }
}

@Composable
internal fun JobQuickFacts(job: SampleJobOpportunity) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            QuickFact(Icons.Filled.Star, "${job.matchPercent}% match")
            QuickFact(Icons.Filled.LocationOn, "Bengaluru")
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            QuickFact(Icons.Filled.Home, "Hybrid")
            QuickFact(Icons.Filled.DateRange, "Full-time")
            QuickFact(null, job.salary)
        }
    }
}

@Composable
internal fun QuickFact(icon: ImageVector?, label: String) {
    Surface(
        shape = RoundedCornerShape(100.dp),
        color = Paper.copy(alpha = 0.65f),
        border = BorderStroke(1.dp, SoftBorder),
    ) {
        Row(
            Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (icon != null) {
                Icon(icon, contentDescription = null, tint = DeepGreen, modifier = Modifier.size(11.dp))
                Spacer(Modifier.width(4.dp))
            }
            Text(label, fontSize = 10.sp, color = ForestInk)
        }
    }
}

@Composable
internal fun CircleIconButton(icon: ImageVector, description: String, onClick: () -> Unit) {
    Surface(
        shape = CircleShape,
        color = Paper,
        border = BorderStroke(1.dp, SoftBorder),
        modifier = Modifier.size(38.dp).clickable(onClick = onClick),
    ) {
        Box(contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = description, tint = ForestInk, modifier = Modifier.size(17.dp))
        }
    }
}

@Composable
internal fun ExpandableDetailSection(title: String, body: String, defaultExpanded: Boolean = false) {
    var expanded by remember { mutableStateOf(defaultExpanded) }
    val progress by animateFloatAsState(if (expanded) 1f else 0f, label = "accordion")
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .clickable { expanded = !expanded }
            .background(if (expanded) SageTint.copy(alpha = 0.55f) else Color.Transparent),
    ) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(title, fontSize = 13.sp, color = ForestInk, modifier = Modifier.weight(1f))
            Icon(
                Icons.Filled.Add,
                contentDescription = if (expanded) "Collapse $title" else "Expand $title",
                tint = ForestInk,
                modifier = Modifier.size(16.dp).rotate(45f * progress),
            )
        }
        if (expanded) {
            Text(
                body,
                fontSize = 12.sp,
                lineHeight = 18.sp,
                color = MutedSage,
                modifier = Modifier
                    .padding(start = 12.dp, end = 12.dp, bottom = 14.dp)
                    .graphicsLayer { alpha = progress },
            )
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(SoftBorder))
    }
}

@Composable
internal fun ApplyBar() {
    Box(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 12.dp)) {
        Surface(
            shape = RoundedCornerShape(100.dp),
            color = Paper,
            border = BorderStroke(1.dp, SoftBorder),
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp)
                .shadow(6.dp, RoundedCornerShape(100.dp)),
        ) {
            Row(
                Modifier.fillMaxSize(),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Apply now", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = DeepGreen)
                Spacer(Modifier.width(6.dp))
                Icon(
                    Icons.AutoMirrored.Filled.ArrowForward,
                    contentDescription = null,
                    tint = DeepGreen,
                    modifier = Modifier.size(15.dp),
                )
            }
        }
    }
}

// ---------------------------------------------------------------------------
