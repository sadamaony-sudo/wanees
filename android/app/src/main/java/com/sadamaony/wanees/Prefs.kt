package com.sadamaony.wanees

import android.content.Context

/** التخزين المحلي: التوكن اللي بناخده من الويب فيو، وآخر فحص، والمواعيد اللي رنّت خلاص. */
object Prefs {
    private const val FILE = "wanees"

    private fun sp(c: Context) = c.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    fun token(c: Context): String = sp(c).getString("token", "") ?: ""

    fun setToken(c: Context, t: String) {
        sp(c).edit().putString("token", t).apply()
    }

    fun since(c: Context): Long = sp(c).getLong("since", 0L)

    fun setSince(c: Context, v: Long) {
        sp(c).edit().putLong("since", v).apply()
    }

    fun fired(c: Context): MutableSet<String> =
        (sp(c).getStringSet("fired", null) ?: emptySet<String>()).toMutableSet()

    fun markFired(c: Context, ids: Collection<String>) {
        val s = fired(c)
        s.addAll(ids)
        val keep = if (s.size > 300) s.toList().takeLast(300).toSet() else s
        sp(c).edit().putStringSet("fired", keep).apply()
    }

    fun lastOk(c: Context): Long = sp(c).getLong("last_ok", 0L)

    fun setLastOk(c: Context, v: Long) {
        sp(c).edit().putLong("last_ok", v).apply()
    }

    /** المواعيد اللي عاملين لها منبّه: id -> وقت الرنة بالمللي. */
    fun scheduled(c: Context): Map<String, Long> {
        val raw = sp(c).getString("scheduled", "") ?: ""
        if (raw.isBlank()) return emptyMap()
        val out = HashMap<String, Long>()
        try {
            val o = org.json.JSONObject(raw)
            val it = o.keys()
            while (it.hasNext()) {
                val k = it.next()
                out[k] = o.optLong(k, 0L)
            }
        } catch (e: Exception) {
        }
        return out
    }

    fun setScheduled(c: Context, map: Map<String, Long>) {
        val o = org.json.JSONObject()
        for ((k, v) in map) {
            try { o.put(k, v) } catch (e: Exception) {}
        }
        sp(c).edit().putString("scheduled", o.toString()).apply()
    }

    fun removeScheduled(c: Context, id: String) {
        val m = HashMap(scheduled(c))
        m.remove(id)
        setScheduled(c, m)
    }

    fun getLong(c: Context, key: String, def: Long): Long = sp(c).getLong(key, def)

    fun setLong(c: Context, key: String, v: Long) {
        sp(c).edit().putLong(key, v).apply()
    }

    fun getStr(c: Context, key: String): String = sp(c).getString(key, "") ?: ""

    fun setStr(c: Context, key: String, v: String) {
        sp(c).edit().putString(key, v).apply()
    }

    fun flag(c: Context, key: String): Boolean = sp(c).getBoolean(key, false)

    fun setFlag(c: Context, key: String, v: Boolean) {
        sp(c).edit().putBoolean(key, v).apply()
    }
}
