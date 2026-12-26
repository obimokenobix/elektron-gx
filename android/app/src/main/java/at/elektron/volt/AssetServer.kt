package at.elektron.volt

import android.content.Context
import android.net.Uri
import android.text.Html
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.FileNotFoundException
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.UUID

/**
 * Eigene Seiten von Volt im Browser-Fenster unter https://appassets.androidplatform.net/ (keine echte Webseite –
 * die Anfragen beantwortet die App selbst):
 *   /hyper/…        HyperSearch X (assets/hyper, vom PC übernommen – scripts/android-hyper.js)
 *   /api/info       Einstellungen für HyperSearch X
 *   /api/json?u=    Wikipedia und Wikidata (nur diese Adressen)
 *   /api/ddg?q=     DuckDuckGo-Ergebnisseite (HyperSearch X liest daraus die Web-Treffer)
 *   /api/allow      „Trotzdem öffnen“ auf der Warnseite
 * Jede /api-Anfrage braucht den Schlüssel, der nur in den eigenen Seiten steht. Fremde Webseiten können ihn
 * nicht lesen (andere Herkunft) und damit nichts auslösen.
 */
object AssetServer {
    const val HOST = "appassets.androidplatform.net"
    const val ORIGIN = "https://$HOST"
    val token: String = UUID.randomUUID().toString().replace("-", "")

    private val NAME = Regex("^[a-z0-9_-]+\\.(html|js|css)$")
    private val JSON_OK = listOf(
        Regex("^https://[a-z-]{2,20}\\.wikipedia\\.org/(w/api\\.php\\?|api/rest_v1/page/summary/)"),
        Regex("^https://www\\.wikidata\\.org/w/api\\.php\\?")
    )
    private val REGION = Regex("^[a-z]{2}-[a-z]{2}$")

    fun isOurs(u: Uri?): Boolean = u != null && u.scheme == "https" && u.host == HOST

    fun handle(c: Context, req: WebResourceRequest): WebResourceResponse? {
        val u = req.url
        if (!isOurs(u)) return null
        val path = u.path ?: "/"
        return try {
            when {
                path.startsWith("/api/") -> api(c, req, u, path)
                path.startsWith("/hyper/") -> asset(c, path.removePrefix("/hyper/"))
                else -> status(404, "Not Found")
            }
        } catch (_: Exception) { status(502, "Bad Gateway") }
    }

    private fun asset(c: Context, name: String): WebResourceResponse {
        if (!NAME.matches(name)) return status(404, "Not Found")
        var bytes = try { c.assets.open("hyper/$name").use { it.readBytes() } } catch (_: FileNotFoundException) { return status(404, "Not Found") }
        val mime = when {
            name.endsWith(".html") -> "text/html"
            name.endsWith(".css") -> "text/css"
            else -> "application/javascript"
        }
        if (name.endsWith(".html")) bytes = String(bytes, Charsets.UTF_8).replace("%%VOLT_TOKEN%%", token).toByteArray(Charsets.UTF_8)
        return ok(mime, bytes)
    }

    private fun api(c: Context, req: WebResourceRequest, u: Uri, path: String): WebResourceResponse {
        if (u.getQueryParameter("t") != token) return status(403, "Forbidden")
        when (path) {
            "/api/info" -> {
                val o = JSONObject().put("overview", VoltSettings.str(c, "overviewMode")).put("accent", VoltSettings.str(c, "accent"))
                return ok("application/json", o.toString().toByteArray())
            }
            "/api/json" -> {
                val target = u.getQueryParameter("u") ?: return status(400, "Bad Request")
                if (JSON_OK.none { it.containsMatchIn(target) }) return status(403, "Forbidden")
                val (code, body) = http(target, null, mapOf("Api-User-Agent" to "Volt-Browser HyperSearchX (Android)"))
                if (code !in 200..299) return status(502, "Bad Gateway")
                return ok("application/json", body)
            }
            "/api/ddg" -> {
                val q = (u.getQueryParameter("q") ?: "").take(300)
                val kl = (u.getQueryParameter("kl") ?: "").takeIf { REGION.matches(it) } ?: "wt-wt"
                val ua = try { WebSettings.getDefaultUserAgent(c) } catch (_: Exception) { "Mozilla/5.0" }
                val enc = { s: String -> URLEncoder.encode(s, "UTF-8") }
                val (_, body) = if (u.getQueryParameter("lite") == "1")
                    http("https://lite.duckduckgo.com/lite/?q=${enc(q)}&kl=$kl", null, mapOf("User-Agent" to ua))
                else
                    http("https://html.duckduckgo.com/html/", "q=${enc(q)}&kl=$kl", mapOf("User-Agent" to ua))
                return ok("text/plain", body)
            }
            "/api/allow" -> {
                val target = u.getQueryParameter("u") ?: ""
                val host = Uri.parse(target).host
                if (!req.isForMainFrame || !target.startsWith("https://") || host.isNullOrEmpty()) return status(400, "Bad Request")
                Shield.allow(host)
                val safe = Html.escapeHtml(target)
                return ok("text/html", "<!doctype html><meta charset=utf-8><meta http-equiv=refresh content=\"0;url=$safe\"><title>…</title>".toByteArray())
            }
        }
        return status(404, "Not Found")
    }

