package com.moneyflow.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.net.Uri
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Builds the RemoteViews for both widgets from the saved snapshot. */
object Draw {
  private val DARK_BG = Color.rgb(14, 14, 24)
  private val DARK_BG2 = Color.rgb(30, 30, 46)
  private val INK = Color.rgb(234, 234, 242)
  private val MUTE = Color.rgb(136, 136, 170)
  private val DIM = Color.rgb(85, 85, 106)
  private val ACCENT = Color.rgb(0, 224, 158)

  fun redrawAll(ctx: Context) {
    val m = AppWidgetManager.getInstance(ctx)
    for (id in m.getAppWidgetIds(ComponentName(ctx, SafeToSpendProvider::class.java))) safe(ctx, m, id)
    for (id in m.getAppWidgetIds(ComponentName(ctx, QuickAddProvider::class.java))) quick(ctx, m, id)
  }

  private fun open(ctx: Context, url: String, req: Int): PendingIntent? {
    if (url.isEmpty()) return null
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(ctx.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    return PendingIntent.getActivity(ctx, req, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  /** Widget size in dp, taking the portrait pair of the two Android reports. */
  private fun size(ctx: Context, manager: AppWidgetManager, id: Int): Pair<Int, Int> {
    val o = manager.getAppWidgetOptions(id)
    val portrait = ctx.resources.configuration.orientation != Configuration.ORIENTATION_LANDSCAPE
    val minW = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 110)
    val minH = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 110)
    val maxW = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, minW)
    val maxH = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, minH)
    return if (portrait) Pair(minW, max(minH, maxH)) else Pair(max(minW, maxW), minH)
  }

  private fun rounded(w: Int, h: Int, color: Int, border: Int, radius: Float): Bitmap {
    val bmp = Bitmap.createBitmap(max(1, w), max(1, h), Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val p = Paint(Paint.ANTI_ALIAS_FLAG)
    p.color = color
    c.drawRoundRect(RectF(0f, 0f, w.toFloat(), h.toFloat()), radius, radius, p)
    p.style = Paint.Style.STROKE
    p.strokeWidth = 2f
    p.color = border
    c.drawRoundRect(RectF(1f, 1f, w - 1f, h - 1f), radius, radius, p)
    return bmp
  }

  /** Lay the widget out in the app's direction, whatever the phone's language is. */
  private fun direct(views: RemoteViews, rtl: Boolean) =
    views.setInt(R.id.fw_root, "setLayoutDirection", if (rtl) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR)

  private fun plus(sizePx: Int, fill: Int, ink: Int): Bitmap {
    val bmp = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val p = Paint(Paint.ANTI_ALIAS_FLAG)
    val m = sizePx / 2f
    p.color = fill
    c.drawCircle(m, m, m, p)
    p.color = ink
    p.strokeWidth = sizePx * 0.06f
    p.strokeCap = Paint.Cap.ROUND
    val arm = sizePx * 0.19f
    c.drawLine(m - arm, m, m + arm, m, p)
    c.drawLine(m, m - arm, m, m + arm, p)
    return bmp
  }

  /** Titles are letter-spaced, which tears Arabic letters apart: right to left the plain twin shows. */
  private fun title(views: RemoteViews, spaced: Int, plain: Int, show: Boolean, text: String, color: Int, rtl: Boolean) {
    val on = if (rtl) plain else spaced
    views.setViewVisibility(if (rtl) spaced else plain, View.GONE)
    views.setViewVisibility(on, if (show) View.VISIBLE else View.GONE)
    views.setTextViewText(on, text)
    views.setTextColor(on, color)
  }

  private fun solid(sizePx: Int, color: Int): Bitmap {
    val bmp = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
    val p = Paint(Paint.ANTI_ALIAS_FLAG)
    p.color = color
    Canvas(bmp).drawCircle(sizePx / 2f, sizePx / 2f, sizePx / 2f, p)
    return bmp
  }

  private fun dot(sizePx: Int, color: Int): Bitmap {
    val bmp = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val p = Paint(Paint.ANTI_ALIAS_FLAG)
    p.color = (color and 0x00FFFFFF) or 0x33000000
    c.drawCircle(sizePx / 2f, sizePx / 2f, sizePx / 2f, p)
    p.color = color
    c.drawCircle(sizePx / 2f, sizePx / 2f, sizePx / 4f, p)
    return bmp
  }

  fun safe(ctx: Context, manager: AppWidgetManager, id: Int) {
    val views = RemoteViews(ctx.packageName, R.layout.fw_safe)
    val snap = Snapshot.load(ctx)
    val d = ctx.resources.displayMetrics.density
    val (wDp, hDp) = size(ctx, manager, id)
    val bg = snap?.color("bg", DARK_BG) ?: DARK_BG
    val border = snap?.color("border", DARK_BG2) ?: DARK_BG2
    val text1 = snap?.color("text1", INK) ?: INK
    val text2 = snap?.color("text2", MUTE) ?: MUTE
    val text3 = snap?.color("text3", DIM) ?: DIM
    views.setImageViewBitmap(R.id.fw_bg, rounded((wDp * d).roundToInt(), (hDp * d).roundToInt(), bg, border, 22 * d))

    if (snap == null) {
      views.setViewVisibility(R.id.fw_content, View.GONE)
      views.setViewVisibility(R.id.fw_locked, View.GONE)
      views.setViewVisibility(R.id.fw_empty, View.VISIBLE)
      manager.updateAppWidget(id, views)
      return
    }
    views.setViewVisibility(R.id.fw_empty, View.GONE)
    direct(views, snap.rtl)

    // 2×2 is the free size; anything wider or taller is Pro. Samsung's
    // launcher says how many cells it gave us; others get judged by dp
    // (a 2-column widget is under ~200dp wide).
    val o = manager.getAppWidgetOptions(id)
    val cols = o.getInt("semAppWidgetColumnSpan", 0)
    val small = if (cols > 0) cols <= 2 else wDp < 200
    if (!small && !snap.pro) {
      views.setViewVisibility(R.id.fw_content, View.GONE)
      views.setViewVisibility(R.id.fw_locked, View.VISIBLE)
      views.setTextViewText(R.id.fw_locked, snap.lockedText)
      views.setTextColor(R.id.fw_locked, text2)
      open(ctx, snap.lockedUrl, id)?.let { views.setOnClickPendingIntent(R.id.fw_root, it) }
      manager.updateAppWidget(id, views)
      return
    }
    views.setViewVisibility(R.id.fw_locked, View.GONE)
    views.setViewVisibility(R.id.fw_content, View.VISIBLE)

    val day = snap.today()
    val showPlus = !small && day != null && snap.addUrl.isNotEmpty()

    // Pick the richest content that fits the height, then the biggest type
    // that fits; estimates only decide what to show.
    val fs = ctx.resources.configuration.fontScale
    // Arabic and Urdu letters stand taller.
    val tall = if (snap.rtl) 1.5f else 1.25f
    fun lh(sp: Float) = sp * fs * tall
    class Tier(val pad: Int, val amount: Float, val body: Float, val verdict: Float, val title: Float = 10f, val side: Int = pad)
    // lines: 0 the amount alone, 1 + average, 2 + days left (small) or the
    // verdict (wide), 3 + the next bill.
    class Plan(val t: Tier, val title: Boolean, val lines: Int, val top: Boolean) {
      val need: Float = 2 * t.pad + (if (title) lh(t.title) + 2 else 0f) + lh(t.amount) +
        (if (lines >= 1) 4 + lh(t.body) else 0f) +
        (if (lines >= 2) { if (small) 3 + lh(t.body) else 8 + lh(t.verdict) } else 0f) +
        (if (lines >= 3) 4 + lh(t.body) else 0f) +
        (if (top) 20 + lh(t.title) + 3 * (lh(t.body) + 6) else 0f)
    }
    val giant = if (small) Tier(16, 44f, 16f, 16f, 12f) else Tier(20, 54f, 18f, 20f, 12f)
    val huge = if (small) Tier(16, 40f, 15f, 15f, 11f) else Tier(18, 44f, 16f, 18f, 11f)
    val big = if (small) Tier(16, 36f, 14f, 14f, 11f) else Tier(18, 38f, 14f, 16f)
    val mid = Tier(14, if (small) 28f else 32f, 13f, 14f)
    // One row high: little air above and below, the usual margin at the sides.
    val row = Tier(8, 32f, 14f, 15f, 11f, if (small) 14 else 20)
    val lowRow = Tier(8, 28f, 13f, 14f, 10f, if (small) 14 else 20)
    val dense = Tier(10, 24f, 12f, 13f, 10f, if (small) 10 else 16)
    val late = !day?.alert.isNullOrEmpty()
    val most = if (if (small) late else !day?.next.isNullOrEmpty()) 3 else 2
    // The categories need three rows; two rows are for the figures alone.
    val rowSpan = o.getInt("semAppWidgetRowSpan", 0)
    val tallEnough = if (rowSpan > 0) rowSpan >= 3 else hDp >= 280
    val hasTop = !small && tallEnough && day != null && snap.top.isNotEmpty() && snap.topIsFor(day)
    // Big type only as long as no line has to be cut short for it.
    fun width(text: String, sp: Float) = Paint().apply { textSize = sp * fs * d }.measureText(text) / d
    val lineOne = when {
      day == null -> ""
      small -> day.average
      day.average.isEmpty() -> day.daysLeft
      else -> "${day.average} · ${day.daysLeft}"
    }
    fun wideEnough(t: Tier): Boolean {
      if (day == null) return true
      val room = wDp - 2f * t.side - (if (showPlus && hDp < 110) 48 else 0)
      return width(lineOne, t.body) <= room && width(day.perDay, t.amount) + 6 + width(snap.aDay, t.body) <= room - (if (showPlus) 50 else 0) &&
        (small || (width(day.verdict, t.verdict) + 15 <= room && width(day.next, t.body) <= room)) &&
        (!small || (width(day.daysLeft, t.body) <= room && width(day.alert, t.body) <= room))
    }
    val tiers = listOf(giant, huge, big, mid).filter { wideEnough(it) }.ifEmpty { listOf(mid) }
    val low = listOf(row, lowRow).filter { wideEnough(it) } + dense
    val plans = ArrayList<Plan>()
    if (hasTop) for (t in tiers) plans += Plan(t, true, most, true)
    for (lines in most downTo 1) for (t in tiers + low) plans += Plan(t, true, lines, false)
    plans += Plan(dense, true, 0, false)
    plans += Plan(dense, false, 0, false)
    val plan = plans.firstOrNull { it.need + 3 <= hDp } ?: plans.last()
    val t = plan.t

    // The layout centres the lines. The top rows stretch to fill the height,
    // up to 8dp of air each side; past that the rest stays empty below them.
    val slack = max(0f, hDp - plan.need)
    val padBottom = t.pad + (if (plan.top) max(0f, slack - 3 * 12f) else 0f)
    val pad = (t.pad * d).roundToInt()
    // In a low widget the lines sit beside the button, not under it.
    val side = (t.side * d).roundToInt()
    val padEnd = if (showPlus && hDp < 110) side + (48 * d).roundToInt() else side
    views.setViewPadding(R.id.fw_content, if (snap.rtl) padEnd else side, pad, if (snap.rtl) side else padEnd, (padBottom * d).roundToInt())
    for (idv in intArrayOf(R.id.fw_average, R.id.fw_dayline, R.id.fw_next,
                           R.id.fw_tl1, R.id.fw_tl2, R.id.fw_tl3, R.id.fw_tv1, R.id.fw_tv2, R.id.fw_tv3))
      views.setTextViewTextSize(idv, TypedValue.COMPLEX_UNIT_SP, t.body)
    for (idv in intArrayOf(R.id.fw_title, R.id.fw_title_rtl, R.id.fw_top_title, R.id.fw_top_title_rtl))
      views.setTextViewTextSize(idv, TypedValue.COMPLEX_UNIT_SP, t.title)
    views.setTextViewTextSize(R.id.fw_aday, TypedValue.COMPLEX_UNIT_SP, t.body)
    views.setTextViewTextSize(R.id.fw_verdict, TypedValue.COMPLEX_UNIT_SP, t.verdict)
    views.setTextViewTextSize(R.id.fw_perday, TypedValue.COMPLEX_UNIT_SP, if (day == null) t.verdict else t.amount)

    fun line(id: Int, show: Boolean, text: CharSequence, color: Int) {
      views.setViewVisibility(id, if (show && text.isNotEmpty()) View.VISIBLE else View.GONE)
      views.setTextViewText(id, text)
      views.setTextColor(id, color)
    }
    title(views, R.id.fw_title, R.id.fw_title_rtl, plan.title, snap.title, text2, snap.rtl)
    // The days sent have run out (or Flow was just updated): no old figures.
    line(R.id.fw_perday, true, day?.perDay ?: snap.staleText, text1)
    line(R.id.fw_aday, day != null, snap.aDay, text2)
    val average = day?.average ?: ""
    val daysLeft = day?.daysLeft ?: ""
    // Without room for its own line, a late bill takes the place of another.
    val squeezed = late && plan.lines < 3
    if (small && squeezed) {
      line(R.id.fw_average, plan.lines >= 2, average, text2)
      line(R.id.fw_dayline, plan.lines >= 1, day?.alert ?: "", day?.nextColor ?: text2)
    } else if (squeezed) {
      line(R.id.fw_average, plan.lines >= 1, day?.next ?: "", day?.nextColor ?: text2)
      line(R.id.fw_dayline, false, "", text3)
    } else if (small) {
      line(R.id.fw_average, plan.lines >= 1, average, text2)
      line(R.id.fw_dayline, plan.lines >= 2 || (plan.lines == 1 && average.isEmpty()), daysLeft, text3)
    } else {
      val both = SpannableStringBuilder(if (average.isEmpty()) "" else "$average · ")
      val from = both.length
      both.append(daysLeft)
      both.setSpan(ForegroundColorSpan(text3), from, both.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
      line(R.id.fw_average, plan.lines >= 1, both, text2)
      line(R.id.fw_dayline, false, "", text3)
    }
    val tone = day?.tone ?: ACCENT
    views.setViewVisibility(R.id.fw_verdict_row, if (!small && day != null && plan.lines >= 2) View.VISIBLE else View.GONE)
    views.setImageViewBitmap(R.id.fw_verdict_dot, solid((8 * d).roundToInt(), tone))
    line(R.id.fw_verdict, true, day?.verdict ?: "", tone)
    line(R.id.fw_next, plan.lines >= 3, (if (small) day?.alert else day?.next) ?: "", day?.nextColor ?: text2)

    // The button keeps a 48dp touch area; the circle is as big as fits.
    views.setViewVisibility(R.id.fw_plus, if (showPlus) View.VISIBLE else View.GONE)
    if (showPlus) {
      views.setContentDescription(R.id.fw_plus, snap.quickTitle)
      val dp = if (hDp < 90) 34 else 42
      views.setImageViewBitmap(R.id.fw_plus_icon, plus((dp * d).roundToInt(), snap.color("accent", ACCENT), snap.color("onAccent", bg)))
      open(ctx, snap.addUrl, id * 10 + 9)?.let { views.setOnClickPendingIntent(R.id.fw_plus, it) }
    }

    val top = snap.top
    val showTop = plan.top
    views.setViewVisibility(R.id.fw_top, if (showTop) View.VISIBLE else View.GONE)
    title(views, R.id.fw_top_title, R.id.fw_top_title_rtl, showTop, snap.topTitle, text2, snap.rtl)
    if (showTop) {
      val dots = intArrayOf(R.id.fw_td1, R.id.fw_td2, R.id.fw_td3)
      val labels = intArrayOf(R.id.fw_tl1, R.id.fw_tl2, R.id.fw_tl3)
      val values = intArrayOf(R.id.fw_tv1, R.id.fw_tv2, R.id.fw_tv3)
      for (i in 0 until 3) {
        val r = top.getOrNull(i)
        views.setViewVisibility(labels[i], if (r == null) View.GONE else View.VISIBLE)
        views.setViewVisibility(values[i], if (r == null) View.GONE else View.VISIBLE)
        views.setViewVisibility(dots[i], if (r == null) View.GONE else View.VISIBLE)
        if (r == null) continue
        views.setImageViewBitmap(dots[i], dot((8 * d).roundToInt(), r.color))
        views.setTextViewText(labels[i], r.label)
        views.setTextColor(labels[i], text1)
        views.setTextViewText(values[i], r.value)
        views.setTextColor(values[i], text1)
      }
    }
    open(ctx, snap.homeUrl, id)?.let { views.setOnClickPendingIntent(R.id.fw_root, it) }
    manager.updateAppWidget(id, views)
  }

  fun quick(ctx: Context, manager: AppWidgetManager, id: Int) {
    val views = RemoteViews(ctx.packageName, R.layout.fw_quick)
    val snap = Snapshot.load(ctx)
    val d = ctx.resources.displayMetrics.density
    val (wDp, hDp) = size(ctx, manager, id)
    val bg = snap?.color("bg", DARK_BG) ?: DARK_BG
    val border = snap?.color("border", DARK_BG2) ?: DARK_BG2
    val text1 = snap?.color("text1", INK) ?: INK
    val text2 = snap?.color("text2", MUTE) ?: MUTE
    views.setImageViewBitmap(R.id.fw_bg, rounded((wDp * d).roundToInt(), (hDp * d).roundToInt(), bg, border, 22 * d))

    direct(views, snap?.rtl == true)
    if (snap == null || !snap.pro) {
      views.setViewVisibility(R.id.fw_cells, View.GONE)
      views.setViewVisibility(R.id.fw_locked, View.VISIBLE)
      views.setTextViewText(R.id.fw_locked, snap?.lockedText ?: ctx.getString(R.string.fw_open))
      views.setTextColor(R.id.fw_locked, text2)
      open(ctx, snap?.lockedUrl ?: "", id)?.let { views.setOnClickPendingIntent(R.id.fw_root, it) }
      manager.updateAppWidget(id, views)
      return
    }
    views.setViewVisibility(R.id.fw_locked, View.GONE)
    views.setViewVisibility(R.id.fw_cells, View.VISIBLE)
    val cells = intArrayOf(R.id.fw_c1, R.id.fw_c2, R.id.fw_c3, R.id.fw_c4)
    val dots = intArrayOf(R.id.fw_d1, R.id.fw_d2, R.id.fw_d3, R.id.fw_d4)
    val names = intArrayOf(R.id.fw_n1, R.id.fw_n2, R.id.fw_n3, R.id.fw_n4)
    val q = snap.quick
    for (i in 0 until 4) {
      val item = q.getOrNull(i)
      views.setViewVisibility(cells[i], if (item == null) View.GONE else View.VISIBLE)
      if (item == null) continue
      views.setImageViewBitmap(dots[i], dot((22 * d).roundToInt(), item.color))
      views.setTextViewText(names[i], item.label)
      views.setTextColor(names[i], text1)
      open(ctx, item.url, id * 10 + i)?.let { views.setOnClickPendingIntent(cells[i], it) }
    }
    manager.updateAppWidget(id, views)
  }
}
