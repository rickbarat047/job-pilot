package ai.jobpilot.android.ui.discover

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
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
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

// Screen A - Discover
// ---------------------------------------------------------------------------

@Composable
internal fun DiscoverScreen(
    usePreviewFrame: Boolean = true,
    savedJobIds: Set<String> = emptySet(),
    onToggleSaved: (String) -> Unit = {},
    onJobClick: (String) -> Unit = {},
) {
    PhoneFrame(usePreviewFrame) {
        Column(Modifier.fillMaxSize()) {
            Column(
                Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp),
            ) {
                Spacer(Modifier.height(18.dp))
                BrandHeader()
                Spacer(Modifier.height(26.dp))
                Text(
                    "Find a career that\nfeels like yours.",
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                    style = MaterialTheme.typography.displayLarge,
                )
                Spacer(Modifier.height(20.dp))
                SearchPill()
                Spacer(Modifier.height(18.dp))
                CategoryRow()
                Spacer(Modifier.height(18.dp))
                FeaturedCarousel(savedJobIds, onToggleSaved, onJobClick)
                Spacer(Modifier.height(24.dp))
                ActivitySection()
                Spacer(Modifier.height(22.dp))
            }
            DiscoverBottomBar()
        }
    }
}

@Composable
internal fun SearchPill() {
    Row(
        Modifier
            .fillMaxWidth()
            .shadow(4.dp, RoundedCornerShape(100.dp))
            .background(Paper, RoundedCornerShape(100.dp))
            .border(1.dp, SoftBorder, RoundedCornerShape(100.dp))
            .padding(start = 16.dp, end = 10.dp, top = 10.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Filled.Search, contentDescription = null, tint = MutedSage, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(10.dp))
        Text(
            "Search roles, companies, or skills",
            style = MaterialTheme.typography.bodyMedium,
            maxLines = 1,
            modifier = Modifier.weight(1f),
        )
        Box(
            Modifier
                .size(28.dp)
                .background(SageTint, RoundedCornerShape(8.dp)),
            contentAlignment = Alignment.Center,
        ) {
            FilterGlyph()
        }
    }
}

@Composable
internal fun FilterGlyph() {
    Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Box(Modifier.width(12.dp).height(1.5.dp).background(DeepGreen, RoundedCornerShape(1.dp)))
        Box(Modifier.width(9.dp).height(1.5.dp).background(DeepGreen, RoundedCornerShape(1.dp)))
        Box(Modifier.width(5.dp).height(1.5.dp).background(DeepGreen, RoundedCornerShape(1.dp)))
    }
}

@Composable
internal fun CategoryRow() {
    val categories = listOf("For You", "Remote", "Full-time", "Saved")
    var activeCategory by remember { mutableStateOf(0) }
    Row(horizontalArrangement = Arrangement.spacedBy(22.dp), verticalAlignment = Alignment.CenterVertically) {
        categories.forEachIndexed { index, label ->
            val active = index == activeCategory
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.clickable { activeCategory = index },
            ) {
                Text(
                    label,
                    fontSize = 12.sp,
                    color = if (active) ForestInk else MutedSage,
                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                )
                Spacer(Modifier.height(5.dp))
                Box(
                    Modifier
                        .height(1.5.dp)
                        .width(if (active) 18.dp else 0.dp)
                        .background(if (active) DeepGreen else Color.Transparent),
                )
            }
        }
    }
}

@Composable
internal fun FeaturedCarousel(
    savedJobIds: Set<String>,
    onToggleSaved: (String) -> Unit,
    onJobClick: (String) -> Unit,
) {
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val cardWidth = maxWidth - 96.dp
        LazyRow(
            contentPadding = PaddingValues(horizontal = 48.dp),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            items(DashboardSampleData.opportunities) { opportunity ->
                FeaturedJobCard(
                    opportunity = opportunity,
                    width = cardWidth,
                    saved = opportunity.role in savedJobIds,
                    onToggleSaved = { onToggleSaved(opportunity.role) },
                    onClick = { onJobClick(opportunity.role) },
                )
            }
        }
    }
}

@Composable
internal fun FeaturedJobCard(
    opportunity: SampleJobOpportunity,
    width: Dp,
    saved: Boolean,
    onToggleSaved: () -> Unit,
    onClick: () -> Unit,
) {
    val shape = RoundedCornerShape(26.dp)
    Surface(
        modifier = Modifier
            .width(width)
            .height(330.dp)
            .shadow(8.dp, shape)
            .testTag("job-card-${opportunity.role}")
            .clickable(onClick = onClick),
        shape = shape,
        color = FeaturedGreen,
    ) {
        Column(Modifier.fillMaxSize()) {
            Box(Modifier.fillMaxWidth().weight(1f)) {
                JobIllustration(opportunity.role, Modifier.fillMaxSize())
                Surface(
                    shape = RoundedCornerShape(100.dp),
                    color = DeepGreen,
                    modifier = Modifier.align(Alignment.TopStart).padding(12.dp),
                ) {
                    Text(
                        "${opportunity.matchPercent}% match",
                        color = Paper,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
                Box(
                    Modifier
                        .align(Alignment.TopEnd)
                        .padding(12.dp)
                        .size(26.dp)
                        .background(Paper.copy(alpha = 0.75f), CircleShape)
                        .clickable(onClick = onToggleSaved),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        if (saved) Icons.Filled.Favorite else Icons.Filled.FavoriteBorder,
                        contentDescription = if (saved) "Remove from saved" else "Save job",
                        tint = DeepGreen,
                        modifier = Modifier.size(15.dp),
                    )
                }
            }
            Column(Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
                Text(
                    opportunity.role,
                    style = MaterialTheme.typography.titleLarge,
                    maxLines = 2,
                )
                Spacer(Modifier.height(3.dp))
                Text(opportunity.company, fontSize = 12.sp, color = ForestInk)
                Spacer(Modifier.height(2.dp))
                Text(opportunity.location, fontSize = 11.sp, color = MutedSage)
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        opportunity.employment,
                        fontSize = 10.sp,
                        color = MutedSage,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        opportunity.salary,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = DeepGreen,
                    )
                }
            }
        }
    }
}

