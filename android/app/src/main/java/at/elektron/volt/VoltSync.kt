package at.elektron.volt

import org.json.JSONArray
import org.json.JSONObject
import java.security.SecureRandom
import java.text.Normalizer
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/**
 * Volt Sync – dasselbe Dateiformat wie Volt für Windows (sync.js):
 * AES-256-GCM, Schlüssel per PBKDF2-SHA256 aus dem Sync-Passwort.
 * Passwörter aus der Datei werden auf dem Handy nicht angezeigt, aber unverändert mitgeschrieben.
 */
object VoltSync {
    private const val ITER = 310000

    class WrongPassword : Exception("Falsches Sync-Passwort")

    private fun key(password: String, salt: ByteArray, iter: Int): SecretKeySpec {
        val pw = Normalizer.normalize(password, Normalizer.Form.NFC).toCharArray()
        val f = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
        val raw = f.generateSecret(PBEKeySpec(pw, salt, iter, 256)).encoded
        return SecretKeySpec(raw, "AES")
    }

    private fun b64(s: String): ByteArray = java.util.Base64.getMimeDecoder().decode(s)
    private fun b64(b: ByteArray): String = java.util.Base64.getEncoder().encodeToString(b)

    fun decrypt(text: String, password: String): JSONObject {
        val f = JSONObject(text)
        if (f.optString("app") != "Volt Sync" || f.optInt("v") != 1) throw Exception("Keine Volt-Sync-Datei")
        val k = key(password, b64(f.getString("salt")), f.optInt("iter", ITER))
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, k, GCMParameterSpec(128, b64(f.getString("iv"))))
        val out = try { c.doFinal(b64(f.getString("data")) + b64(f.getString("tag"))) } catch (e: Exception) { throw WrongPassword() }
        return JSONObject(String(out, Charsets.UTF_8))
    }

    fun encrypt(payload: JSONObject, password: String): String {
        val rnd = SecureRandom()
        val salt = ByteArray(16).also { rnd.nextBytes(it) }
        val iv = ByteArray(12).also { rnd.nextBytes(it) }
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, key(password, salt, ITER), GCMParameterSpec(128, iv))
        val all = c.doFinal(payload.toString().toByteArray(Charsets.UTF_8))
        val data = all.copyOfRange(0, all.size - 16)
        val tag = all.copyOfRange(all.size - 16, all.size)
        return JSONObject()
            .put("app", "Volt Sync").put("v", 1).put("kdf", "pbkdf2-sha256").put("iter", ITER)
            .put("salt", b64(salt)).put("iv", b64(iv)).put("tag", b64(tag)).put("data", b64(data))
            .toString()
    }

    data class Bookmark(val url: String, val title: String, val added: Long)

    /** Lesezeichen zusammenführen (wie merge() in sync.js), eigene Tabs eintragen, Rest unverändert lassen. */
    fun merge(remote: JSONObject?, local: List<Bookmark>, localRemoved: List<Pair<String, Long>>,
              deviceKey: String, deviceName: String, myTabs: List<Pair<String, String>>): JSONObject {
        val r = remote ?: JSONObject()
        val now = System.currentTimeMillis()
        val removed = HashMap<String, Long>()
        r.optJSONArray("removedBookmarks")?.let { a -> for (i in 0 until a.length()) a.optJSONObject(i)?.let { o -> val u = o.optString("url"); if (u.isNotEmpty()) removed[u] = maxOf(removed[u] ?: 0, o.optLong("at")) } }
        for ((u, at) in localRemoved) removed[u] = maxOf(removed[u] ?: 0, at)
        val bms = LinkedHashMap<String, JSONObject>()
        fun addBm(url: String, title: String, added: Long) {
            if (url.isEmpty() || bms.containsKey(url)) return
            val gone = removed[url]
            if (gone != null && gone >= added) return
            bms[url] = JSONObject().put("url", url).put("title", title.take(300)).put("added", added)
        }
        r.optJSONArray("bookmarks")?.let { a -> for (i in 0 until a.length()) a.optJSONObject(i)?.let { addBm(it.optString("url"), it.optString("title"), it.optLong("added")) } }
        for (b in local) addBm(b.url, b.title, b.added)
        val tabs = r.optJSONObject("tabs") ?: JSONObject()
        val list = JSONArray()
        for ((url, title) in myTabs) list.put(JSONObject().put("url", url).put("title", title))
        tabs.put(deviceKey, JSONObject().put("at", now).put("name", deviceName).put("app", "Volt für Android").put("list", list))
        val removedArr = JSONArray()
        for ((u, at) in removed) if (now - at < 90L * 86400000L) removedArr.put(JSONObject().put("url", u).put("at", at))
        return JSONObject()
            .put("bookmarks", JSONArray(bms.values.toList()))
            .put("removedBookmarks", removedArr)
            .put("passwords", r.optJSONArray("passwords") ?: JSONArray()) // unverändert weitergeben
            .put("tabs", tabs)
            .put("updated", now)
    }
}
