package at.elektron.volt

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Prüft, dass Android dieselbe Sync-Datei wie Volt für Windows lesen und schreiben kann. */
class VoltSyncTest {
    private val pw = "Fixture-Passwort-1"
    private val fixture = File("../../test/fixtures/sync-sample.voltsync")

    @Test fun liestDateiVonWindows() {
        val p = VoltSync.decrypt(fixture.readText(), pw)
        assertEquals("https://vom-pc.example/", p.getJSONArray("bookmarks").getJSONObject(0).getString("url"))
        assertEquals("Vom PC – Ümlaut", p.getJSONArray("bookmarks").getJSONObject(0).getString("title"))
    }

    @Test(expected = VoltSync.WrongPassword::class) fun falschesPasswort() {
        VoltSync.decrypt(fixture.readText(), "falsch-falsch")
    }

    @Test fun schreibtFuerWindowsUndBehaeltPasswoerter() {
        val remote = VoltSync.decrypt(fixture.readText(), pw)
        val merged = VoltSync.merge(remote, listOf(VoltSync.Bookmark("https://vom-handy.example/", "Handy", 1L)), emptyList(),
            "Pixel (ab12)", "Pixel", listOf("https://wien.gv.at/" to "Wien"))
        assertEquals(2, merged.getJSONArray("bookmarks").length())
        assertEquals("Geheim-1", merged.getJSONArray("passwords").getJSONObject(0).getString("password"))
        assertTrue(merged.getJSONObject("tabs").has("Pixel (ab12)"))
        File("build/vom-android.voltsync").writeText(VoltSync.encrypt(merged, pw))
    }
}