    /** Warnseite statt einer gefährlichen Seite */
    fun blockPage(kind: String, url: String, host: String, home: String, accent: String): WebResourceResponse {
        val esc = { s: String -> Html.escapeHtml(s) }
        val title = if (kind == "malware") "Gefährliche Seite blockiert" else "Betrugsseite blockiert"
        val text = if (kind == "malware")
            "Auf <b>${esc(host)}</b> wurde Schadsoftware gefunden. Diese Seite könnte versuchen, dein Handy zu infizieren oder Daten zu stehlen."
        else
            "<b>${esc(host)}</b> steht auf einer Liste von Betrugsseiten (Phishing). Solche Seiten tun so, als wären sie deine Bank, ein Shop oder ein Spiel, um an Passwörter und Geld zu kommen."
        val allow = "$ORIGIN/api/allow?t=$token&u=" + URLEncoder.encode(url, "UTF-8")
        val html = """<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>$title</title>
<style>body{margin:0;background:#0b0b10;color:#ececf2;font:16px/1.5 system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;box-sizing:border-box}
main{max-width:460px}.i{width:64px;height:64px;border-radius:50%;background:#3a1218;color:#ff5a6a;display:grid;place-items:center;font-size:36px;font-weight:800;margin-bottom:18px}
h1{font-size:24px;margin:0 0 10px}p{color:#b4b4c2;margin:0 0 22px}b{color:#ececf2}.b{display:block;text-align:center;padding:13px;border-radius:12px;background:$accent;color:${onAccent(accent)};text-decoration:none;font-weight:700;margin-bottom:12px}
.s{display:block;text-align:center;color:#7d7d8f;font-size:13px;text-decoration:underline}</style></head>
<body><main><div class="i">!</div><h1>$title</h1><p>$text</p><a class="b" href="${esc(home)}">Zurück in Sicherheit</a>
<a class="s" href="${esc(allow)}">Ich kenne das Risiko – trotzdem öffnen</a></main></body></html>"""
        return ok("text/html", html.toByteArray(Charsets.UTF_8))
    }

    /** Schrift auf der Akzentfarbe: dunkel auf hellen Farben */
    fun onAccent(hex: String): String = try {
        val n = hex.removePrefix("#").toInt(16)
        val lum = (0.299 * (n shr 16) + 0.587 * ((n shr 8) and 255) + 0.114 * (n and 255)) / 255
        if (lum > 0.6) "#0c1020" else "#ffffff"
    } catch (_: Exception) { "#ffffff" }

    /** Leere Antwort für blockierte Werbung */
    fun empty(): WebResourceResponse = WebResourceResponse("text/plain", "utf-8", ByteArrayInputStream(ByteArray(0)))

    private fun ok(mime: String, bytes: ByteArray) = WebResourceResponse(mime, "utf-8", 200, "OK",
        mapOf("Cache-Control" to "no-store", "X-Content-Type-Options" to "nosniff"), ByteArrayInputStream(bytes))

    private fun status(code: Int, reason: String) = WebResourceResponse("text/plain", "utf-8", code, reason,
        mapOf("Cache-Control" to "no-store"), ByteArrayInputStream(ByteArray(0)))

    private fun http(url: String, post: String?, headers: Map<String, String>, max: Int = 3_000_000): Pair<Int, ByteArray> {
        val con = URL(url).openConnection() as HttpURLConnection
        con.connectTimeout = 8000
        con.readTimeout = 10000
        con.instanceFollowRedirects = true
        for ((k, v) in headers) con.setRequestProperty(k, v)
        if (post != null) {
            con.requestMethod = "POST"
            con.doOutput = true
            con.setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
            con.outputStream.use { it.write(post.toByteArray()) }
        }
        val code = con.responseCode
        val stream: InputStream = (if (code in 200..299) con.inputStream else con.errorStream) ?: ByteArrayInputStream(ByteArray(0))
        val out = ByteArrayOutputStream()
        stream.use { s ->
            val buf = ByteArray(16384)
            while (true) {
                val n = s.read(buf)
                if (n < 0) break
                out.write(buf, 0, n)
                if (out.size() > max) throw IOException("Antwort zu groß")
            }
        }
        return code to out.toByteArray()
    }
}
