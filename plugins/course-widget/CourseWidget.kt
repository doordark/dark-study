package __PACKAGE__

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.drawable.GradientDrawable
import android.media.AudioAttributes
import android.media.SoundPool
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.uimanager.ViewManager
import org.json.JSONObject
import java.io.File
import java.lang.ref.WeakReference
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.ceil
import kotlin.math.roundToInt

class CourseWidgetPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
    listOf(CourseWidgetModule(context), LowLatencySfxModule(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

private object CourseTimeEventBridge {
  @Volatile
  private var reactContextRef: WeakReference<ReactApplicationContext>? = null

  fun attach(ctx: ReactApplicationContext) {
    reactContextRef = WeakReference(ctx)
  }

  fun emitSystemTimeChanged(reason: String) {
    val ctx = reactContextRef?.get() ?: return
    try {
      if (ctx.hasActiveReactInstance()) {
        ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
          .emit("CourseSystemTimeChanged", reason)
      }
    } catch (_: Exception) {
    }
  }
}

class LowLatencySfxModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "LowLatencySfx"

  private val poolLock = Any()
  @Volatile
  private var soundPool: SoundPool? = null
  private val soundIds = ConcurrentHashMap<String, Int>()
  private val loadedIds = ConcurrentHashMap.newKeySet<Int>()
  private val keyBySoundId = ConcurrentHashMap<Int, String>()

  private fun getOrCreatePoolLocked(): SoundPool {
    soundPool?.let { return it }
    val attrs = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_GAME)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()
    val pool = SoundPool.Builder()
      .setMaxStreams(12)
      .setAudioAttributes(attrs)
      .build()
    pool.setOnLoadCompleteListener { sp, sampleId, status ->
      synchronized(poolLock) {
        if (sp === soundPool && status == 0) {
          loadedIds.add(sampleId)
        }
      }
    }
    soundPool = pool
    return pool
  }

  @ReactMethod
  fun preload(entries: ReadableArray, promise: Promise) {
    try {
      val items = ArrayList<Pair<String, String>>(entries.size())
      for (i in 0 until entries.size()) {
        val item = entries.getMap(i) ?: continue
        val id = item.getString("id")?.trim().orEmpty()
        val uri = item.getString("uri")?.trim().orEmpty()
        if (id.isNotEmpty() && uri.isNotEmpty()) {
          items.add(id to uri)
        }
      }
      val total = synchronized(poolLock) {
        val pool = getOrCreatePoolLocked()
        for ((id, uri) in items) {
          val existingId = soundIds[id]
          if (existingId != null) {
            if (loadedIds.contains(existingId)) continue
            runCatching { pool.unload(existingId) }
            soundIds.remove(id)
            loadedIds.remove(existingId)
            keyBySoundId.remove(existingId)
          }

          val sid = try {
            when {
              uri.startsWith("file://") -> {
                val filePath = Uri.parse(uri).path.orEmpty()
                if (filePath.isNotEmpty() && File(filePath).exists()) pool.load(filePath, 1) else 0
              }
              uri.startsWith("content://") || uri.startsWith("android.resource://") -> {
                context.contentResolver.openAssetFileDescriptor(Uri.parse(uri), "r")?.use { afd ->
                  pool.load(afd, 1)
                } ?: 0
              }
              File(uri).exists() -> pool.load(uri, 1)
              else -> {
                val resId = context.resources.getIdentifier(uri, "raw", context.packageName)
                if (resId != 0) pool.load(context, resId, 1) else 0
              }
            }
          } catch (_: Exception) {
            0
          }
          if (sid > 0) {
            soundIds[id] = sid
            keyBySoundId[sid] = id
          }
        }
        soundIds.size
      }
      promise.resolve(total)
    } catch (error: Exception) {
      promise.reject("LOW_LATENCY_SFX_PRELOAD", error)
    }
  }

  @ReactMethod(isBlockingSynchronousMethod = true)
  fun isLoaded(id: String): Boolean = synchronized(poolLock) {
    val sid = soundIds[id] ?: return false
    loadedIds.contains(sid)
  }

  @ReactMethod(isBlockingSynchronousMethod = true)
  fun playSync(id: String, volume: Double, rate: Double): Boolean = synchronized(poolLock) {
    val pool = soundPool ?: return false
    val sid = soundIds[id] ?: return false
    if (!loadedIds.contains(sid)) return false
    val vol = volume.toFloat().coerceIn(0f, 1f)
    val spd = rate.toFloat().coerceIn(0.5f, 2.0f)
    try {
      pool.play(sid, vol, vol, 1, 0, spd) != 0
    } catch (_: Exception) {
      false
    }
  }

  @ReactMethod
  fun release() {
    val poolToRelease: SoundPool?
    synchronized(poolLock) {
      soundIds.clear()
      loadedIds.clear()
      keyBySoundId.clear()
      poolToRelease = soundPool
      soundPool = null
    }
    try {
      poolToRelease?.release()
    } catch (_: Exception) {
    }
  }

  override fun invalidate() {
    release()
    super.invalidate()
  }
}

class CourseWidgetModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  init {
    CourseTimeEventBridge.attach(context)
  }

  override fun getName() = "CourseWidget"

  private fun readSystemProp(key: String): String {
    return try {
      val cls = Class.forName("android.os.SystemProperties")
      val get = cls.getMethod("get", String::class.java, String::class.java)
      (get.invoke(null, key, "") as? String)?.trim().orEmpty()
    } catch (_: Exception) {
      ""
    }
  }

  @ReactMethod
  fun status(promise: Promise) {
    try {
      val manager = AppWidgetManager.getInstance(context)
      val names = listOf(SquareCourseWidget::class.java, RectangleCourseWidget::class.java, LargeCourseWidget::class.java)
      val registered = manager.installedProviders.map { it.provider }.toSet()
      val hyperVersion = readSystemProp("ro.mi.os.version.name")
      val miuiVersion = readSystemProp("ro.miui.ui.version.name")
      val isXiaomiFamily = Build.MANUFACTURER.equals("Xiaomi", ignoreCase = true) ||
        Build.BRAND.equals("Redmi", ignoreCase = true) ||
        Build.BRAND.equals("POCO", ignoreCase = true) ||
        hyperVersion.isNotEmpty() || miuiVersion.isNotEmpty()
      val result = com.facebook.react.bridge.Arguments.createMap()
      result.putInt("registered", names.count { registered.contains(ComponentName(context, it)) })
      result.putInt("installed", names.sumOf { manager.getAppWidgetIds(ComponentName(context, it)).size })
      result.putBoolean("pinSupported", Build.VERSION.SDK_INT >= 26 && manager.isRequestPinAppWidgetSupported)
      result.putString("manufacturer", Build.MANUFACTURER)
      result.putString("brand", Build.BRAND)
      result.putInt("sdkInt", Build.VERSION.SDK_INT)
      result.putBoolean("isHyperOs", isXiaomiFamily)
      result.putString("hyperOsVersion", hyperVersion.ifEmpty { miuiVersion })
      promise.resolve(result)
    } catch (error: Exception) { promise.reject("WIDGET_STATUS", error) }
  }

  @ReactMethod
  fun openPermissions(promise: Promise) {
    try {
      val intent = Intent("miui.intent.action.APP_PERM_EDITOR")
        .setPackage("com.miui.securitycenter").putExtra("extra_pkgname", context.packageName)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try { context.startActivity(intent) } catch (_: Exception) {
        context.startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
          android.net.Uri.parse("package:${context.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
      promise.resolve(null)
    } catch (error: Exception) { promise.reject("WIDGET_SETTINGS", error) }
  }

  @ReactMethod
  fun sync(payload: String, promise: Promise) {
    try {
      val incoming = JSONObject(payload) // Reject invalid JSON before replacing the saved schedule.
      val prefs = context.getSharedPreferences(CourseWidgetEngine.PREFS, Context.MODE_PRIVATE)
      // Preserve previously selected style/mode when an older 4-arg caller omits them.
      val prevRaw = prefs.getString("payload", null)
      if (prevRaw != null) {
        val prev = try { JSONObject(prevRaw) } catch (_: Exception) { null }
        if (prev != null) {
          if (!incoming.has("style") && prev.has("style")) incoming.put("style", prev.optString("style"))
          if (!incoming.has("mode") && prev.has("mode")) incoming.put("mode", prev.optString("mode"))
        }
      }
      if (!prefs.edit().putString("payload", incoming.toString()).commit()) {
        throw IllegalStateException("Could not save widget data")
      }
      CourseWidgetEngine.refresh(context)
      LiveClassNotificationEngine.refresh(context)
      promise.resolve(null)
    } catch (error: Exception) { promise.reject("WIDGET_SYNC", error) }
  }

  @ReactMethod
  fun syncLiveNotification(payload: String, promise: Promise) {
    try {
      val incoming = JSONObject(payload)
      val prefs = context.getSharedPreferences(CourseWidgetEngine.PREFS, Context.MODE_PRIVATE)
      if (!prefs.edit().putString("live_notification", incoming.toString()).commit()) {
        throw IllegalStateException("Could not save live notification data")
      }
      LiveClassNotificationEngine.refresh(context)
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject("LIVE_NOTIFICATION_SYNC", error)
    }
  }

  @ReactMethod
  fun pin(shape: String, promise: Promise) {
    try {
      val manager = AppWidgetManager.getInstance(context)
      val provider = when (shape) {
        "square" -> SquareCourseWidget::class.java
        "rectangle" -> RectangleCourseWidget::class.java
        "large" -> LargeCourseWidget::class.java
        else -> throw IllegalArgumentException("Unknown widget shape")
      }
      if (Build.VERSION.SDK_INT >= 26 && manager.isRequestPinAppWidgetSupported) {
        val component = ComponentName(context, provider)
        if (manager.installedProviders.none { it.provider == component }) {
          throw IllegalStateException("系统未注册此小组件，请安装完整新版 APK 后重新打开应用")
        }
        val preview = CourseWidgetEngine.buildPreview(context, provider)
        val extras = Bundle().apply {
          putParcelable(AppWidgetManager.EXTRA_APPWIDGET_PREVIEW, preview)
        }
        promise.resolve(manager.requestPinAppWidget(component, extras, null))
      } else promise.resolve(false)
    } catch (error: Exception) { promise.reject("WIDGET_PIN", error) }
  }
}

open class CourseWidgetProvider : AppWidgetProvider() {
  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    if (intent.action == "miui.appwidget.action.APPWIDGET_UPDATE") {
      CourseWidgetEngine.refresh(context)
    }
  }
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = CourseWidgetEngine.refresh(context)
  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) = CourseWidgetEngine.refresh(context)
  override fun onDeleted(context: Context, ids: IntArray) = CourseWidgetEngine.refresh(context)
  override fun onDisabled(context: Context) = CourseWidgetEngine.refresh(context)
}
class SquareCourseWidget : CourseWidgetProvider()
class RectangleCourseWidget : CourseWidgetProvider()
class LargeCourseWidget : CourseWidgetProvider()

class CourseWidgetRefreshReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val action = intent.action.orEmpty()
    when (action) {
      "${context.packageName}.LIVE_CLASS_REFRESH" -> LiveClassNotificationEngine.refresh(context)
      "${context.packageName}.COURSE_WIDGET_REFRESH" -> CourseWidgetEngine.refresh(context)
      else -> {
        CourseWidgetEngine.refresh(context)
        LiveClassNotificationEngine.refresh(context)
        CourseTimeEventBridge.emitSystemTimeChanged(action)
      }
    }
  }
}

/** No JS process is required: recompute the full recurrence in the current timezone. */
object CourseWidgetEngine {
  const val PREFS = "dark-study-course-widget"
  /** 顶部单行标题栏 + 上下留白占用的高度（dp） */
  private const val CHROME_HEIGHT = 40
  private const val WIDE_BASE_ROW_HEIGHT = 50
  private const val WIDE_MIN_ROW_HEIGHT = 48
  private const val COMPACT_BASE_ROW_HEIGHT = 47
  private const val COMPACT_MIN_ROW_HEIGHT = 46
  internal data class Lesson(
    val courseId: String,
    val week: Int,
    val weekday: Int,
    val name: String,
    val room: String,
    val start: Long,
    val end: Long,
    val time: String,
    val color: String,
  )
  private val providers = listOf(SquareCourseWidget::class.java, RectangleCourseWidget::class.java, LargeCourseWidget::class.java)
  private val validCourseColors = setOf("sky", "violet", "emerald", "amber", "rose", "cyan")

  private fun badgeTextColor(colorKey: String, dark: Boolean, fallback: Int): Int {
    if (dark) return fallback
    return when (colorKey) {
      "sky" -> Color.parseColor("#0284C7")
      "violet" -> Color.parseColor("#7C3AED")
      "emerald" -> Color.parseColor("#059669")
      "amber" -> Color.parseColor("#B45309")
      "rose" -> Color.parseColor("#E11D48")
      "cyan" -> Color.parseColor("#0891B2")
      else -> fallback
    }
  }

  private fun parseDate(value: String): Calendar? {
    if (!Regex("\\d{4}-\\d{2}-\\d{2}").matches(value)) return null
    val format = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { isLenient = false }
    val date = try { format.parse(value) } catch (_: Exception) { null } ?: return null
    return Calendar.getInstance().apply { time = date }
  }

  private fun minutes(value: String): Int? {
    val match = Regex("^(\\d{1,2}):(\\d{2})$").matchEntire(value) ?: return null
    val hour = match.groupValues[1].toInt()
    val minute = match.groupValues[2].toInt()
    return if (hour in 0..23 && minute in 0..59) hour * 60 + minute else null
  }

  private fun nonBlank(obj: JSONObject?, key: String): String? {
    if (obj == null || obj.isNull(key)) return null
    return obj.optString(key, "").trim().takeIf { it.isNotEmpty() }
  }

  private fun sameDay(aMs: Long, bMs: Long): Boolean {
    val a = Calendar.getInstance().apply { timeInMillis = aMs }
    val b = Calendar.getInstance().apply { timeInMillis = bMs }
    return a.get(Calendar.YEAR) == b.get(Calendar.YEAR) &&
      a.get(Calendar.DAY_OF_YEAR) == b.get(Calendar.DAY_OF_YEAR)
  }

  private fun weekdayShort(weekday: Int): String = when (weekday) {
    1 -> "周一"
    2 -> "周二"
    3 -> "周三"
    4 -> "周四"
    5 -> "周五"
    6 -> "周六"
    7 -> "周日"
    else -> "周日"
  }

  private fun activeWeek(schedule: JSONObject?, now: Long): Int? {
    if (schedule == null) return null
    val monday = parseDate(schedule.optString("startDate")) ?: return null
    monday.add(Calendar.DAY_OF_MONTH, -((monday.get(Calendar.DAY_OF_WEEK) + 5) % 7))
    val today = Calendar.getInstance().apply { timeInMillis = now }
    val days = daysBetween(monday, today)
    val week = Math.floor(days.toDouble() / 7.0).toInt() + 1
    val total = schedule.optInt("totalWeeks", 0)
    return if (week in 1..total) week else null
  }

