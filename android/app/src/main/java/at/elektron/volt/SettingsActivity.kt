package at.elektron.volt

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.os.Debug
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener

/**
 * GX Control für Android – die Einstellungen im Stil von GX Control am PC (assets/gx).
 * Eigene WebView nur für diese Seite: Sie lädt nichts aus dem Netz und kann nicht wegnavigieren,
 * deshalb ist die Brücke „VoltGX“ für fremde Webseiten nie erreichbar.
 */
class SettingsActivity : Activity() {
    private lateinit var web: WebView
    private val ui = Handler(Looper.getMainLooper())
    private val bg = Color.parseColor("#0B0B10")

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = bg
        window.navigationBarColor = bg
        web = WebView(this)
        web.setBackgroundColor(bg)
        setContentView(web)
        web.settings.apply {
            javaScriptEnabled = true
            allowFileAccess = false          // file:///android_asset bleibt erreichbar
            allowContentAccess = false
            domStorageEnabled = false
            setSupportMultipleWindows(false)
        }
        web.webViewClient = object : WebViewClient() {
            // Diese Ansicht zeigt nur GX Control – jeder Link nach draußen wird blockiert
            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean = true
        }
        web.resumeTimers()   // falls der Browser vorher eingefroren wurde
        web.addJavascriptInterface(Bridge(), "VoltGX")
        web.loadUrl("file:///android_asset/gx/index.html")
        Shield.load(this)
    }

    override fun onPause() {
        super.onPause()
        Shield.saveCount(this)
    }

    override fun onDestroy() {
        web.removeJavascriptInterface("VoltGX")
        web.destroy()
        super.onDestroy()
    }

    private fun finishWith(action: String?) = ui.post {
        if (action != null) setResult(RESULT_OK, Intent().putExtra("action", action))
        finish()
    }

    private fun state(): JSONObject {
        val s = JSONObject()
        for (k in VoltSettings.BOOLS.keys) s.put(k, VoltSettings.bool(this, k))
        for (k in VoltSettings.STRINGS.keys) s.put(k, VoltSettings.str(this, k))
        val accents = JSONArray()
        VoltSettings.ACCENTS.forEach { accents.put(JSONArray().put(it.first).put(it.second)) }
        val mem = Debug.MemoryInfo().also { Debug.getMemoryInfo(it) }
        val p = VoltSettings.prefs(this)
        val sync = JSONObject()
            .put("connected", p.getString("syncUri", null) != null)
            .put("bookmarks", try { JSONArray(p.getString("bookmarks", "[]")).length() } catch (_: Exception) { 0 })
            .put("devices", try { JSONObject(p.getString("otherTabs", "{}")).length() } catch (_: Exception) { 0 })
        return JSONObject()
            .put("settings", s)
            .put("accents", accents)
            .put("stats", JSONObject().put("ramMb", mem.totalPss / 1024).put("blocked", Shield.blocked(this)))
            .put("lists", Shield.info())
            .put("loading", Shield.loading)
            .put("metered", Shield.metered(this))
            .put("sync", sync)
            .put("version", try { packageManager.getPackageInfo(packageName, 0).versionName ?: "" } catch (_: Exception) { "" })
    }

    inner class Bridge {
        @JavascriptInterface
        fun state(): String = this@SettingsActivity.state().toString()

        @JavascriptInterface
        fun set(key: String, json: String): String {
            val v = try { JSONTokener(json).nextValue() } catch (_: Exception) { null }
            val c = this@SettingsActivity
            if (VoltSettings.set(c, key, v) && v == true && (key == "adblock" || key == "phishingProtect" || key == "listsOnMobileData")) Shield.refresh(c)
            return state()
        }

        @JavascriptInterface
        fun action(name: String): String {
            val c = this@SettingsActivity
            return when (name) {
                "close" -> { finishWith(null); "" }
                "updateLists" -> {
                    Shield.refresh(c, force = true)
                    if (Shield.metered(c) && !VoltSettings.bool(c, "listsOnMobileData")) "Werbe- und Malware-Liste werden geladen – die große Phishing-Liste im WLAN"
                    else "Listen werden geladen …"
                }
                "clearHistory" -> {
                    VoltSettings.prefs(c).edit().putBoolean("pendingClearHistory", true).remove("last").apply()
                    "Verlauf gelöscht"
                }
                "clearCookies" -> {
                    ui.post {
                        CookieManager.getInstance().removeAllCookies(null)
                        CookieManager.getInstance().flush()
                        WebStorage.getInstance().deleteAllData()
                    }
                    "Cookies und Anmeldungen gelöscht"
                }
                "clearCache" -> { ui.post { web.clearCache(true) }; "Zwischenspeicher geleert" }
                "defaultBrowser" -> {
                    ui.post {
                        try { startActivity(Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS)) }
                        catch (_: Exception) { try { startActivity(Intent(Settings.ACTION_SETTINGS)) } catch (_: Exception) {} }
                    }
                    ""
                }
                "syncOff" -> {
                    VoltSettings.prefs(c).edit().remove("syncUri").remove("syncPw").remove("otherTabs").apply()
                    "Volt Sync getrennt"
                }
                "syncSetup", "syncNow" -> { finishWith(name); "" }
                else -> ""
            }
        }
    }
}
