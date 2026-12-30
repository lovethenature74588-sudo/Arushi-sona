package com.arushi.assistant

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.ContactsContract
import android.provider.MediaStore
import android.provider.Settings
import android.webkit.JavascriptInterface
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

class ArushiBridge(private val context: Context) {

    private val packageMap = mapOf(
        "whatsapp" to "com.whatsapp",
        "youtube" to "com.google.android.youtube",
        "instagram" to "com.instagram.android",
        "chrome" to "com.android.chrome",
        "google maps" to "com.google.android.apps.maps",
        "maps" to "com.google.android.apps.maps",
        "gmail" to "com.google.android.gm",
        "spotify" to "com.spotify.music",
        "calendar" to "com.google.android.calendar",
        "calculator" to "com.google.android.calculator"
    )

    @JavascriptInterface
    fun hasPermission(permission: String): Boolean {
        val mapped = when (permission.trim().lowercase()) {
            "contacts", "read_contacts" -> Manifest.permission.READ_CONTACTS
            "call", "call_phone", "phone" -> Manifest.permission.CALL_PHONE
            "mic", "microphone", "record_audio" -> Manifest.permission.RECORD_AUDIO
            else -> return false
        }
        return ContextCompat.checkSelfPermission(context, mapped) == PackageManager.PERMISSION_GRANTED
    }

