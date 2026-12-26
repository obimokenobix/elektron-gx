package at.elektron.volt

import java.io.BufferedReader
import java.io.FilterInputStream
import java.io.IOException
import java.io.InputStream
import java.io.InputStreamReader
import java.nio.ByteBuffer

/**
 * Kompakte Sperrliste: 64-Bit-Hashes (FNV-1a) der Hostnamen, sortiert.
 * 400 000 Domains brauchen so nur rund 3 MB – auf dem Handy wichtig. Ohne Android-Abhängigkeiten (BlocklistTest).
 */
class Blocklist(private val table: LongArray) {
    val size: Int get() = table.size

    fun has(host: String): Boolean = table.isNotEmpty() && java.util.Arrays.binarySearch(table, hash(host)) >= 0

    fun toBytes(): ByteArray {
        val b = ByteBuffer.allocate(table.size * 8)
        b.asLongBuffer().put(table)
        return b.array()
    }

    companion object {
        private val HOST = Regex("^[a-z0-9_-]+(\\.[a-z0-9_-]+)+$")
        private val SPACE = Regex("\\s+")
        private val SKIP = setOf("localhost", "localhost.localdomain", "broadcasthost", "ip6-localhost", "ip6-loopback", "0.0.0.0", "127.0.0.1")

        fun hash(s: String): Long {
            var h = -0x340d631b7bdddcdbL          // 0xcbf29ce484222325
            for (ch in s) { h = h xor ch.code.toLong(); h *= 0x100000001b3L }
            return h
        }

        fun fromBytes(b: ByteArray): Blocklist {
            val lb = ByteBuffer.wrap(b, 0, b.size - b.size % 8).asLongBuffer()
            val a = LongArray(lb.remaining())
            lb.get(a)
            return Blocklist(a)
        }

        /**
         * „domains“: eine Domain pro Zeile · „hosts“: „0.0.0.0 domain“.
         * Kommentare (#, !) und ungültige Zeilen werden übersprungen.
         */
        fun parse(input: InputStream, format: String, maxBytes: Long = 80L * 1024 * 1024): Blocklist {
            var arr = LongArray(1 shl 14)
            var n = 0
            BufferedReader(InputStreamReader(Limited(input, maxBytes), Charsets.UTF_8)).use { r ->
                while (true) {
                    var line = r.readLine() ?: break
                    line = line.trim()
                    if (line.isEmpty() || line[0] == '#' || line[0] == '!') continue
                    val cut = line.indexOf('#')
                    if (cut > 0) line = line.substring(0, cut).trim()
                    val parts = line.split(SPACE)
                    val raw = if (format == "hosts") (if (parts.size >= 2) parts[1] else continue) else parts[0]
                    val host = raw.lowercase().trimEnd('.')
                    if (host in SKIP || !HOST.matches(host)) continue
                    if (n == arr.size) arr = arr.copyOf(n * 2)
                    arr[n++] = hash(host)
                }
            }
            val t = arr.copyOf(n)
            t.sort()
            return Blocklist(t)
        }

        /** Hauptdomain ohne tldts: „a.b.example.co.at“ → „example.co.at“ */
        private val SECOND_LEVEL = setOf("co", "com", "net", "org", "or", "ac", "gv", "gov", "edu", "ne", "go", "ltd", "plc")
        fun registrable(host: String): String {
            val p = host.split('.')
            if (p.size <= 2) return host
            val n = if (p[p.size - 2] in SECOND_LEVEL && p.last().length == 2) 3 else 2
            return p.takeLast(n).joinToString(".")
        }

        /** Host und übergeordnete Domains bis zur Hauptdomain: „x.y.example.com“, „y.example.com“, „example.com“ */
        fun candidates(host: String): List<String> {
            val base = registrable(host)
            val out = ArrayList<String>()
            var h = host
            while (true) {
                out.add(h)
                if (h == base || !h.contains('.')) break
                h = h.substring(h.indexOf('.') + 1)
            }
            return out
        }
    }

    /** Bricht ab, wenn eine Liste unerwartet riesig ist */
    private class Limited(input: InputStream, private val max: Long) : FilterInputStream(input) {
        private var count = 0L
        override fun read(): Int {
            val b = super.read()
            if (b >= 0 && ++count > max) throw IOException("Liste zu groß")
            return b
        }
        override fun read(b: ByteArray, off: Int, len: Int): Int {
            val n = super.read(b, off, len)
            if (n > 0) { count += n; if (count > max) throw IOException("Liste zu groß") }
            return n
        }
    }
}