  private fun expandLessons(schedule: JSONObject?, now: Long?, targetWeek: Int?): List<Lesson> {
    if (schedule == null) return emptyList()
    val startDate = schedule.optString("startDate")
    val endDate = schedule.optString("endDate")
    val monday = parseDate(startDate) ?: return emptyList()
    monday.add(Calendar.DAY_OF_MONTH, -((monday.get(Calendar.DAY_OF_WEEK) + 5) % 7))
    val periods = schedule.optJSONArray("periods") ?: return emptyList()
    val courses = schedule.optJSONArray("courses") ?: return emptyList()
    val lookup = mutableMapOf<Int, JSONObject>()
    for (i in 0 until periods.length()) {
      val period = periods.optJSONObject(i) ?: continue
      lookup[period.optInt("index")] = period
    }
    val result = mutableListOf<Lesson>()
    val dateFormat = SimpleDateFormat("yyyy-MM-dd", Locale.US)
    for (i in 0 until courses.length()) {
      val course = courses.optJSONObject(i) ?: continue
      val weekday = course.optInt("weekday")
      if (weekday !in 1..7) continue
      val from = nonBlank(course, "startTime") ?: nonBlank(lookup[course.optInt("startPeriod")], "startTime") ?: continue
      val to = nonBlank(course, "endTime") ?: nonBlank(lookup[course.optInt("endPeriod")], "endTime") ?: continue
      val startMinutes = minutes(from) ?: continue
      val endMinutes = minutes(to) ?: continue
      if (endMinutes <= startMinutes) continue
      val weeks = course.optJSONArray("weeks") ?: continue
      val courseId = nonBlank(course, "id") ?: ""
      val seen = mutableSetOf<Int>()
      for (j in 0 until weeks.length()) {
        val rawWeek = weeks.optDouble(j, Double.NaN)
        val week = rawWeek.toInt()
        if (rawWeek != week.toDouble() || week !in 1..schedule.optInt("totalWeeks") || !seen.add(week)) continue
        if (targetWeek != null && week != targetWeek) continue
        val day = (monday.clone() as Calendar).apply { add(Calendar.DAY_OF_MONTH, (week - 1) * 7 + weekday - 1) }
        val iso = dateFormat.format(day.time)
        if (iso < startDate || iso > endDate) continue
        val start = (day.clone() as Calendar).apply {
          set(Calendar.HOUR_OF_DAY, startMinutes / 60); set(Calendar.MINUTE, startMinutes % 60)
          set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
        }.timeInMillis
        val end = (day.clone() as Calendar).apply {
          set(Calendar.HOUR_OF_DAY, endMinutes / 60); set(Calendar.MINUTE, endMinutes % 60)
          set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
        }.timeInMillis
        if (now == null || end > now) {
          result.add(
            Lesson(
              courseId = courseId,
              week = week,
              weekday = weekday,
              name = course.optString("name"),
              room = course.optString("classroom"),
              start = start,
              end = end,
              time = "$from–$to",
              color = course.optString("color", "sky"),
            ),
          )
        }
      }
    }
    return result
  }

  private fun lessons(schedule: JSONObject?, now: Long): List<Lesson> =
    expandLessons(schedule, now, null).sortedWith(compareBy<Lesson> { it.start }.thenBy { it.name })

  internal fun expandLessonsPublic(schedule: JSONObject?, now: Long): List<Lesson> =
    expandLessons(schedule, now, null).sortedWith(
      compareBy<Lesson> { it.start }.thenBy { it.end }.thenBy { it.name },
    )

  internal fun readSchedule(context: Context): JSONObject? =
    readPayload(context).optJSONObject("schedule")

  internal fun courseClickIntentPublic(context: Context, lesson: Lesson, requestCode: Int): PendingIntent =
    courseClickIntent(context, lesson, requestCode)

  private fun weekLessons(schedule: JSONObject?, now: Long): List<Lesson> {
    val week = activeWeek(schedule, now) ?: return emptyList()
    return expandLessons(schedule, null, week).sortedWith(
      compareBy<Lesson> { it.weekday }.thenBy { it.start }.thenBy { it.name },
    )
  }

