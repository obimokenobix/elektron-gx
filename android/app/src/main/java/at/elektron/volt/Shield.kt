package at.elektron.volt

import android.content.Context
import android.net.ConnectivityManager
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong
import kotlin.concurrent.thread

/**
 * Schutz in Volt für Android: Werbeblocker, Phishing- und Malware-Schutz.
 * Dieselben öffentlichen Listen wie am PC (protect.js), dazu eine Werbeliste. Geprüft wird nur auf dem Handy –
 * es wird nie eine besuchte Adresse irgendwohin geschickt.
 */
object Shield {
    class Source(val kind: String, val url: String, val format: String, val big: Boolean, val fallback: String? = null)

    val SOURCES = listOf(
        Source("ads", "https://pgl.yoyo.org/adservers/serverlist.php?hostformat=hosts&showintro=0&mimetype=plaintext", "hosts", false),
        Source("malware", "https://malware-filter.gitlab.io/malware-filter/urlhaus-filter-hosts.txt", "hosts", false),
        Source("phishing", "https://phish.co.za/latest/phishing-domains-ACTIVE.txt", "domains", true,
            "https://raw.githubusercontent.com/Phishing-Database/phishing/master/additions/permanent/domains.list")
    )

    /** Große, seriöse Anbieter, auf denen Betrüger einzelne Seiten hosten – nie als Ganzes sperren (wie am PC). */
    private val NEVER_BLOCK = setOf(
        "google.com", "google.at", "google.de", "youtube.com", "gstatic.com", "googleusercontent.com",
        "microsoft.com", "live.com", "office.com", "microsoftonline.com", "sharepoint.com", "onedrive.com", "bing.com",
        "apple.com", "icloud.com", "amazon.com", "amazon.de", "github.com", "githubusercontent.com",
        "discord.com", "discord.gg", "twitch.tv", "steampowered.com", "steamcommunity.com", "roblox.com",
        "facebook.com", "instagram.com", "whatsapp.com", "reddit.com", "wikipedia.org", "claude.ai", "anthropic.com",
        "openai.com", "chatgpt.com", "dropbox.com", "paypal.com", "obimokenobix.github.io"
    )

    private const val REFRESH_MS = 24L * 3600 * 1000

    @Volatile private var lists: Map<String, Blocklist> = emptyMap()
    private val updated = ConcurrentHashMap<String, Long>()
    private val allowed = ConcurrentHashMap.newKeySet<String>()   // „Trotzdem öffnen“ – bis Volt neu startet
    private val blockedSinceStart = AtomicLong()
    @Volatile var loading = false
        private set
    private var loaded = false

    private fun file(c: Context, kind: String) = File(c.filesDir, "schutz-$kind.bin")

    @Synchronized
    fun load(c: Context) {
        if (loaded) return
        loaded = true
        val m = HashMap<String, Blocklist>()
        for (s in SOURCES) {
            val f = file(c, s.kind)
            if (!f.exists()) continue
            try {
                m[s.kind] = Blocklist.fromBytes(f.readBytes())
                updated[s.kind] = f.lastModified()
            } catch (_: Exception) {}
        }
        lists = m
    }

    fun metered(c: Context): Boolean = try {
        (c.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).isActiveNetworkMetered
    } catch (_: Exception) { true }

    /** Listen nachladen (höchstens einmal am Tag; die große Phishing-Liste nur im WLAN, außer erlaubt) */
    fun refresh(c: Context, force: Boolean = false) {
        val app = c.applicationContext
        synchronized(this) { if (loading) return; loading = true }
        thread(name = "Schutzlisten") {
            try {
                load(app)
                val onMobile = metered(app)
                for (s in SOURCES) {
                    val f = file(app, s.kind)
                    if (!force && f.exists() && System.currentTimeMillis() - f.lastModified() < REFRESH_MS) continue
                    if (s.big && onMobile && !VoltSettings.bool(app, "listsOnMobileData")) continue
                    val list = download(s.url, s.format) ?: s.fallback?.let { download(it, s.format) } ?: continue
                    if (list.size == 0) continue
                    val tmp = File(f.path + ".tmp")
                    tmp.writeBytes(list.toBytes())
                    if (!tmp.renameTo(f)) { f.delete(); tmp.renameTo(f) }
                    updated[s.kind] = System.currentTimeMillis()
                    lists = lists + (s.kind to list)
                }
            } finally { loading = false }
        }
    }

    private fun download(url: String, format: String): Blocklist? = try {
        val con = URL(url).openConnection() as HttpURLConnection
        con.connectTimeout = 15000
        con.readTimeout = 60000
        con.setRequestProperty("User-Agent", "Volt-Android")
        if (con.responseCode != 200) null else con.inputStream.use { Blocklist.parse(it, format) }
    } catch (_: Exception) { null }

    /** "malware", "phishing" oder null – für die ganze Seite */
    fun verdict(host: String): String? {
        val h = host.lowercase().trimEnd('.')
        if (!h.contains('.') || h in allowed) return null
        val base = Blocklist.registrable(h)
        if (base in NEVER_BLOCK || h in NEVER_BLOCK) return null
        val m = lists["malware"]
        val p = lists["phishing"]
        for (c in Blocklist.candidates(h)) {
            if (c in NEVER_BLOCK) continue
            if (m != null && m.has(c)) return "malware"
            if (p != null && p.has(c)) return "phishing"
        }
        return null
    }

    /** Werbung oder Tracker? (für Bilder, Skripte usw. auf der Seite) */
    fun isAd(host: String): Boolean {
        val a = lists["ads"] ?: return false
        val h = host.lowercase().trimEnd('.')
        for (c in Blocklist.candidates(h)) if (c !in NEVER_BLOCK && a.has(c)) return true
        return false
    }

    fun allow(host: String) { allowed.add(host.lowercase()) }

    fun countBlocked() { blockedSinceStart.incrementAndGet() }

    /** Zähler dauerhaft speichern (beim Pausieren der App) */
    fun saveCount(c: Context) {
        val n = blockedSinceStart.getAndSet(0)
        if (n > 0) VoltSettings.prefs(c).edit().putLong("blockedTotal", VoltSettings.prefs(c).getLong("blockedTotal", 0) + n).apply()
    }

    fun blocked(c: Context): Long = VoltSettings.prefs(c).getLong("blockedTotal", 0) + blockedSinceStart.get()

    fun info(): JSONObject {
        val o = JSONObject()
        for (s in SOURCES) o.put(s.kind, JSONObject().put("count", lists[s.kind]?.size ?: 0).put("updated", updated[s.kind] ?: 0L))
        return o
    }
}
