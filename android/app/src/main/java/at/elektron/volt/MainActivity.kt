package at.elektron.volt

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.text.InputType
import android.util.Base64
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.webkit.CookieManager
import android.webkit.URLUtil
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebStorage
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.PopupMenu
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlin.concurrent.thread

class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var address: EditText
    private lateinit var progress: ProgressBar
    private val prefs by lazy { getSharedPreferences("volt", Context.MODE_PRIVATE) }
    private val ui = Handler(Looper.getMainLooper())
    private val pickSync = 41
    private var pendingSyncPassword: String? = null

    private var accent = Color.parseColor("#FF2B4E")
    private val gxCode = 42
    private var mobileUa: String? = null
    // Für Anfragen im Hintergrund-Thread (shouldInterceptRequest)
    @Volatile private var protectOn = true
    @Volatile private var adblockOn = true
    private var openingGx = false
    private val bg = Color.parseColor("#0B0B10")
    private val card = Color.parseColor("#17171F")
    private val fg = Color.parseColor("#EDEDF2")

    // ------------------------------------------------------------ Oberfläche
    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = bg
        window.navigationBarColor = bg

        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(bg) }
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(8), dp(8), dp(4), dp(8))
        }
        address = EditText(this).apply {
            setSingleLine(true)
            hint = "Suchen oder Adresse eingeben"
            setHintTextColor(Color.parseColor("#7A7A88"))
            setTextColor(fg)
            textSize = 15f
            imeOptions = EditorInfo.IME_ACTION_GO
            inputType = InputType.TYPE_TEXT_VARIATION_URI
            setSelectAllOnFocus(true)
            background = GradientDrawable().apply { setColor(card); cornerRadius = dp(22).toFloat() }
            setPadding(dp(16), dp(10), dp(16), dp(10))
            setOnEditorActionListener { _, id, ev ->
                if (id == EditorInfo.IME_ACTION_GO || (ev != null && ev.keyCode == KeyEvent.KEYCODE_ENTER)) { go(text.toString()); true } else false
            }
        }
        bar.addView(address, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        bar.addView(iconButton(android.R.drawable.ic_popup_sync, "Neu laden") { web.reload() })
        bar.addView(iconButton(R.drawable.ic_gear, "GX Control (Einstellungen)") { openGx() })
        bar.addView(iconButton(android.R.drawable.ic_menu_more, "Menü") { showMenu(it) })
        progress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100; progressTintList = ColorStateList.valueOf(accent); visibility = View.GONE
        }
        web = WebView(this)
        root.addView(bar)
        root.addView(progress, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(3)))
        root.addView(web, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
        setContentView(root)

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            builtInZoomControls = true
            displayZoomControls = false
            setSupportMultipleWindows(false)
        }
        mobileUa = web.settings.userAgentString
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean {
                val u = req.url
                // Nur HTTPS: http-Links automatisch verschlüsselt öffnen
                if (u.scheme == "http") { view.loadUrl("https://" + u.toString().substring(7)); return true }
                if (u.scheme == "https") return false
                try { startActivity(Intent(Intent.ACTION_VIEW, u)) } catch (_: Exception) {}
                return true
            }
            override fun shouldInterceptRequest(view: WebView, req: WebResourceRequest): WebResourceResponse? {
                AssetServer.handle(this@MainActivity, req)?.let { return it }
                val u = req.url
                if (u.scheme != "https" && u.scheme != "http") return null
                val host = u.host ?: return null
                if (req.isForMainFrame) {
                    if (!protectOn) return null
                    val kind = Shield.verdict(host) ?: return null
                    return AssetServer.blockPage(kind, u.toString(), host, VoltSettings.home(this@MainActivity), VoltSettings.str(this@MainActivity, "accent"))
                }
                if (adblockOn && Shield.isAd(host)) { Shield.countBlocked(); return AssetServer.empty() }
                return null
            }
            override fun onPageFinished(view: WebView, url: String) { if (!address.hasFocus()) address.setText(displayUrl(url)) }
            // Stürzt die Seite ab (z. B. zu wenig Speicher), nicht die ganze App beenden, sondern neu aufbauen
            override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                ui.post { toast("Die Seite ist abgestürzt und wird neu geladen"); recreate() }
                return true
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView, p: Int) {
                progress.progress = p
                progress.visibility = if (p < 100) View.VISIBLE else View.GONE
            }
        }
        web.setDownloadListener { url, ua, cd, mime, _ ->
            try {
                val name = URLUtil.guessFileName(url, cd, mime)
                val req = DownloadManager.Request(Uri.parse(url))
                    .addRequestHeader("User-Agent", ua)
                    .setMimeType(mime)
                    .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
                (getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager).enqueue(req)
                toast("Download gestartet: $name")
            } catch (e: Exception) { toast("Download nicht möglich") }
        }

        applySettings()
        Shield.load(this)
        Shield.refresh(this)
        val start = intent?.data?.toString()?.let { https(it) } ?: savedInstanceState?.getString("url") ?: prefs.getString("last", null) ?: VoltSettings.home(this)
        web.loadUrl(start)
        if (prefs.getString("syncUri", null) != null) syncNow(quiet = true)
        // Nur in Test-Versionen (debug): GX Control direkt öffnen, für Bildschirmfotos im Emulator
        if ((applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0 && intent?.getStringExtra("open") == "gx") openGx()
    }

    // ------------------------------------------------------------ GX Control
    private fun openGx() {
        openingGx = true   // nicht einfrieren: pauseTimers() gilt für alle WebViews, auch GX Control
        @Suppress("DEPRECATION")
        startActivityForResult(Intent(this, SettingsActivity::class.java), gxCode)
    }

    private fun https(u: String) = if (u.startsWith("http://")) "https://" + u.substring(7) else u

    /** Adressleiste: bei HyperSearch X nur den Suchbegriff zeigen */
    private fun displayUrl(url: String): String {
        if (url.startsWith(AssetServer.ORIGIN + "/hyper/")) return Uri.parse(url).getQueryParameter("q") ?: ""
        return url
    }

    /** Einstellungen aus GX Control auf den Browser anwenden */
    private fun applySettings() {
        val s = web.settings
        val c = this
        accent = try { Color.parseColor(VoltSettings.str(c, "accent")) } catch (_: Exception) { accent }
        progress.progressTintList = ColorStateList.valueOf(accent)
        protectOn = VoltSettings.bool(c, "phishingProtect")
        adblockOn = VoltSettings.bool(c, "adblock")
        s.javaScriptCanOpenWindowsAutomatically = !VoltSettings.bool(c, "popupBlock")
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, !VoltSettings.bool(c, "blockThirdPartyCookies"))
        val save = VoltSettings.bool(c, "saveData")
        s.loadsImagesAutomatically = !save
        s.blockNetworkImage = save
        s.textZoom = VoltSettings.str(c, "textZoom").toIntOrNull() ?: 100
        if (Build.VERSION.SDK_INT >= 33) s.isAlgorithmicDarkeningAllowed = VoltSettings.bool(c, "darkPages")
        else if (Build.VERSION.SDK_INT >= 29) {
            @Suppress("DEPRECATION")
            s.forceDark = if (VoltSettings.bool(c, "darkPages")) WebSettings.FORCE_DARK_ON else WebSettings.FORCE_DARK_OFF
        }
        val desktop = VoltSettings.bool(c, "desktopMode")
        val base = mobileUa ?: s.userAgentString
        val ua = if (desktop) base.replace(Regex("\\(Linux; Android[^)]*\\)"), "(X11; Linux x86_64)").replace(" Mobile", "") else base
        if (s.userAgentString != ua) {
            s.userAgentString = ua
            s.useWideViewPort = true
            s.loadWithOverviewMode = desktop
            if (web.url != null) web.reload()
        }
    }

    override fun onResume() {
        super.onResume()
        openingGx = false
        web.resumeTimers()
        web.onResume()
        applySettings()
        if (prefs.getBoolean("pendingClearHistory", false)) {
            web.clearHistory()
            prefs.edit().remove("pendingClearHistory").apply()
        }
    }

    override fun onDestroy() {
        if (isFinishing && VoltSettings.bool(this, "clearOnExit")) {
            CookieManager.getInstance().removeAllCookies(null)
            CookieManager.getInstance().flush()
            WebStorage.getInstance().deleteAllData()
            web.clearCache(true)
            web.clearHistory()
            prefs.edit().remove("last").apply()
        }
        web.destroy()
        super.onDestroy()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        intent.data?.let { web.loadUrl(https(it.toString())) }
    }

    override fun onSaveInstanceState(out: Bundle) { super.onSaveInstanceState(out); out.putString("url", web.url) }
    override fun onPause() {
        super.onPause()
        Shield.saveCount(this)
        // Im Hintergrund einfrieren (spart Akku)
        if (!openingGx && VoltSettings.bool(this, "freezeInBackground")) { web.onPause(); web.pauseTimers() }
        web.url?.let { prefs.edit().putString("last", it).apply() }
        if (prefs.getString("syncUri", null) != null) syncNow(quiet = true)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() { if (web.canGoBack()) web.goBack() else super.onBackPressed() }

    private fun go(input: String) {
        val url = VoltSettings.resolve(this, input) ?: return
        web.loadUrl(url)
        address.clearFocus()
        (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(address.windowToken, 0)
    }

    private fun showMenu(anchor: View) {
        val m = PopupMenu(this, anchor)
        m.menu.add(0, 10, 0, "GX Control")
        m.menu.add(0, 1, 0, "Zurück")
        m.menu.add(0, 2, 0, "Vor")
        m.menu.add(0, 3, 0, "Seite als Lesezeichen speichern")
        m.menu.add(0, 4, 0, "Lesezeichen")
        m.menu.add(0, 5, 0, "Tabs von anderen Geräten")
        m.menu.add(0, 6, 0, if (prefs.getString("syncUri", null) == null) "Volt Sync einrichten" else "Volt Sync: jetzt abgleichen")
        if (prefs.getString("syncUri", null) != null) m.menu.add(0, 7, 0, "Volt Sync trennen")
        m.menu.add(0, 8, 0, "Startseite")
        m.menu.add(0, 9, 0, "Über Volt")
        m.setOnMenuItemClickListener {
            when (it.itemId) {
                1 -> if (web.canGoBack()) web.goBack()
                2 -> if (web.canGoForward()) web.goForward()
                3 -> addBookmark()
                4 -> showBookmarks()
                5 -> showOtherTabs()
                6 -> if (prefs.getString("syncUri", null) == null) setupSync() else syncNow(quiet = false)
                7 -> { prefs.edit().remove("syncUri").remove("syncPw").apply(); toast("Volt Sync getrennt") }
                8 -> web.loadUrl(VoltSettings.home(this))
                10 -> openGx()
                9 -> AlertDialog.Builder(this).setTitle("Volt für Android ${versionName()}")
                    .setMessage("Der Browser von Elektron.\n\nVolt Sync gleicht Lesezeichen und Tabs mit Volt für Windows ab – über eine verschlüsselte Datei in deinem Google-Drive- oder OneDrive-Ordner.\n\nCopyright © 2026 Elektron. Alle Rechte vorbehalten.")
                    .setPositiveButton("OK", null).show()
            }
            true
        }
        m.show()
    }

    // ------------------------------------------------------------ Lesezeichen
    private fun bookmarks(): MutableList<VoltSync.Bookmark> {
        val a = JSONArray(prefs.getString("bookmarks", "[]"))
        return MutableList(a.length()) { i -> a.getJSONObject(i).let { VoltSync.Bookmark(it.optString("url"), it.optString("title"), it.optLong("added")) } }
    }
    private fun saveBookmarks(list: List<VoltSync.Bookmark>) {
        val a = JSONArray()
        list.forEach { a.put(JSONObject().put("url", it.url).put("title", it.title).put("added", it.added)) }
        prefs.edit().putString("bookmarks", a.toString()).apply()
    }
    private fun removedBookmarks(): MutableList<Pair<String, Long>> {
        val a = JSONArray(prefs.getString("removed", "[]"))
        return MutableList(a.length()) { i -> a.getJSONObject(i).let { it.optString("url") to it.optLong("at") } }
    }
    private fun addBookmark() {
        val url = web.url ?: return
        val list = bookmarks()
        if (list.any { it.url == url }) { toast("Schon gespeichert"); return }
        list.add(VoltSync.Bookmark(url, web.title ?: url, System.currentTimeMillis()))
        saveBookmarks(list)
        toast("Lesezeichen gespeichert")
    }
    private fun showBookmarks() {
        val list = bookmarks()
        if (list.isEmpty()) { toast("Noch keine Lesezeichen"); return }
        AlertDialog.Builder(this).setTitle("Lesezeichen")
            .setItems(list.map { it.title.ifEmpty { it.url } }.toTypedArray()) { _, i -> web.loadUrl(list[i].url) }
            .setNeutralButton("Bearbeiten") { _, _ -> deleteBookmarkDialog() }
            .setNegativeButton("Schließen", null).show()
    }
    private fun deleteBookmarkDialog() {
        val list = bookmarks()
        AlertDialog.Builder(this).setTitle("Lesezeichen löschen")
            .setItems(list.map { "✕  " + it.title.ifEmpty { it.url } }.toTypedArray()) { _, i ->
                val b = list.removeAt(i)
                saveBookmarks(list)
                val rem = removedBookmarks().filter { it.first != b.url }.toMutableList().apply { add(b.url to System.currentTimeMillis()) }
                val a = JSONArray(); rem.forEach { a.put(JSONObject().put("url", it.first).put("at", it.second)) }
                prefs.edit().putString("removed", a.toString()).apply()
                toast("Gelöscht")
            }.setNegativeButton("Fertig", null).show()
    }
    private fun showOtherTabs() {
        val tabs = JSONObject(prefs.getString("otherTabs", "{}"))
        val labels = ArrayList<String>(); val urls = ArrayList<String?>()
        val keys = tabs.keys()
        while (keys.hasNext()) {
            val d = tabs.getJSONObject(keys.next())
            labels.add("— " + d.optString("name", "Gerät") + " —"); urls.add(null)
            val l = d.optJSONArray("list") ?: JSONArray()
            for (i in 0 until minOf(l.length(), 30)) { val t = l.getJSONObject(i); labels.add(t.optString("title").ifEmpty { t.optString("url") }); urls.add(t.optString("url")) }
        }
        if (labels.isEmpty()) { toast(if (prefs.getString("syncUri", null) == null) "Richte zuerst Volt Sync ein" else "Keine anderen Geräte gefunden"); return }
        AlertDialog.Builder(this).setTitle("Tabs von anderen Geräten")
            .setItems(labels.toTypedArray()) { _, i -> urls[i]?.let { web.loadUrl(it) } }
            .setNegativeButton("Schließen", null).show()
    }

    // ------------------------------------------------------------ Volt Sync
    private fun setupSync() {
        val pw = EditText(this).apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            hint = "Sync-Passwort"
        }
        val box = LinearLayout(this).apply { setPadding(dp(20), dp(8), dp(20), 0); addView(pw) }
        AlertDialog.Builder(this).setTitle("Volt Sync einrichten")
            .setMessage("1. Richte Volt Sync zuerst auf deinem PC ein (GX Control → Schutz → Volt Sync) und wähle dort deinen Google-Drive- oder OneDrive-Ordner.\n2. Gib hier dasselbe Passwort ein.\n3. Wähle dann die Datei „Volt-Sync.voltsync“ aus diesem Ordner.")
            .setView(box)
            .setPositiveButton("Datei wählen") { _, _ ->
                if (pw.text.length < 8) { toast("Mindestens 8 Zeichen"); return@setPositiveButton }
                pendingSyncPassword = pw.text.toString()
                startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
                }, pickSync)
            }
            .setNegativeButton("Abbrechen", null).show()
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == gxCode) {
            applySettings()
            when (data?.getStringExtra("action")) {
                "syncSetup" -> setupSync()
                "syncNow" -> syncNow(quiet = false)
            }
            return
        }
        if (requestCode != pickSync || resultCode != RESULT_OK) return
        val uri = data?.data ?: return
        val pw = pendingSyncPassword ?: return
        pendingSyncPassword = null
        try { contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION) } catch (_: Exception) {}
        thread {
            try {
                val text = contentResolver.openInputStream(uri)!!.use { it.readBytes().toString(Charsets.UTF_8) }
                VoltSync.decrypt(text, pw)
                prefs.edit().putString("syncUri", uri.toString()).putString("syncPw", seal(pw)).apply()
                ui.post { toast("Volt Sync verbunden") }
                syncNow(quiet = false)
            } catch (e: VoltSync.WrongPassword) { ui.post { toast("Falsches Sync-Passwort") } }
            catch (e: Exception) { ui.post { toast("Das ist keine Volt-Sync-Datei") } }
        }
    }

    private val syncLock = Any()
    private fun syncNow(quiet: Boolean) {
        val uriS = prefs.getString("syncUri", null) ?: return
        val pw = prefs.getString("syncPw", null)?.let { unseal(it) } ?: run { if (!quiet) toast("Sync-Passwort fehlt – bitte neu einrichten"); return }
        val myTabs = web.url?.takeIf { it.startsWith("http") }?.let { listOf(it to (web.title ?: it)) } ?: emptyList()
        thread {
            synchronized(syncLock) {
                try {
                    val uri = Uri.parse(uriS)
                    val text = contentResolver.openInputStream(uri)!!.use { it.readBytes().toString(Charsets.UTF_8) }
                    val remote = VoltSync.decrypt(text, pw)
                    val merged = VoltSync.merge(remote, bookmarks(), removedBookmarks(), deviceKey(), "${Build.MANUFACTURER} ${Build.MODEL}".trim(), myTabs)
                    contentResolver.openOutputStream(uri, "wt")!!.use { it.write(VoltSync.encrypt(merged, pw).toByteArray(Charsets.UTF_8)) }
                    // Übernehmen
                    val arr = merged.getJSONArray("bookmarks")
                    val list = List(arr.length()) { i -> arr.getJSONObject(i).let { VoltSync.Bookmark(it.optString("url"), it.optString("title"), it.optLong("added")) } }
                    saveBookmarks(list)
                    prefs.edit().putString("removed", merged.getJSONArray("removedBookmarks").toString()).apply()
                    val others = JSONObject()
                    val tabs = merged.getJSONObject("tabs"); val ks = tabs.keys()
                    while (ks.hasNext()) { val k = ks.next(); if (k != deviceKey()) others.put(k, tabs.getJSONObject(k)) }
                    prefs.edit().putString("otherTabs", others.toString()).apply()
                    if (!quiet) ui.post { toast("Volt Sync: ${list.size} Lesezeichen, ${others.length()} andere Geräte") }
                } catch (e: VoltSync.WrongPassword) { if (!quiet) ui.post { toast("Falsches Sync-Passwort") } }
                catch (e: Exception) { if (!quiet) ui.post { toast("Volt Sync fehlgeschlagen: ${e.message ?: "unbekannt"}") } }
            }
        }
    }

    private fun deviceKey(): String {
        var id = prefs.getString("device", null)
        if (id == null) { id = java.util.UUID.randomUUID().toString().take(6); prefs.edit().putString("device", id).apply() }
        return "${Build.MODEL} ($id)"
    }

    // Sync-Passwort mit einem Schlüssel aus dem Android-Keystore verschlüsseln (verlässt das Gerät nie)
    private fun keystoreKey(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey("volt-sync", null) as? SecretKey)?.let { return it }
        val g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        g.init(KeyGenParameterSpec.Builder("volt-sync", KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        return g.generateKey()
    }
    private fun seal(s: String): String {
        val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, keystoreKey())
        return Base64.encodeToString(c.iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(c.doFinal(s.toByteArray()), Base64.NO_WRAP)
    }
    private fun unseal(s: String): String? = try {
        val (iv, data) = s.split(":")
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, keystoreKey(), GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)))
        String(c.doFinal(Base64.decode(data, Base64.NO_WRAP)))
    } catch (_: Exception) { null }

    // ------------------------------------------------------------ Kleinkram
    private fun iconButton(res: Int, desc: String, onClick: (View) -> Unit) = ImageButton(this).apply {
        setImageResource(res); contentDescription = desc; setColorFilter(fg)
        background = null; setPadding(dp(10), dp(10), dp(10), dp(10))
        setOnClickListener { onClick(it) }
    }
    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
    private fun toast(s: String) = Toast.makeText(this, s, Toast.LENGTH_SHORT).show()
    private fun versionName(): String = try { packageManager.getPackageInfo(packageName, 0).versionName ?: "" } catch (_: Exception) { "" }

}