  private fun courseClickIntent(context: Context, lesson: Lesson, requestCode: Int): PendingIntent {
    val uri = if (lesson.courseId.isNotBlank()) {
      Uri.parse("dark-study://?courseId=${Uri.encode(lesson.courseId)}&week=${lesson.week}")
    } else {
      Uri.parse("dark-study:///")
    }
    val intent = Intent(Intent.ACTION_VIEW, uri).apply {
      setPackage(context.packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
    return PendingIntent.getActivity(
      context,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun dayLabel(start: Long, now: Long): String {
    val format = SimpleDateFormat("yyyy-MM-dd", Locale.US)
    val date = Calendar.getInstance().apply { timeInMillis = start }
    val today = Calendar.getInstance().apply { timeInMillis = now }
    if (format.format(date.time) == format.format(today.time)) return "今天"
    today.add(Calendar.DAY_OF_MONTH, 1)
    if (format.format(date.time) == format.format(today.time)) return "明天"
    return "${date.get(Calendar.MONTH) + 1}/${date.get(Calendar.DAY_OF_MONTH)} 周${"日一二三四五六"[date.get(Calendar.DAY_OF_WEEK) - 1]}"
  }

  /** 右上角日期与周次：宽卡显示 11.25 第11周，窄卡显示 11.25（星期独立高亮显示） */
  private fun dateAndWeekText(schedule: JSONObject?, now: Long, wide: Boolean): Pair<String, String> {
    val today = Calendar.getInstance().apply { timeInMillis = now }
    val weekday = "周${"日一二三四五六"[today.get(Calendar.DAY_OF_WEEK) - 1]}"
    val dateLabel = "${today.get(Calendar.MONTH) + 1}.${today.get(Calendar.DAY_OF_MONTH)}"
    if (schedule == null || !wide) return dateLabel to weekday
    val monday = parseDate(schedule.optString("startDate")) ?: return dateLabel to weekday
    monday.add(Calendar.DAY_OF_MONTH, -((monday.get(Calendar.DAY_OF_WEEK) + 5) % 7))
    val days = daysBetween(monday, today)
    val week = Math.floor(days.toDouble() / 7.0).toInt() + 1
    val total = schedule.optInt("totalWeeks", 0)
    val left = if (week in 1..total) "$dateLabel 第${week}周" else dateLabel
    return left to weekday
  }

  /** 用 UTC 午夜计算天数差，避免夏令时导致 23/25 小时的日子算错周次 */
  private fun daysBetween(from: Calendar, to: Calendar): Long {
    val a = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
      clear(); set(from.get(Calendar.YEAR), from.get(Calendar.MONTH), from.get(Calendar.DAY_OF_MONTH))
    }
    val b = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
      clear(); set(to.get(Calendar.YEAR), to.get(Calendar.MONTH), to.get(Calendar.DAY_OF_MONTH))
    }
    return (b.timeInMillis - a.timeInMillis) / 86400000L
  }

  private fun colorResource(context: Context, name: String, fallback: Int): Int {
    val id = context.resources.getIdentifier(name, "color", context.packageName)
    return if (id != 0) ContextCompat.getColor(context, id) else fallback
  }

  private fun drawableResource(context: Context, name: String, fallback: Int): Int {
    val id = context.resources.getIdentifier(name, "drawable", context.packageName)
    return if (id != 0) id else fallback
  }

  private fun styledDrawable(context: Context, primaryName: String, legacyName: String, fallback: Int): Int {
    val primaryId = context.resources.getIdentifier(primaryName, "drawable", context.packageName)
    if (primaryId != 0) return primaryId
    val legacyId = context.resources.getIdentifier(legacyName, "drawable", context.packageName)
    return if (legacyId != 0) legacyId else fallback
  }

  private fun configureBarStyle(row: RemoteViews, surfaceStyle: String, compact: Boolean) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
    when (surfaceStyle) {
      "prism" -> row.setViewLayoutWidth(R.id.widget_course_bar, if (compact) 2.5f else 3f, TypedValue.COMPLEX_UNIT_DIP)
      "glass" -> {
        row.setViewLayoutWidth(R.id.widget_course_bar, if (compact) 5f else 6f, TypedValue.COMPLEX_UNIT_DIP)
        row.setViewLayoutHeight(R.id.widget_course_bar, if (compact) 14f else 16f, TypedValue.COMPLEX_UNIT_DIP)
      }
      "frosted" -> row.setViewLayoutWidth(R.id.widget_course_bar, if (compact) 4.5f else 5f, TypedValue.COMPLEX_UNIT_DIP)
    }
  }

  private fun configureProgress(
    row: RemoteViews,
    ongoing: Boolean,
    start: Long,
    end: Long,
    now: Long,
    accentColor: Int,
    solidRow: Boolean,
  ) {
    if (ongoing && end > start && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val pct = (((now - start) * 100L) / (end - start)).toInt().coerceIn(0, 100)
      val tint = if (solidRow) Color.WHITE else accentColor
      row.setViewVisibility(R.id.widget_course_progress, View.VISIBLE)
      row.setProgressBar(R.id.widget_course_progress, 100, pct, false)
      row.setColorStateList(R.id.widget_course_progress, "setProgressTintList", ColorStateList.valueOf(tint))
      row.setColorStateList(
        R.id.widget_course_progress,
        "setProgressBackgroundTintList",
        ColorStateList.valueOf(withAlpha(tint, 0x40)),
      )
    } else {
      row.setViewVisibility(R.id.widget_course_progress, View.GONE)
    }
  }

  private fun courseColor(colorPalette: JSONObject?, name: String): Int {
    val hex = colorPalette?.optString(name)?.takeIf { Regex("#[0-9a-fA-F]{6}").matches(it) } ?: "#38BDF8"
    return try { Color.parseColor(hex) } catch (_: Exception) { Color.parseColor("#38BDF8") }
  }

  private fun safeColorKey(raw: String): String = if (raw in validCourseColors) raw else "sky"

  private fun readPayload(context: Context): JSONObject {
    val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("payload", "{}") ?: "{}"
    return try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
  }

  fun buildPreview(context: Context, provider: Class<out CourseWidgetProvider>): RemoteViews {
    val payload = readPayload(context)
    val now = System.currentTimeMillis()
    val width = if (provider == SquareCourseWidget::class.java) 140 else 280
    val height = if (provider == LargeCourseWidget::class.java) 280 else 140
    return renderWidget(context, payload, provider, width, height, now, 0)
  }

  private fun safeParseColor(hex: String?, fallback: Int): Int {
    if (hex.isNullOrBlank()) return fallback
    return try {
      Color.parseColor(hex)
    } catch (_: Exception) {
      fallback
    }
  }

  private fun withAlpha(color: Int, alpha: Int): Int =
    Color.argb(alpha.coerceIn(0, 255), Color.red(color), Color.green(color), Color.blue(color))

  private fun normalizeSurfaceStyle(raw: String): String = when (raw) {
    "porcelain" -> "frosted"
    "tinted" -> "prism"
    "prism", "glass", "frosted", "flat" -> raw
    else -> "prism"
  }

  private fun buildThemeBgBitmap(
    context: Context,
    themeColors: JSONObject,
    style: String,
    dark: Boolean,
    brand: Int,
  ): Bitmap {
    val density = context.resources.displayMetrics.density.coerceAtLeast(1f)
    val w = 360
    val h = 240
    val radiusPx = (24f * density).coerceAtMost(w / 4f)
    val strokePx = (1f * density).coerceAtLeast(1f).toInt()

    val bgDark = safeParseColor(themeColors.optString("bgDark"), Color.parseColor("#162030"))
    val bgDarkEnd = safeParseColor(themeColors.optString("bgDarkEnd"), Color.parseColor("#111826"))
    val borderDark = safeParseColor(themeColors.optString("borderDark"), Color.parseColor("#3A88B8"))
    val bgLight = safeParseColor(themeColors.optString("bgLight"), Color.parseColor("#E3F4FF"))
    val bgLightEnd = safeParseColor(themeColors.optString("bgLightEnd"), Color.parseColor("#CDEAFE"))
    val borderLight = safeParseColor(themeColors.optString("borderLight"), Color.parseColor("#93D2F7"))
    val porcelainDark = safeParseColor(themeColors.optString("porcelainDark"), bgDark)
    val porcelainLight = safeParseColor(themeColors.optString("porcelainLight"), bgLight)
    val porcelainLightEnd = safeParseColor(themeColors.optString("porcelainLightEnd"), bgLightEnd)

    val (startColor, endColor, strokeColor) = when (style) {
      "prism" -> if (dark) {
        Triple(withAlpha(porcelainDark, 0xB8), withAlpha(bgDark, 0xC7), Color.parseColor("#3DFFFFFF"))
      } else {
        Triple(Color.parseColor("#ADFFFFFF"), withAlpha(porcelainLight, 0xBD), Color.parseColor("#E0FFFFFF"))
      }
      "glass" -> if (dark) {
        Triple(withAlpha(bgDark, 0xAD), withAlpha(bgDarkEnd, 0xC7), withAlpha(borderDark, 0xB8))
      } else {
        Triple(withAlpha(bgLight, 0xC2), withAlpha(bgLightEnd, 0xD1), Color.parseColor("#EBFFFFFF"))
      }
      "frosted" -> if (dark) {
        Triple(withAlpha(porcelainDark, 0xEB), withAlpha(bgDark, 0xF0), withAlpha(borderDark, 0x7A))
      } else {
        Triple(withAlpha(porcelainLight, 0xEB), withAlpha(porcelainLightEnd, 0xF0), withAlpha(borderLight, 0x9E))
      }
      else -> if (dark) {
        Triple(bgDark, bgDarkEnd, borderDark)
      } else {
        Triple(bgLight, bgLightEnd, borderLight)
      }
    }

    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bmp)
    val base = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(startColor, endColor)).apply {
      shape = GradientDrawable.RECTANGLE
      cornerRadius = radiusPx
      setStroke(strokePx, strokeColor)
      setBounds(0, 0, w, h)
    }
    base.draw(canvas)