@Composable
internal fun ActivitySection() {
    Column(Modifier.fillMaxWidth()) {
        Box(Modifier.fillMaxWidth().height(1.dp).background(SoftBorder))
        Spacer(Modifier.height(14.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            StatItem(Icons.Filled.Search, DashboardSampleData.stats[0])
            MetricDivider()
            StatItem(Icons.AutoMirrored.Filled.Send, DashboardSampleData.stats[1])
            MetricDivider()
            StatItem(Icons.Filled.Person, DashboardSampleData.stats[2])
        }
        Spacer(Modifier.height(18.dp))
        ApplicationTimeline()
    }
}

@Composable
internal fun StatItem(icon: ImageVector, stat: SampleDashboardStat) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(
            Modifier.size(24.dp).background(SageTint, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, contentDescription = null, tint = DeepGreen, modifier = Modifier.size(12.dp))
        }
        Spacer(Modifier.width(8.dp))
        Column {
            Text(stat.value, fontFamily = FontFamily.Serif, fontSize = 20.sp, color = ForestInk)
            Text(stat.label, fontSize = 9.sp, color = MutedSage)
        }
    }
}

@Composable
internal fun MetricDivider() {
    Box(
        Modifier
            .padding(horizontal = 12.dp)
            .width(1.dp)
            .height(26.dp)
            .background(SoftBorder),
    )
}

@Composable
internal fun ApplicationTimeline() {
    val stages = DashboardSampleData.stages
    val colors = listOf(SageSecondary, DeepGreen, Botanical, ForestInk)
    Column(Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Application progress", fontSize = 12.sp, color = ForestInk, fontWeight = FontWeight.Medium)
            Spacer(Modifier.weight(1f))
            Text("62%", fontFamily = FontFamily.Serif, fontSize = 18.sp, color = DeepGreen)
        }
        Spacer(Modifier.height(12.dp))
        Row(Modifier.fillMaxWidth()) {
            stages.forEachIndexed { index, stage ->
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            Modifier
                                .weight(1f)
                                .height(1.dp)
                                .background(if (index == 0) Color.Transparent else SoftBorder),
                        )
                        Box(
                            Modifier
                                .size(10.dp)
                                .background(colors[index], CircleShape)
                                .border(2.dp, SageScreen, CircleShape),
                        )
                        Box(
                            Modifier
                                .weight(1f)
                                .height(1.dp)
                                .background(if (index == stages.lastIndex) Color.Transparent else SoftBorder),
                        )
                    }
                    Spacer(Modifier.height(7.dp))
                    Text(stage.label, fontSize = 9.sp, color = ForestInk, fontWeight = FontWeight.Medium)
                    Text(stage.count.toString(), fontFamily = FontFamily.Serif, fontSize = 18.sp, color = colors[index])
                }
            }
        }
    }
}

@Composable
internal fun DiscoverBottomBar(
    selectedDestination: String = "Discover",
    onDestinationSelected: (String) -> Unit = {},
) {
    var selected by rememberSaveable { mutableStateOf(selectedDestination) }
    Box(Modifier.fillMaxWidth().height(86.dp)) {
        Row(
            Modifier
                .fillMaxWidth()
                .height(72.dp)
                .align(Alignment.BottomCenter)
                .shadow(10.dp)
                .background(Paper),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            BottomNavItem(Icons.Filled.Home, "Home", selected == "Home", { selected = "Home"; onDestinationSelected("Home") }, Modifier.weight(1f))
            RaisedNavItem(selected = selected == "Discover", onClick = { selected = "Discover"; onDestinationSelected("Discover") })
            BottomNavItem(Icons.AutoMirrored.Filled.List, "Applications", selected == "Applications", { selected = "Applications"; onDestinationSelected("Applications") }, Modifier.weight(1f))
            BottomNavItem(Icons.Filled.Person, "Profile", selected == "Profile", { selected = "Profile"; onDestinationSelected("Profile") }, Modifier.weight(1f))
        }
    }
}

@Composable
internal fun RaisedNavItem(selected: Boolean = true, onClick: () -> Unit = {}, modifier: Modifier = Modifier) {
    Box(modifier.clickable(onClick = onClick), contentAlignment = Alignment.Center) {
        Box(
            Modifier
                .offset(y = (-16).dp)
                .size(58.dp)
                .shadow(6.dp, CircleShape)
                .background(Paper, CircleShape)
                .border(1.dp, SoftBorder, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Box(
                Modifier.size(42.dp).background(if (selected) SageScreen else SageTint, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.Search, contentDescription = "Discover", tint = if (selected) DeepGreen else MutedSage, modifier = Modifier.size(19.dp))
            }
        }
    }
}

@Composable
internal fun BottomNavItem(
    icon: ImageVector,
    label: String,
    selected: Boolean = false,
    onClick: () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    Column(modifier.clickable(onClick = onClick), horizontalAlignment = Alignment.CenterHorizontally) {
        Icon(icon, contentDescription = label, tint = if (selected) DeepGreen else MutedSage, modifier = Modifier.size(21.dp))
        Spacer(Modifier.height(3.dp))
        Box(
            Modifier
                .size(if (selected) 4.dp else 0.dp)
                .background(DeepGreen, CircleShape),
        )
    }
}

// ---------------------------------------------------------------------------
