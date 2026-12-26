package at.elektron.volt

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BlocklistTest {
    @Test
    fun hostsListe() {
        val text = """
            # Kommentar
            0.0.0.0 ads.example.com
            127.0.0.1 tracker.example.net # dahinter Kommentar
            0.0.0.0 localhost
            0.0.0.0 nicht gültig
            ! auch Kommentar
        """.trimIndent()
        val l = Blocklist.parse(text.byteInputStream(), "hosts")
        assertEquals(2, l.size)
        assertTrue(l.has("ads.example.com"))
        assertTrue(l.has("tracker.example.net"))
        assertFalse(l.has("localhost"))
        assertFalse(l.has("example.com"))
    }

    @Test
    fun domainListe() {
        val l = Blocklist.parse("betrug-bank.at\nFALSCH-SHOP.de.\n\n".byteInputStream(), "domains")
        assertTrue(l.has("betrug-bank.at"))
        assertTrue(l.has("falsch-shop.de"))
    }

    @Test
    fun speichernUndLaden() {
        val l = Blocklist.parse("a.com\nb.com\nc.com".byteInputStream(), "domains")
        val again = Blocklist.fromBytes(l.toBytes())
        assertEquals(3, again.size)
        assertTrue(again.has("b.com"))
        assertFalse(again.has("d.com"))
    }

    @Test
    fun hauptdomain() {
        assertEquals("example.com", Blocklist.registrable("a.b.example.com"))
        assertEquals("example.co.at", Blocklist.registrable("www.example.co.at"))
        assertEquals(listOf("x.y.example.com", "y.example.com", "example.com"), Blocklist.candidates("x.y.example.com"))
        assertEquals(listOf("example.com"), Blocklist.candidates("example.com"))
    }

    @Test
    fun vieleEintraege() {
        val sb = StringBuilder()
        for (i in 0 until 50000) sb.append("seite").append(i).append(".net\n")
        val l = Blocklist.parse(sb.toString().byteInputStream(), "domains")
        assertEquals(50000, l.size)
        assertTrue(l.has("seite49999.net"))
        assertFalse(l.has("seite50000.net"))
    }
}