    if (style == "glass") {
      val sheenStart = Color.parseColor(if (dark) "#29FFFFFF" else "#85FFFFFF")
      val sheenEnd = Color.parseColor(if (dark) "#0AFFFFFF" else "#22FFFFFF")
      GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(sheenStart, sheenEnd)).apply {
        shape = GradientDrawable.RECTANGLE
        cornerRadius = radiusPx
        setStroke(strokePx, strokeColor)
        setBounds(0, 0, w, h)
      }.draw(canvas)
    }
    if (style != "flat") {
      val glowAlpha = when (style) {
        "glass" -> if (dark) 0x33 else 0x40
        "prism" -> if (dark) 0x29 else 0x33
        else -> if (dark) 0x1A else 0x1F
      }
      val glowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        shader = RadialGradient(
          w * 0.92f,
          h * 0.04f,
          w * 0.55f,
          withAlpha(brand, glowAlpha),
          Color.TRANSPARENT,
          Shader.TileMode.CLAMP,
        )
      }
      canvas.drawRoundRect(RectF(0f, 0f, w.toFloat(), h.toFloat()), radiusPx, radiusPx, glowPaint)
    }
    return bmp
  }

  private fun renderWidget(
    context: Context,
    payload: JSONObject,
    provider: Class<out CourseWidgetProvider>,
    width: Int,
    height: Int,
    now: Long,
    appWidgetId: Int = 0,
  ): RemoteViews {
    val schedule = payload.optJSONObject("schedule")
    val upcoming = lessons(schedule, now)
    val count = payload.optInt("count", 3).coerceIn(1, 5)
    val themePref = payload.optString("theme", "system")
    val dark = when (themePref) {
      "light" -> false
      "dark" -> true
      else -> (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    }
    val accent = payload.optString("accent", "theme").takeIf { Regex("[a-z]+").matches(it) } ?: "default"
    val surfaceStyle = normalizeSurfaceStyle(payload.optString("style", "prism"))
    val displayMode = payload.optString("mode", "upcoming").takeIf { it in setOf("upcoming", "today", "week") } ?: "upcoming"
    val mode = if (dark) "dark" else "light"
    val ink = Color.parseColor(if (dark) "#F8FAFC" else "#172033")
    val muted = Color.parseColor(if (dark) "#9EB0C9" else "#64748B")
    val kaomojiColor = Color.parseColor(if (dark) "#94A3B8" else "#7B879B")
    val themeColors = payload.optJSONObject("themeColors")
    val useDynamicTheme = accent == "theme" && themeColors != null
    val brandFallback = Color.parseColor(if (dark) "#7DD3FC" else "#0284C7")
    val brand = if (useDynamicTheme) {
      safeParseColor(themeColors?.optString(if (dark) "brandDark" else "brandLight"), brandFallback)
    } else {
      colorResource(context, "course_widget_brand_${accent}_$mode", brandFallback)
    }
    val background = drawableResource(
      context,
      "course_widget_bg_${accent}_${surfaceStyle}_$mode",
      drawableResource(context, "course_widget_bg_${accent}_$mode", if (dark) R.drawable.course_widget_dark else R.drawable.course_widget_light),
    )
    val colorPalette = payload.optJSONObject("colorPalette")
    val compact = if (width > 0) width < 190 else provider == SquareCourseWidget::class.java
    val (metaDate, metaWeekday) = dateAndWeekText(schedule, now, !compact)

    val view = RemoteViews(context.packageName, R.layout.course_widget)
    if (useDynamicTheme && themeColors != null) {
      view.setInt(android.R.id.background, "setBackgroundResource", android.R.color.transparent)
      view.setViewVisibility(R.id.widget_dynamic_bg, View.VISIBLE)
      view.setImageViewBitmap(R.id.widget_dynamic_bg, buildThemeBgBitmap(context, themeColors, surfaceStyle, dark, brand))
    } else {
      view.setViewVisibility(R.id.widget_dynamic_bg, View.GONE)
      view.setInt(android.R.id.background, "setBackgroundResource", background)
    }
    view.setTextColor(R.id.widget_title, ink)
    view.setTextColor(R.id.widget_meta, muted)
    view.setTextColor(R.id.widget_weekday, brand)
    view.setTextColor(R.id.widget_brand, brand)
    view.setTextViewText(R.id.widget_title, nonBlank(schedule, "name") ?: "桌面课表")
    view.setTextViewText(R.id.widget_meta, metaDate)
    view.setTextViewText(R.id.widget_weekday, metaWeekday)
    view.setViewVisibility(R.id.widget_meta, if (compact && width in 1..125) View.GONE else View.VISIBLE)
    view.removeAllViews(R.id.widget_courses)

    val weekMode = displayMode == "week"
    val todayOnly = upcoming.filter { sameDay(it.start, now) }
    val sourceList = if (displayMode == "today") todayOnly else upcoming
    val weekDayGroups = if (weekMode) {
      val allWeek = weekLessons(schedule, now)
      (1..7).mapNotNull { wd ->
        val dayItems = allWeek.filter { it.weekday == wd }
        if (dayItems.isEmpty()) null else wd to dayItems
      }
    } else {
      emptyList()
    }
    val defaultCapacity = if (provider == LargeCourseWidget::class.java) 5 else 2
    val available = if (height > 0) height - CHROME_HEIGHT else 0
    val baseRowHeight = if (compact) COMPACT_BASE_ROW_HEIGHT else WIDE_BASE_ROW_HEIGHT
    val minRowHeight = if (compact) COMPACT_MIN_ROW_HEIGHT else WIDE_MIN_ROW_HEIGHT
    val rowMin = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) minRowHeight else baseRowHeight
    val maxSlots = if (weekMode) 7 else 5
    val capacity = if (available > 0) (available / rowMin).coerceIn(1, maxSlots) else defaultCapacity
    val visible = if (weekMode) emptyList() else sourceList.take(minOf(count, capacity))
    val visibleWeekDays = if (weekMode) weekDayGroups.take(capacity) else emptyList()
    val rowCount = if (weekMode) visibleWeekDays.size else visible.size

    val stretch = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && available > 0 && rowCount > 0
    val rawSlotHeight = if (stretch) available.toFloat() / rowCount else baseRowHeight.toFloat()
    val rowCardHeight = if (compact) {
      (rawSlotHeight - 4f).coerceIn(42f, 64f)
    } else {
      (rawSlotHeight - 4f).coerceIn(44f, 74f)
    }
    val textScale = (rowCardHeight / 46f).coerceIn(0.96f, 1.15f)
    val providerSlot = when (provider) {
      SquareCourseWidget::class.java -> 1
      RectangleCourseWidget::class.java -> 2
      else -> 3
    }
    val rowRequestBase = 7500 + ((appWidgetId and 0x0FFF) * 32) + providerSlot * 8

    view.setTextViewTextSize(R.id.widget_title, TypedValue.COMPLEX_UNIT_SP, if (compact) 12f else 13.5f)
    view.setTextViewTextSize(R.id.widget_meta, TypedValue.COMPLEX_UNIT_SP, if (compact) 10f else 11f)
    view.setTextViewTextSize(R.id.widget_weekday, TypedValue.COMPLEX_UNIT_SP, if (compact) 10.5f else 11f)

    if (weekMode) {
      for ((index, pair) in visibleWeekDays.withIndex()) {
        val (weekday, dayLessons) = pair
        val primary = dayLessons.firstOrNull { it.start <= now && it.end > now }
          ?: dayLessons.firstOrNull { it.end > now }
          ?: dayLessons.first()
        val colorKey = safeColorKey(primary.color)
        val accentColor = courseColor(colorPalette, colorKey)
        val readableAccent = badgeTextColor(colorKey, dark, accentColor)
        val ongoing = primary.start <= now && primary.end > now
        val isTodayRow = sameDay(primary.start, now)
        val isNextHighlight = ongoing || isTodayRow
        val state = if (isNextHighlight) "active" else "normal"
        val solidRow = surfaceStyle == "flat" && isNextHighlight
        val itemDrawable = styledDrawable(
          context,
          "course_widget_item_${colorKey}_${surfaceStyle}_${state}_$mode",
          "course_widget_item_${colorKey}_${if (isNextHighlight) "active_" else ""}$mode",
          if (dark) R.drawable.course_widget_item_sky_dark else R.drawable.course_widget_item_sky_light,
        )
        val barDrawable = if (solidRow) {
          R.drawable.course_widget_bar_onsolid
        } else {
          styledDrawable(
            context,
            "course_widget_bar_${colorKey}_$surfaceStyle",
            "course_widget_bar_$colorKey",
            R.drawable.course_widget_bar_sky,
          )
        }
        val rowInk = if (solidRow) Color.WHITE else ink
        val rowMuted = if (solidRow) Color.parseColor("#F2FFFFFF") else muted
        val rowDot = if (solidRow) Color.parseColor("#F2FFFFFF") else accentColor
        val dayTag = weekdayShort(weekday)
        val joinedNames = dayLessons.joinToString(" / ") { it.name }
        val firstStart = dayLessons.first().time.substringBefore("–")
        val lastEnd = (dayLessons.maxByOrNull { it.end } ?: dayLessons.last()).time.substringAfter("–")
        val remain = if (ongoing) ((primary.end - now + 59_999L) / 60_000L).coerceAtLeast(1L) else 0L
        val clickIntent = courseClickIntent(context, primary, rowRequestBase + index)

        if (compact) {
          val row = RemoteViews(context.packageName, R.layout.course_widget_row_compact)
          row.setInt(R.id.widget_course_row, "setBackgroundResource", itemDrawable)
          row.setInt(R.id.widget_course_bar, "setBackgroundResource", barDrawable)
          configureBarStyle(row, surfaceStyle, true)
          row.setTextViewText(R.id.widget_course_name, "$dayTag · $joinedNames")
          val roomLabel = primary.room.ifBlank { "教室待定" }
          val compactSub = when {
            ongoing && dayLessons.size == 1 -> "还剩${remain}分 · $roomLabel"
            ongoing -> "上课中 · $roomLabel"
            dayLessons.size == 1 -> "$firstStart · $roomLabel"
            else -> "$firstStart · 共${dayLessons.size}节"
          }
          row.setTextViewText(R.id.widget_course_time, compactSub)
          row.setTextColor(R.id.widget_course_name, rowInk)
          row.setTextColor(
            R.id.widget_course_time,
            if (solidRow) Color.WHITE else if (ongoing || isTodayRow) readableAccent else muted,
          )
          configureProgress(row, ongoing, primary.start, primary.end, now, accentColor, solidRow)
          row.setOnClickPendingIntent(R.id.widget_course_row, clickIntent)
          if (stretch && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            row.setViewLayoutHeight(R.id.widget_course_row, rowCardHeight, TypedValue.COMPLEX_UNIT_DIP)
            row.setTextViewTextSize(R.id.widget_course_name, TypedValue.COMPLEX_UNIT_SP, (11.5f * textScale).coerceIn(11f, 13.5f))
            row.setTextViewTextSize(R.id.widget_course_time, TypedValue.COMPLEX_UNIT_SP, (9.5f * textScale).coerceIn(9f, 11f))
          }
          view.addView(R.id.widget_courses, row)
        } else {
          val row = RemoteViews(context.packageName, R.layout.course_widget_row)
          row.setInt(R.id.widget_course_row, "setBackgroundResource", itemDrawable)
          row.setInt(R.id.widget_course_bar, "setBackgroundResource", barDrawable)
          configureBarStyle(row, surfaceStyle, false)
          row.setTextViewText(
            R.id.widget_course_name,
            if (dayLessons.size == 1) primary.name else "$dayTag · $joinedNames",
          )
          row.setTextViewText(
            R.id.widget_course_time,
            if (dayLessons.size == 1) "$dayTag ${primary.time}" else "$firstStart–$lastEnd",
          )
          row.setTextViewText(
            R.id.widget_course_room,
            if (dayLessons.size == 1) primary.room.ifBlank { "教室待定" } else primary.room.ifBlank { "共 ${dayLessons.size} 门课" },
          )
          row.setTextColor(R.id.widget_course_name, rowInk)
          row.setTextColor(R.id.widget_course_time, rowMuted)
          row.setTextColor(R.id.widget_course_room, rowMuted)
          row.setTextColor(R.id.widget_course_dot, rowDot)

          val badgeText = when {
            ongoing && dayLessons.size == 1 -> "还剩${remain}分"
            ongoing -> "上课中"
            isTodayRow && dayLessons.size > 1 -> "今天 · ${dayLessons.size}节"
            isTodayRow -> "今天"
            dayLessons.size > 1 -> "${dayLessons.size}节"
            else -> dayTag
          }
          row.setTextViewText(R.id.widget_course_badge, badgeText)
          if (solidRow) {
            row.setInt(R.id.widget_course_badge, "setBackgroundResource", R.drawable.course_widget_badge_onsolid)
            row.setTextColor(R.id.widget_course_badge, Color.WHITE)
          } else if (ongoing) {
            val solidBadge = styledDrawable(
              context,
              "course_widget_badge_${colorKey}_solid",
              "course_widget_bar_$colorKey",
              R.drawable.course_widget_bar_sky,
            )
            row.setInt(R.id.widget_course_badge, "setBackgroundResource", solidBadge)
            row.setTextColor(R.id.widget_course_badge, Color.WHITE)
          } else {
            val badgeDrawable = styledDrawable(
              context,
              "course_widget_badge_${colorKey}_${surfaceStyle}_$mode",
              "course_widget_badge_${colorKey}_$mode",
              if (dark) R.drawable.course_widget_badge_sky_dark else R.drawable.course_widget_badge_sky_light,
            )
            row.setInt(R.id.widget_course_badge, "setBackgroundResource", badgeDrawable)
            row.setTextColor(R.id.widget_course_badge, readableAccent)
          }
          configureProgress(row, ongoing, primary.start, primary.end, now, accentColor, solidRow)
          row.setOnClickPendingIntent(R.id.widget_course_row, clickIntent)

          if (stretch && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            row.setViewLayoutHeight(R.id.widget_course_row, rowCardHeight, TypedValue.COMPLEX_UNIT_DIP)
            row.setTextViewTextSize(R.id.widget_course_name, TypedValue.COMPLEX_UNIT_SP, (12.5f * textScale).coerceIn(12f, 15.5f))
            row.setTextViewTextSize(R.id.widget_course_time, TypedValue.COMPLEX_UNIT_SP, (10f * textScale).coerceIn(9.5f, 12f))
            row.setTextViewTextSize(R.id.widget_course_room, TypedValue.COMPLEX_UNIT_SP, (10f * textScale).coerceIn(9.5f, 12f))
            row.setTextViewTextSize(R.id.widget_course_badge, TypedValue.COMPLEX_UNIT_SP, (9f * textScale).coerceIn(8.5f, 10.5f))
          }
          view.addView(R.id.widget_courses, row)
        }
      }
    } else {
      for ((index, lesson) in visible.withIndex()) {
        val colorKey = safeColorKey(lesson.color)
        val accentColor = courseColor(colorPalette, colorKey)
        val readableAccent = badgeTextColor(colorKey, dark, accentColor)
        val ongoing = lesson.start <= now && lesson.end > now
        val isNextHighlight = index == 0 && (ongoing || sameDay(lesson.start, now))
        val state = if (isNextHighlight) "active" else "normal"
        val solidRow = surfaceStyle == "flat" && isNextHighlight
        val itemDrawable = styledDrawable(
          context,
          "course_widget_item_${colorKey}_${surfaceStyle}_${state}_$mode",
          "course_widget_item_${colorKey}_${if (isNextHighlight) "active_" else ""}$mode",
          if (dark) R.drawable.course_widget_item_sky_dark else R.drawable.course_widget_item_sky_light,
        )
        val barDrawable = if (solidRow) {
          R.drawable.course_widget_bar_onsolid
        } else {
          styledDrawable(
            context,
            "course_widget_bar_${colorKey}_$surfaceStyle",
            "course_widget_bar_$colorKey",
            R.drawable.course_widget_bar_sky,
          )
        }
        val rowInk = if (solidRow) Color.WHITE else ink
        val rowMuted = if (solidRow) Color.parseColor("#F2FFFFFF") else muted
        val rowDot = if (solidRow) Color.parseColor("#F2FFFFFF") else accentColor
        val remain = if (ongoing) ((lesson.end - now + 59_999L) / 60_000L).coerceAtLeast(1L) else 0L
        val clickIntent = courseClickIntent(context, lesson, rowRequestBase + index)

        if (compact) {
          val row = RemoteViews(context.packageName, R.layout.course_widget_row_compact)
          row.setInt(R.id.widget_course_row, "setBackgroundResource", itemDrawable)
          row.setInt(R.id.widget_course_bar, "setBackgroundResource", barDrawable)
          configureBarStyle(row, surfaceStyle, true)
          row.setTextViewText(R.id.widget_course_name, lesson.name)
          val startClock = lesson.time.substringBefore("–")
          val roomLabel = lesson.room.ifBlank { "教室待定" }
          val compactSub = if (ongoing) {
            "还剩${remain}分 · $roomLabel"
          } else if (sameDay(lesson.start, now)) {
            "$startClock · $roomLabel"
          } else {
            "${dayLabel(lesson.start, now)} $startClock"
          }
          row.setTextViewText(R.id.widget_course_time, compactSub)
          row.setTextColor(R.id.widget_course_name, rowInk)
          row.setTextColor(
            R.id.widget_course_time,
            if (solidRow) Color.WHITE else if (ongoing) readableAccent else muted,
          )
          configureProgress(row, ongoing, lesson.start, lesson.end, now, accentColor, solidRow)
          row.setOnClickPendingIntent(R.id.widget_course_row, clickIntent)
          if (stretch && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            row.setViewLayoutHeight(R.id.widget_course_row, rowCardHeight, TypedValue.COMPLEX_UNIT_DIP)
            row.setTextViewTextSize(R.id.widget_course_name, TypedValue.COMPLEX_UNIT_SP, (11.5f * textScale).coerceIn(11f, 13.5f))
            row.setTextViewTextSize(R.id.widget_course_time, TypedValue.COMPLEX_UNIT_SP, (9.5f * textScale).coerceIn(9f, 11f))
          }
          view.addView(R.id.widget_courses, row)
        } else {
          val row = RemoteViews(context.packageName, R.layout.course_widget_row)
          row.setInt(R.id.widget_course_row, "setBackgroundResource", itemDrawable)
          row.setInt(R.id.widget_course_bar, "setBackgroundResource", barDrawable)
          configureBarStyle(row, surfaceStyle, false)
          row.setTextViewText(R.id.widget_course_name, lesson.name)
          row.setTextViewText(R.id.widget_course_time, lesson.time)
          row.setTextViewText(R.id.widget_course_room, lesson.room.ifBlank { "教室待定" })
          row.setTextColor(R.id.widget_course_name, rowInk)
          row.setTextColor(R.id.widget_course_time, rowMuted)
          row.setTextColor(R.id.widget_course_room, rowMuted)
          row.setTextColor(R.id.widget_course_dot, rowDot)

          val badgeText = when {
            ongoing -> "还剩${remain}分"
            index == 0 && sameDay(lesson.start, now) -> "下节课"
            else -> dayLabel(lesson.start, now)
          }
          row.setTextViewText(R.id.widget_course_badge, badgeText)
          if (solidRow) {
            row.setInt(R.id.widget_course_badge, "setBackgroundResource", R.drawable.course_widget_badge_onsolid)
            row.setTextColor(R.id.widget_course_badge, Color.WHITE)
          } else if (ongoing) {
            val solidBadge = styledDrawable(
              context,
              "course_widget_badge_${colorKey}_solid",
              "course_widget_bar_$colorKey",
              R.drawable.course_widget_bar_sky,
            )
            row.setInt(R.id.widget_course_badge, "setBackgroundResource", solidBadge)
            row.setTextColor(R.id.widget_course_badge, Color.WHITE)
          } else {
            val badgeDrawable = styledDrawable(
              context,
              "course_widget_badge_${colorKey}_${surfaceStyle}_$mode",
              "course_widget_badge_${colorKey}_$mode",
              if (dark) R.drawable.course_widget_badge_sky_dark else R.drawable.course_widget_badge_sky_light,
            )
            row.setInt(R.id.widget_course_badge, "setBackgroundResource", badgeDrawable)
            row.setTextColor(R.id.widget_course_badge, readableAccent)
          }
          configureProgress(row, ongoing, lesson.start, lesson.end, now, accentColor, solidRow)
          row.setOnClickPendingIntent(R.id.widget_course_row, clickIntent)

          if (stretch && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            row.setViewLayoutHeight(R.id.widget_course_row, rowCardHeight, TypedValue.COMPLEX_UNIT_DIP)
            row.setTextViewTextSize(R.id.widget_course_name, TypedValue.COMPLEX_UNIT_SP, (12.5f * textScale).coerceIn(12f, 15.5f))
            row.setTextViewTextSize(R.id.widget_course_time, TypedValue.COMPLEX_UNIT_SP, (10f * textScale).coerceIn(9.5f, 12f))
            row.setTextViewTextSize(R.id.widget_course_room, TypedValue.COMPLEX_UNIT_SP, (10f * textScale).coerceIn(9.5f, 12f))
            row.setTextViewTextSize(R.id.widget_course_badge, TypedValue.COMPLEX_UNIT_SP, (9f * textScale).coerceIn(8.5f, 10.5f))
          }
          view.addView(R.id.widget_courses, row)
        }
      }
    }

    val empty = rowCount == 0
    view.setViewVisibility(R.id.widget_courses, if (empty) View.GONE else View.VISIBLE)
    view.setViewVisibility(R.id.widget_empty_box, if (empty) View.VISIBLE else View.GONE)
    if (empty) {
      val (kaomoji, emptyTitle, hint) = when {
        schedule == null -> Triple("(｡•ᴗ•｡)", "打开 Dark Study 同步课表", null)
        (schedule.optJSONArray("courses")?.length() ?: 0) == 0 -> Triple("(っ˘ω˘ς)", "还没有课程 · 先导入课表吧", null)
        displayMode == "week" && upcoming.isNotEmpty() -> {
          val next = upcoming.first()
          val startClock = next.time.substringBefore("–")
          Triple("(〃'▽'〃)", "本周没有课啦", "下节 · ${dayLabel(next.start, now)} $startClock ${next.name}")
        }
        displayMode == "week" -> Triple("(〃'▽'〃)", "本周没有课啦", "本学期暂无后续课程 · 享受自由时间")
        displayMode == "today" && upcoming.isNotEmpty() -> {
          val next = upcoming.first()
          val startClock = next.time.substringBefore("–")
          Triple("(〃'▽'〃)", "今天没有课啦", "下节 · ${dayLabel(next.start, now)} $startClock ${next.name}")
        }
        else -> Triple("(〃'▽'〃)", "今天没有课啦", "本学期暂无后续课程 · 享受自由时间")
      }
      view.setTextViewText(R.id.widget_empty_kaomoji, kaomoji)
      view.setTextColor(R.id.widget_empty_kaomoji, kaomojiColor)
      view.setTextViewText(R.id.widget_empty, emptyTitle)
      view.setTextColor(R.id.widget_empty, muted)
      if (hint != null && !compact) {
        view.setViewVisibility(R.id.widget_empty_hint, View.VISIBLE)
        view.setTextViewText(R.id.widget_empty_hint, hint)
        view.setTextColor(R.id.widget_empty_hint, muted)
        view.setInt(
          R.id.widget_empty_hint,
          "setBackgroundResource",
          if (dark) R.drawable.course_widget_hint_pill_dark else R.drawable.course_widget_hint_pill_light,
        )
      } else {
        view.setViewVisibility(R.id.widget_empty_hint, View.GONE)
      }
    }

    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
    if (launch != null) {
      // A URI also navigates an already-running app back to the timetable.
      launch.action = Intent.ACTION_VIEW
      launch.data = Uri.parse("dark-study:///")
      view.setOnClickPendingIntent(
        android.R.id.background,
        PendingIntent.getActivity(context, 7402, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE),
      )
    }
    val refresh = Intent(context, CourseWidgetRefreshReceiver::class.java).setAction("${context.packageName}.COURSE_WIDGET_REFRESH")
    view.setOnClickPendingIntent(
      R.id.widget_brand,
      PendingIntent.getBroadcast(context, 7401, refresh, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE),
    )
    return view
  }

  @Synchronized
  fun refresh(context: Context) {
    val manager = AppWidgetManager.getInstance(context)
    val widgets = providers.flatMap { provider -> manager.getAppWidgetIds(ComponentName(context, provider)).map { it to provider } }
    val alarm = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val alarmIntent = PendingIntent.getBroadcast(
      context,
      7401,
      Intent(context, CourseWidgetRefreshReceiver::class.java).setAction("${context.packageName}.COURSE_WIDGET_REFRESH"),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    if (widgets.isEmpty()) {
      alarm.cancel(alarmIntent)
      return
    }
    val payload = readPayload(context)
    val schedule = payload.optJSONObject("schedule")
    val now = System.currentTimeMillis()
    val upcoming = lessons(schedule, now)

    for ((id, provider) in widgets) {
      val options = manager.getAppWidgetOptions(id)
      val height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0)
      val width = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0)
      val view = renderWidget(context, payload, provider, width, height, now, id)
      manager.updateAppWidget(id, view)
    }

    // Inexact alarms need no new permission. Periodic provider updates + MIUI exposure broadcasts are fallbacks.
    // Course boundaries and midnight trigger recalculation while JS is stopped; Doze can delay them.
    val nextMidnight = Calendar.getInstance().apply {
      timeInMillis = now
      add(Calendar.DAY_OF_MONTH, 1)
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 5)
      set(Calendar.MILLISECOND, 0)
    }.timeInMillis
    val ongoingNow = upcoming.any { it.start <= now && it.end > now }
    val nextCourse = upcoming.flatMap { listOf(it.start, it.end) }.filter { it > now }.minOrNull()
    val periodicOngoing = if (ongoingNow) now + 5 * 60_000L else null
    val next = listOfNotNull(nextCourse, nextMidnight, periodicOngoing).minOrNull()
    if (next != null) {
      val triggerAt = maxOf(now + 1000, next)
      val canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarm.canScheduleExactAlarms()
      if (canExact) {
        try {
          alarm.setExactAndAllowWhileIdle(AlarmManager.RTC, triggerAt, alarmIntent)
        } catch (_: SecurityException) {
          alarm.setAndAllowWhileIdle(AlarmManager.RTC, triggerAt, alarmIntent)
        }
      } else {
        alarm.setAndAllowWhileIdle(AlarmManager.RTC, triggerAt, alarmIntent)
      }
    } else alarm.cancel(alarmIntent)
  }
}

