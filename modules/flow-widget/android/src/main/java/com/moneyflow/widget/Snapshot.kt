package com.moneyflow.widget

import android.content.Context
import android.graphics.Color
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import org.json.JSONObject

/** The last snapshot the app saved (see utils/widget.ts): every string is already formatted. */
class Snapshot(private val o: JSONObject) {
  /** What the widget says on one day. */
  class Day(o: JSONObject) {
    val date: String = o.optString("date")
    val perDay: String = o.optString("perDay")
    val average: String = o.optString("average")
    val daysLeft: String = o.optString("daysLeft")
    val verdict: String = o.optString("verdict")
    val tone: Int? = parse(o.optString("tone"))
    val next: String = o.optString("next")
    val nextColor: Int? = parse(o.optString("nextColor"))
    /** A late bill in few words; empty when none is. */
    val alert: String = o.optString("alert")
  }
  class Quick(val label: String, val color: Int, val url: String)
  class Top(val label: String, val color: Int, val value: String)

  val rtl get() = o.optBoolean("rtl")
  val pro get() = o.optBoolean("pro")
  val homeUrl get() = o.optString("homeUrl", "")
  val lockedText get() = o.optString("lockedText", "")
  val lockedUrl get() = o.optString("lockedUrl", "")
  val emptyText get() = o.optString("emptyText", "")
  val addUrl get() = o.optString("addUrl", "")
  val staleText get() = o.optString("staleText", "").ifEmpty { emptyText }
  val title get() = o.optString("title", "")
  val aDay get() = o.optString("aDay", "")
  val quickTitle get() = o.optString("quickTitle", "")
  val topTitle get() = o.optString("topTitle", "")

  val top: List<Top>
    get() {
      val a = o.optJSONArray("top") ?: return emptyList()
      return (0 until a.length()).mapNotNull { i ->
        a.optJSONObject(i)?.let { Top(it.optString("label"), parse(it.optString("color")) ?: Color.GRAY, it.optString("value")) }
      }
    }

  fun color(name: String, fallback: Int): Int {
    val hex = o.optJSONObject("colors")?.optString(name, "") ?: ""
    return parse(hex) ?: fallback
  }

  private fun dayAt(i: Int): Day? = o.optJSONArray("days")?.optJSONObject(i)?.let { Day(it) }

  /** Today's figures; null once the days the app sent have run out. */
  fun today(): Day? {
    val key = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
    val n = o.optJSONArray("days")?.length() ?: 0
    return (0 until n).firstNotNullOfOrNull { i -> dayAt(i)?.takeIf { it.date == key } }
  }

  /** Whether a day is in the month the top categories are for. */
  fun topIsFor(day: Day) = dayAt(0)?.date?.take(7) == day.date.take(7)

  val quick: List<Quick>
    get() {
      val a = o.optJSONArray("quick") ?: return emptyList()
      return (0 until a.length()).mapNotNull { i ->
        a.optJSONObject(i)?.let { Quick(it.optString("label"), parse(it.optString("color")) ?: Color.GRAY, it.optString("url")) }
      }
    }

  companion object {
    private const val PREFS = "flow_widget"
    private const val KEY = "snapshot"

    fun save(ctx: Context, json: String) {
      ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, json).apply()
    }

    fun load(ctx: Context): Snapshot? {
      val raw = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null) ?: return null
      return try { Snapshot(JSONObject(raw)) } catch (e: Exception) { null }
    }

    /** "#RRGGBB" or "#RRGGBBAA" (the app writes alpha last, Android wants it first). */
    fun parse(hex: String): Int? = try {
      when (hex.length) {
        7 -> Color.parseColor(hex)
        9 -> Color.parseColor("#" + hex.substring(7, 9) + hex.substring(1, 7))
        else -> null
      }
    } catch (e: Exception) { null }
  }
}