    @JavascriptInterface
    fun openWhatsApp(message: String? = null): String {
        val intent = if (!message.isNullOrBlank()) {
            Intent(
                Intent.ACTION_VIEW,
                Uri.parse("https://api.whatsapp.com/send?text=" + Uri.encode(message.trim()))
            )
        } else {
            context.packageManager.getLaunchIntentForPackage("com.whatsapp")
        }

        if (intent == null) {
            return JSONObject()
                .put("executed", false)
                .put("status", "not_installed")
                .put("message", "WhatsApp is not installed on this device.")
                .toString()
        }

        return try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            JSONObject()
                .put("executed", true)
                .put("status", "executed")
                .put("message", "Opened WhatsApp.")
                .toString()
        } catch (e: Exception) {
            JSONObject()
                .put("executed", false)
                .put("status", "not_installed")
                .put("message", e.message ?: "Could not open WhatsApp.")
                .toString()
        }
    }

    @JavascriptInterface
    fun openApp(appName: String): String {
        val key = appName.trim().lowercase()
        return try {
            val intent = when (key) {
                "whatsapp" -> return openWhatsApp(null)
                "settings", "device settings", "phone settings" -> Intent(Settings.ACTION_SETTINGS)
                "phone", "dialer", "phone dialer" -> Intent(Intent.ACTION_DIAL)
                "camera", "cam" -> Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA)
                else -> {
                    val pkg = packageMap[key]
                    if (pkg != null) context.packageManager.getLaunchIntentForPackage(pkg) else null
                }
            }

            if (intent == null) {
                return JSONObject()
                    .put("executed", false)
                    .put("status", "not_installed")
                    .put("message", "$appName is not installed on this device.")
                    .toString()
            }

            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            JSONObject()
                .put("executed", true)
                .put("status", "executed")
                .put("message", "Opened $appName.")
                .toString()
        } catch (e: Exception) {
            JSONObject()
                .put("executed", false)
                .put("status", "error")
                .put("message", e.message ?: "Could not open $appName.")
                .toString()
        }
    }

    @JavascriptInterface
    fun openUrl(url: String): String {
        val uri = try {
            Uri.parse(url.trim())
        } catch (_: Exception) {
            return JSONObject()
                .put("executed", false)
                .put("status", "unsupported")
                .put("message", "Invalid URL.")
                .toString()
        }

        val scheme = uri.scheme?.lowercase()
        if (scheme != "https" && scheme != "http") {
            return JSONObject()
                .put("executed", false)
                .put("status", "unsupported")
                .put("message", "Only HTTP and HTTPS links are allowed.")
                .toString()
        }

        return try {
            val intent = Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            JSONObject()
                .put("executed", true)
                .put("status", "executed")
                .put("message", "Opened link.")
                .toString()
        } catch (e: Exception) {
            JSONObject()
                .put("executed", false)
                .put("status", "error")
                .put("message", e.message ?: "Could not open link.")
                .toString()
        }
    }

    @JavascriptInterface
    fun makeCall(phoneNumber: String): String {
        val clean = phoneNumber.trim().replace(Regex("[^+0-9]"), "")
        if (clean.length < 3) {
            return JSONObject()
                .put("executed", false)
                .put("status", "error")
                .put("message", "Invalid phone number.")
                .toString()
        }

        val hasCallPermission = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.CALL_PHONE
        ) == PackageManager.PERMISSION_GRANTED

        val intent = Intent(
            if (hasCallPermission) Intent.ACTION_CALL else Intent.ACTION_DIAL,
            Uri.parse("tel:$clean")
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        return try {
            context.startActivity(intent)
            JSONObject()
                .put("executed", hasCallPermission)
                .put("status", if (hasCallPermission) "executed" else "dialer_ready")
                .put("phoneNumber", clean)
                .toString()
        } catch (e: Exception) {
            JSONObject()
                .put("executed", false)
                .put("status", "error")
                .put("message", e.message ?: "Failed to start call.")
                .toString()
        }
    }

    @JavascriptInterface
    fun searchContacts(query: String): String {
        val trimmed = query.trim()
        if (trimmed.isEmpty()) {
            return JSONObject().put("matches", JSONArray()).toString()
        }

        val hasPerm = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.READ_CONTACTS
        ) == PackageManager.PERMISSION_GRANTED

        if (!hasPerm) {
            return JSONObject()
                .put("executed", false)
                .put("status", "permission_denied")
                .put("message", "READ_CONTACTS permission is required.")
                .toString()
        }

        val matches = JSONArray()
        val seenNumbers = HashSet<String>()
        val projection = arrayOf(
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Phone.NUMBER,
            ContactsContract.CommonDataKinds.Phone.TYPE
        )
        val selection = "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} LIKE ?"
        val args = arrayOf("%$trimmed%")

        try {
            context.contentResolver.query(
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                projection,
                selection,
                args,
                "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} ASC"
            )?.use { cursor ->
                while (cursor.moveToNext() && matches.length() < 10) {
                    val name = cursor.getString(0) ?: continue
                    val rawNumber = cursor.getString(1) ?: continue
                    val normalized = rawNumber.replace(Regex("[^+0-9]"), "")
                    if (normalized.isEmpty() || !seenNumbers.add("$name|$normalized")) {
                        continue
                    }
                    val typeInt = cursor.getInt(2)
                    val label = ContactsContract.CommonDataKinds.Phone.getTypeLabel(
                        context.resources,
                        typeInt,
                        ""
                    ).toString()

                    matches.put(
                        JSONObject()
                            .put("name", name)
                            .put("phoneNumber", rawNumber)
                            .put("label", label)
                    )
                }
            }
        } catch (e: Exception) {
            return JSONObject()
                .put("executed", false)
                .put("status", "error")
                .put("message", e.message ?: "Contact query failed.")
                .toString()
        }

        return JSONObject().put("matches", matches).toString()
    }

    @JavascriptInterface
    fun callContact(contactName: String): String {
        val lookupJson = JSONObject(searchContacts(contactName))
        if (lookupJson.optString("status") == "permission_denied") {
            return lookupJson.toString()
        }
        val matches = lookupJson.optJSONArray("matches") ?: JSONArray()
        return when (matches.length()) {
            0 -> JSONObject()
                .put("executed", false)
                .put("status", "not_found")
                .put("message", "No matching contact found for $contactName.")
                .toString()
            1 -> {
                val contact = matches.getJSONObject(0)
                val callResult = JSONObject(makeCall(contact.getString("phoneNumber")))
                callResult.put("contactName", contact.getString("name"))
                callResult.toString()
            }
            else -> JSONObject()
                .put("executed", false)
                .put("status", "multiple_matches")
                .put("matches", matches)
                .toString()
        }
    }
}