/** Native live-class notification scheduler: keeps status-bar countdown & progress synced to system clock even in background. */
object LiveClassNotificationEngine {
  const val CHANNEL_ID = "course-live-status"
  const val NOTIFICATION_TAG = "dark-study-live-class"
  const val NOTIFICATION_ID = 0
  private const val ALARM_REQUEST_CODE = 7403
  private const val CONTENT_REQUEST_CODE = 7404
  private const val PROGRESS_ALARM_REQUEST_CODE = 7405
  private const val PROGRESS_REFRESH_INTERVAL_MS = 4 * 60_000L

  private fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
    val channel = NotificationChannel(
      CHANNEL_ID,
      "上课实况进度",
      NotificationManager.IMPORTANCE_LOW,
    ).apply {
      description = "上课前与上课中在通知栏低打扰常驻显示课程进度"
      setSound(null, null)
      enableVibration(false)
      setShowBadge(false)
    }
    manager.createNotificationChannel(channel)
  }

  private fun scheduleWakeAlarm(alarm: AlarmManager, triggerAt: Long, op: PendingIntent) {
    val canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarm.canScheduleExactAlarms()
    if (canExact) {
      try {
        alarm.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, op)
        return
      } catch (_: SecurityException) {
      }
    }
    alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, op)
  }

  private fun scheduleProgressAlarm(alarm: AlarmManager, triggerAt: Long, op: PendingIntent) {
    // Non-wakeup AlarmManager.RTC avoids waking the CPU during screen-off / Doze.
    alarm.set(AlarmManager.RTC, triggerAt, op)
  }

  @Synchronized
  fun refresh(context: Context) {
    val prefs = context.getSharedPreferences(CourseWidgetEngine.PREFS, Context.MODE_PRIVATE)
    val raw = prefs.getString("live_notification", null) ?: return
    val data = try { JSONObject(raw) } catch (_: Exception) { return }
    val enabled = data.optBoolean("enabled", false)
    val preMinutes = data.optInt("preMinutes", 15).coerceIn(1, 120)
    val schedule = data.optJSONObject("schedule") ?: CourseWidgetEngine.readSchedule(context)

    val alarm = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val alarmIntent = PendingIntent.getBroadcast(
      context,
      ALARM_REQUEST_CODE,
      Intent(context, CourseWidgetRefreshReceiver::class.java).setAction("${context.packageName}.LIVE_CLASS_REFRESH"),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val progressAlarmIntent = PendingIntent.getBroadcast(
      context,
      PROGRESS_ALARM_REQUEST_CODE,
      Intent(context, CourseWidgetRefreshReceiver::class.java).setAction("${context.packageName}.LIVE_CLASS_REFRESH"),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val nm = NotificationManagerCompat.from(context)

    if (!enabled || schedule == null || !nm.areNotificationsEnabled()) {
      nm.cancel(NOTIFICATION_TAG, NOTIFICATION_ID)
      alarm.cancel(alarmIntent)
      alarm.cancel(progressAlarmIntent)
      return
    }

    val now = System.currentTimeMillis()
    val leadMs = preMinutes * 60_000L
    val all = CourseWidgetEngine.expandLessonsPublic(schedule, now)
    val ongoing = all.firstOrNull { it.start <= now && now < it.end }
    val upcoming = if (ongoing == null) all.firstOrNull { it.start > now && it.start - now <= leadMs } else null

    if (ongoing != null) {
      ensureChannel(context)
      val duration = (ongoing.end - ongoing.start).coerceAtLeast(1L)
      val pct = (((now - ongoing.start) * 100.0) / duration.toDouble()).roundToInt().coerceIn(0, 100)
      val remainingMin = ceil((ongoing.end - now) / 60_000.0).toInt().coerceAtLeast(1)
      val room = ongoing.room.trim()
      val title = "正在上课 · ${ongoing.name}"
      val body = "${if (room.isNotEmpty()) "$room · " else ""}距下课 ${remainingMin} 分钟（进度 ${pct}%）"

      val builder = NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(context.applicationInfo.icon)
        .setContentTitle(title)
        .setContentText(body)
        .setSubText(ongoing.time)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setSilent(true)
        .setAutoCancel(false)
        .setCategory(NotificationCompat.CATEGORY_STATUS)
        .setPriority(NotificationCompat.PRIORITY_LOW)
        .setProgress(100, pct, false)
        .setWhen(ongoing.end)
        .setShowWhen(true)
        .setUsesChronometer(true)
        .setContentIntent(CourseWidgetEngine.courseClickIntentPublic(context, ongoing, CONTENT_REQUEST_CODE))
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
        builder.setChronometerCountDown(true)
      }
      try {
        nm.notify(NOTIFICATION_TAG, NOTIFICATION_ID, builder.build())
      } catch (_: SecurityException) {
      }
      // Reserve exact RTC_WAKEUP strictly for class end removal / transition;
      // periodic progress bar updates use non-wakeup AlarmManager.RTC every 4 minutes.
      scheduleWakeAlarm(alarm, maxOf(now + 1000L, ongoing.end), alarmIntent)
      val nextProgressAt = now + PROGRESS_REFRESH_INTERVAL_MS
      if (nextProgressAt < ongoing.end - 30_000L) {
        scheduleProgressAlarm(alarm, nextProgressAt, progressAlarmIntent)
      } else {
        alarm.cancel(progressAlarmIntent)
      }
    } else if (upcoming != null) {
      ensureChannel(context)
      val room = upcoming.room.trim()
      val title = "即将上课 · ${upcoming.name}"
      val body = "${upcoming.time}${if (room.isNotEmpty()) " · $room" else ""}"

      val builder = NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(context.applicationInfo.icon)
        .setContentTitle(title)
        .setContentText(body)
        .setSubText(upcoming.time)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setSilent(true)
        .setAutoCancel(false)
        .setCategory(NotificationCompat.CATEGORY_STATUS)
        .setPriority(NotificationCompat.PRIORITY_LOW)
        .setWhen(upcoming.start)
        .setShowWhen(true)
        .setUsesChronometer(true)
        .setContentIntent(CourseWidgetEngine.courseClickIntentPublic(context, upcoming, CONTENT_REQUEST_CODE))
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
        builder.setChronometerCountDown(true)
      }
      try {
        nm.notify(NOTIFICATION_TAG, NOTIFICATION_ID, builder.build())
      } catch (_: SecurityException) {
      }
      // Rely on native ChronometerCountDown during pre-class countdown;
      // schedule only ONE exact RTC_WAKEUP alarm at class start.
      alarm.cancel(progressAlarmIntent)
      scheduleWakeAlarm(alarm, maxOf(now + 1000L, upcoming.start), alarmIntent)
    } else {
      nm.cancel(NOTIFICATION_TAG, NOTIFICATION_ID)
      alarm.cancel(progressAlarmIntent)
      val nextLesson = all.firstOrNull { it.start > now }
      val wakeAt = nextLesson?.let { maxOf(now + 1000L, it.start - leadMs) }
      if (wakeAt != null) {
        scheduleWakeAlarm(alarm, wakeAt, alarmIntent)
      } else {
        alarm.cancel(alarmIntent)
      }
    }
  }
}
