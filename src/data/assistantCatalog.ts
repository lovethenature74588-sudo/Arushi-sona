import type { AssistantToolName } from '../types/assistant';

export interface ToolCatalogEntry {
  name: AssistantToolName;
  summary: string;
  examples: string[];
  browserBehavior: string;
  androidBehavior: string;
}

export const TOOL_CATALOG: ToolCatalogEntry[] = [
  {
    name: 'openWhatsApp',
    summary: 'Launches WhatsApp or opens the WhatsApp deep link.',
    examples: ['"Open WhatsApp"', '"WhatsApp kholo"', '"WhatsApp open karo"', '"WhatsApp chalao"'],
    browserBehavior: 'Triggers WhatsApp deep link (api.whatsapp.com) with a clickable screen fallback.',
    androidBehavior: 'Fires native Android intent for com.whatsapp and reports if not installed.',
  },
  {
    name: 'openApp',
    summary: 'Opens supported apps by name or common alias.',
    examples: ['"Open YouTube"', '"Open Instagram"', '"Open Chrome"', '"Settings kholo"'],
    browserBehavior: 'Opens HTTPS web app for YouTube, Instagram, Maps, Gmail, Spotify, Calendar. Reports native-only apps honestly.',
    androidBehavior: 'Launches installed packages directly via Android PackageManager or Settings intent.',
  },
  {
    name: 'openUrl',
    summary: 'Validates and opens safe http/https URLs.',
    examples: ['"Open wikipedia.org"', '"Open google.com"'],
    browserBehavior: 'Validates scheme (blocks javascript:/data:) and triggers a safe new-tab link.',
    androidBehavior: 'Opens URL via ACTION_VIEW intent in the system browser.',
  },
  {
    name: 'makeCall',
    summary: 'Calls or opens the dialer for an exact phone number.',
    examples: ['"Call 9876543210"', '"9876543210 par call karo"'],
    browserBehavior: 'Respects safety confirmation, then triggers tel: dialer link (never claims call connected).',
    androidBehavior: 'Uses ACTION_CALL if CALL_PHONE permission is granted; otherwise pre-fills ACTION_DIAL.',
  },
  {
    name: 'callContact',
    summary: 'Searches device contacts by name or relationship and handles ambiguity.',
    examples: ['"Call Mom"', '"Mummy ko call karo"', '"Call Rahul"', '"Rahul ko phone lagao"'],
    browserBehavior: 'Honestly explains browsers cannot read device contacts and invites speaking the number.',
    androidBehavior: 'Queries ContactsContract: 1 match calls, multiple matches ask clarification, 0 matches report not found.',
  },
];

export const SUPPORTED_LANGUAGES = [
  { name: 'English', sample: 'Talk to me in English' },
  { name: 'Hindi', sample: 'Hindi mein baat karo' },
  { name: 'Hinglish', sample: 'Aaj ka weather kaisa hai?' },
  { name: 'Marathi', sample: 'Marathi madhe bola' },
  { name: 'Gujarati', sample: 'Gujarati ma vaat karo' },
  { name: 'Bengali', sample: 'Banglay kotha bolo' },
  { name: 'Tamil', sample: 'Tamizhla pesunga' },
  { name: 'Telugu', sample: 'Telugu lo matladandi' },
  { name: 'Kannada', sample: 'Kannadadalli mathadi' },
  { name: 'Malayalam', sample: 'Malayalathil samsarikkuka' },
  { name: 'Punjabi', sample: 'Punjabi vich gall karo' },
  { name: 'Urdu', sample: 'Urdu mein baat karein' },
];

export const SPOKEN_COMMAND_CUES = [
  { phrase: 'Hello Arushi', note: 'Starts natural voice dialogue' },
  { phrase: 'Hindi mein baat karo', note: 'Switches immediately to Hindi' },
  { phrase: 'WhatsApp kholo', note: 'Invokes openWhatsApp tool' },
  { phrase: 'Open YouTube', note: 'Invokes openApp("YouTube")' },
  { phrase: 'Mummy ko call karo', note: 'Searches contacts via native bridge' },
  { phrase: 'Call 9876543210', note: 'Confirms and prepares tel: dialer' },
];

