package at.elektron.volt

import android.content.Context
import android.content.SharedPreferences

/**
 * Einstellungen von Volt für Android (GX Control). Wo es passt, dieselben Namen wie bei Volt für Windows.
 * Gespeichert in den SharedPreferences "volt" mit dem Vorsatz "s.".
 */
object VoltSettings {
    data class Engine(val id: String, val name: String, val search: String, val home: String)

    val ENGINES = listOf(
        Engine("hyper", "HyperSearch X", AssetServer.ORIGIN + "/hyper/search.html?q=", AssetServer.ORIGIN + "/hyper/search.html"),
        Engine("google", "Google", "https://www.google.com/search?q=", "https://www.google.com/"),
        Engine("duckduckgo", "DuckDuckGo", "https://duckduckgo.com/?q=", "https://duckduckgo.com/"),
        Engine("brave", "Brave Search", "https://search.brave.com/search?q=", "https://search.brave.com/"),
        Engine("startpage", "Startpage", "https://www.startpage.com/sp/search?query=", "https://www.startpage.com/")
    )

    /** Gleiche Farben wie am PC (ui/app.js) */
    val ACCENTS = listOf(
        "#ff2b4e" to "Neon-Rot", "#00e5ff" to "Cyber-Cyan", "#a855f7" to "Ultraviolett", "#39ff88" to "Toxic-Grün",
        "#ff8a1f" to "Lava-Orange", "#ff3fbf" to "Synthwave-Pink", "#f5d90a" to "Volt-Gelb"
    )

    /** Abkürzungen wie am PC (hyper.js): „!yt minecraft“ */
    val BANGS = mapOf(
        "yt" to "https://www.youtube.com/results?search_query=",
        "w" to "https://de.wikipedia.org/w/index.php?search=",
        "gh" to "https://github.com/search?q=",
        "map" to "https://www.openstreetmap.org/search?query=",
        "d" to "https://duckduckgo.com/?q=",
        "b" to "https://search.brave.com/search?q=",
        "sp" to "https://www.startpage.com/sp/search?query=",
        "g" to "https://www.google.com/search?q=",
        "r" to "https://www.reddit.com/search/?q=",
        "tw" to "https://www.twitch.tv/search?term=",
        "st" to "https://store.steampowered.com/search/?term="
    )

    /** Schalter → Standardwert */
    val BOOLS: Map<String, Boolean> = linkedMapOf(
        "adblock" to true, "phishingProtect" to true, "listsOnMobileData" to false,
        "blockThirdPartyCookies" to true, "popupBlock" to true, "clearOnExit" to false,
        "freezeInBackground" to true, "saveData" to false, "darkPages" to false, "desktopMode" to false
    )

    /** Auswahl → Standardwert */
    val STRINGS: Map<String, String> = linkedMapOf(
        "searchEngine" to "duckduckgo", "overviewMode" to "web", "accent" to "#ff2b4e",
        "textZoom" to "100", "homePage" to "engine", "homeUrl" to ""
    )

    private val CHOICES: Map<String, List<String>> = mapOf(
        "searchEngine" to ENGINES.map { it.id },
        "overviewMode" to listOf("web", "off"),
        "accent" to ACCENTS.map { it.first },
        "textZoom" to listOf("85", "100", "115", "130"),
        "homePage" to listOf("engine", "custom")
    )

    private val HTTPS_URL = Regex("^https://\\S+$", RegexOption.IGNORE_CASE)

    fun prefs(c: Context): SharedPreferences = c.getSharedPreferences("volt", Context.MODE_PRIVATE)
    fun bool(c: Context, k: String): Boolean = prefs(c).getBoolean("s.$k", BOOLS[k] ?: false)
    fun str(c: Context, k: String): String = prefs(c).getString("s.$k", null) ?: STRINGS[k] ?: ""

    fun engine(c: Context): Engine = ENGINES.firstOrNull { it.id == str(c, "searchEngine") } ?: ENGINES[2]

    fun home(c: Context): String {
        if (str(c, "homePage") == "custom") {
            val u = str(c, "homeUrl")
            if (HTTPS_URL.matches(u)) return u
        }
        return engine(c).home
    }

    /** Wert aus GX Control übernehmen – nur bekannte Namen und erlaubte Werte. */
    fun set(c: Context, k: String, v: Any?): Boolean {
        val e = prefs(c).edit()
        when {
            BOOLS.containsKey(k) && v is Boolean -> e.putBoolean("s.$k", v)
            k == "homeUrl" && v is String -> {
                val u = v.trim()
                if (u.length > 2000 || (u.isNotEmpty() && !HTTPS_URL.matches(u))) return false
                e.putString("s.homeUrl", u)
            }
            v is String && CHOICES[k]?.contains(v) == true -> e.putString("s.$k", v)
            else -> return false
        }
        e.apply()
        return true
    }

    /** Eingabe aus der Adressleiste → Adresse (Webseite, Abkürzung oder Suche) */
    fun resolve(c: Context, input: String): String? {
        val t = input.trim()
        if (t.isEmpty()) return null
        if (t.startsWith("https://", true)) return t
        if (t.startsWith("http://", true)) return "https://" + t.substring(7)
        Regex("(^|\\s)!([a-zA-Z]+)(?=\\s|$)").find(t)?.let { m ->
            BANGS[m.groupValues[2].lowercase()]?.let { base ->
                val rest = (t.substring(0, m.range.first) + " " + t.substring(m.range.last + 1)).trim()
                return if (rest.isEmpty()) Regex("^https://[^/]+/").find(base)?.value ?: base else base + android.net.Uri.encode(rest)
            }
        }
        if (!t.contains(' ') && t.contains('.') && !t.endsWith('.')) return "https://$t"
        return engine(c).search + android.net.Uri.encode(t)
    }
}
