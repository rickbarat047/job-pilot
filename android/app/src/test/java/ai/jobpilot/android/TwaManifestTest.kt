package ai.jobpilot.android

import java.io.File
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Guards the release launcher contract: the Trusted Web Activity must remain
 * the production entry point while the native Compose Activity is debug-only.
 */
class TwaManifestTest {
    private val mainManifest = File("src/main/AndroidManifest.xml").readText()
    private val debugManifest = File("src/debug/AndroidManifest.xml").readText()

    @Test
    fun twaLauncherRemainsTheReleaseEntryPoint() {
        assertTrue(mainManifest.contains("android:name=\"LauncherActivity\""))
        assertTrue(mainManifest.contains("android.intent.action.MAIN"))
        assertTrue(mainManifest.contains("android.intent.category.LAUNCHER"))
        assertTrue(mainManifest.contains("autoVerify=\"true\""))
        assertFalse(mainManifest.contains("MainActivity"))
    }

    @Test
    fun nativeEntryPointIsDeclaredOnlyInTheDebugOverlay() {
        assertTrue(debugManifest.contains(".MainActivity"))
        assertTrue(debugManifest.contains("android.intent.category.LAUNCHER"))
    }
}