export const ANDROID_KOTLIN_SNIPPET = `package com.arushi.assistant

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.ContactsContract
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
        "calendar" to "com.google.android.calendar"
    )

    @JavascriptInterface
    fun openWhatsApp(message: String? = null): String {
        val intent = if (!message.isNullOrBlank()) {
            Intent(Intent.ACTION_VIEW, Uri.parse("https://api.whatsapp.com/send?text=" + Uri.encode(message)))
        } else {
            context.packageManager.getLaunchIntentForPackage("com.whatsapp")
        }
        return if (intent != null) {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            try {
                context.startActivity(intent)
                JSONObject().put("executed", true).put("status", "executed").toString()
            } catch (e: Exception) {
                JSONObject().put("executed", false).put("status", "not_installed").put("message", e.message).toString()
            }
        } else {
            JSONObject().put("executed", false).put("status", "not_installed").toString()
        }
    }

    @JavascriptInterface
    fun openApp(appName: String): String {
        val key = appName.trim().lowercase()
        return try {
            val intent = when (key) {
                "settings", "device settings" -> Intent(Settings.ACTION_SETTINGS)
                "phone", "dialer" -> Intent(Intent.ACTION_DIAL)
                else -> {
                    val pkg = packageMap[key]
                    if (pkg != null) context.packageManager.getLaunchIntentForPackage(pkg) else null
                }
            }
            if (intent == null) {
                return JSONObject().put("executed", false).put("status", "not_installed").toString()
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            JSONObject().put("executed", true).put("status", "executed").toString()
        } catch (e: Exception) {
            JSONObject().put("executed", false).put("status", "error").put("message", e.message).toString()
        }
    }

    @JavascriptInterface
    fun openUrl(url: String): String {
        val uri = Uri.parse(url)
        if (uri.scheme != "https" && uri.scheme != "http") {
            return JSONObject().put("executed", false).put("status", "unsupported").toString()
        }
        return try {
            val intent = Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            JSONObject().put("executed", true).put("status", "executed").toString()
        } catch (e: Exception) {
            JSONObject().put("executed", false).put("status", "error").put("message", e.message).toString()
        }
    }

    @JavascriptInterface
    fun makeCall(phoneNumber: String): String {
        val clean = phoneNumber.replace(Regex("[^+0-9]"), "")
        if (clean.length < 3) {
            return JSONObject().put("executed", false).put("status", "error").toString()
        }
        val hasCallPerm = ContextCompat.checkSelfPermission(
            context, Manifest.permission.CALL_PHONE
        ) == PackageManager.PERMISSION_GRANTED

        val intent = Intent(
            if (hasCallPerm) Intent.ACTION_CALL else Intent.ACTION_DIAL,
            Uri.parse("tel:$clean")
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        return try {
            context.startActivity(intent)
            JSONObject()
                .put("executed", hasCallPerm)
                .put("status", if (hasCallPerm) "executed" else "dialer_ready")
                .put("phoneNumber", clean)
                .toString()
        } catch (e: Exception) {
            JSONObject().put("executed", false).put("status", "error").put("message", e.message).toString()
        }
    }

    @JavascriptInterface
    fun searchContacts(query: String): String {
        val hasPerm = ContextCompat.checkSelfPermission(
            context, Manifest.permission.READ_CONTACTS
        ) == PackageManager.PERMISSION_GRANTED
        if (!hasPerm) {
            return JSONObject().put("executed", false).put("status", "permission_denied").toString()
        }

        val matches = JSONArray()
        val projection = arrayOf(
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Phone.NUMBER
        )
        val selection = "\${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} LIKE ?"
        context.contentResolver.query(
            ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
            projection, selection, arrayOf("%$query%"), null
        )?.use { cursor ->
            while (cursor.moveToNext()) {
                matches.put(
                    JSONObject()
                        .put("name", cursor.getString(0))
                        .put("phoneNumber", cursor.getString(1))
                )
            }
        }
        return JSONObject().put("matches", matches).toString()
    }

    @JavascriptInterface
    fun callContact(contactName: String): String {
        val result = JSONObject(searchContacts(contactName))
        if (result.optString("status") == "permission_denied") return result.toString()
        val matches = result.optJSONArray("matches") ?: JSONArray()
        return when (matches.length()) {
            0 -> JSONObject().put("executed", false).put("status", "not_found").toString()
            1 -> makeCall(matches.getJSONObject(0).getString("phoneNumber"))
            else -> JSONObject()
                .put("executed", false)
                .put("status", "multiple_matches")
                .put("matches", matches)
                .toString()
        }
    }
}

// In MainActivity.onCreate():
// webView.settings.javaScriptEnabled = true
// webView.addJavascriptInterface(ArushiBridge(this), "AndroidBridge")
`;
