package expo.modules.liquidglass

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ObjectAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.PixelCopy
import android.view.View
import android.view.View.MeasureSpec
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.view.animation.PathInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import androidx.annotation.RequiresApi
import eightbitlab.com.blurview.BlurTarget
import eightbitlab.com.blurview.BlurView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView
import java.util.Collections
import java.util.WeakHashMap

class LiquidGlassModule : Module() {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var activeOverlay: ImageView? = null
  private var activeBitmap: Bitmap? = null
  private var activeAnimator: ObjectAnimator? = null
  private var holdTimeout: Runnable? = null
  private var captureGeneration = 0

  private fun clearActiveCrossFade() {
    holdTimeout?.let(mainHandler::removeCallbacks)
    holdTimeout = null
    activeAnimator?.removeAllListeners()
    activeAnimator?.cancel()
    activeAnimator = null
    activeOverlay?.let { overlay ->
      (overlay.parent as? ViewGroup)?.removeView(overlay)
      overlay.setImageDrawable(null)
    }
    activeOverlay = null
    activeBitmap?.recycle()
    activeBitmap = null
  }

  private fun revealCrossFade(durationMs: Int): Boolean {
    val overlay = activeOverlay ?: return false
    if (activeAnimator != null) return true
    holdTimeout?.let(mainHandler::removeCallbacks)
    holdTimeout = null
    activeAnimator = ObjectAnimator.ofFloat(overlay, View.ALPHA, 0f).apply {
      duration = durationMs.coerceIn(120, 420).toLong()
      interpolator = PathInterpolator(0.22f, 1f, 0.36f, 1f)
      addListener(object : AnimatorListenerAdapter() {
        override fun onAnimationEnd(animation: Animator) {
          if (activeOverlay === overlay) clearActiveCrossFade()
        }
      })
      start()
    }
    return true
  }

  override fun definition() = ModuleDefinition {
    Name("DarkStudyLiquidGlass")

    Function("supportsDockContentLens") { Build.VERSION.SDK_INT >= 33 }
    Function("supportsThemeCrossFade") { true }
    Function("supportsSamplingPause") { true }

    OnDestroy {
      mainHandler.post {
        captureGeneration++
        clearActiveCrossFade()
      }
    }

    AsyncFunction("captureThemeCrossFade") { maxHoldMs: Int, promise: Promise ->
      mainHandler.post {
        val activity = appContext.currentActivity
        val window = activity?.window
        val decor = window?.decorView as? FrameLayout
        val content = decor?.findViewById<View>(android.R.id.content)
        if (activity == null || activity.isFinishing || activity.isDestroyed ||
            window == null || decor == null || content == null ||
            !content.isAttachedToWindow || content.width <= 0 || content.height <= 0) {
          promise.resolve(false)
          return@post
        }
        val generation = ++captureGeneration
        val hold = Runnable { revealCrossFade(220) }
        val existing = activeOverlay
        if (existing?.parent === decor && existing.layoutParams.width == content.width &&
            existing.layoutParams.height == content.height && activeAnimator == null) {
          holdTimeout?.let(mainHandler::removeCallbacks)
          holdTimeout = hold
          mainHandler.postDelayed(hold, maxHoldMs.coerceIn(100, 400).toLong())
          promise.resolve(true)
          return@post
        }

        val location = IntArray(2).also(content::getLocationInWindow)
        val decorLocation = IntArray(2).also(decor::getLocationInWindow)
        val width = content.width
        val height = content.height
        val bitmap = try {
          Bitmap.createBitmap((width / 2).coerceAtLeast(1), (height / 2).coerceAtLeast(1),
            Bitmap.Config.ARGB_8888)
        } catch (_: OutOfMemoryError) {
          promise.resolve(false)
          return@post
        }
        var expired = false
        val deadline = Runnable {
          expired = true
          promise.resolve(false)
        }
        fun finish(success: Boolean) {
          mainHandler.removeCallbacks(deadline)
          if (expired) {
            bitmap.recycle()
            return
          }
          if (!success || generation != captureGeneration || !content.isAttachedToWindow ||
              width != content.width || height != content.height) {
            bitmap.recycle()
            promise.resolve(false)
            return
          }
          val overlay = ImageView(activity).apply {
            isClickable = false
            isFocusable = false
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            scaleType = ImageView.ScaleType.FIT_XY
            setImageBitmap(bitmap)
          }
          clearActiveCrossFade()
          try {
            decor.addView(overlay, FrameLayout.LayoutParams(width, height).apply {
              leftMargin = location[0] - decorLocation[0]
              topMargin = location[1] - decorLocation[1]
            })
          } catch (_: RuntimeException) {
            overlay.setImageDrawable(null)
            bitmap.recycle()
            promise.resolve(false)
            return
          }
          activeOverlay = overlay
          activeBitmap = bitmap
          holdTimeout = hold
          mainHandler.postDelayed(hold, maxHoldMs.coerceIn(100, 400).toLong())
          promise.resolve(true)
        }
        mainHandler.postDelayed(deadline, 120L)
        try {
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val source = Rect(location[0], location[1], location[0] + width, location[1] + height)
            PixelCopy.request(window, source, bitmap, { finish(it == PixelCopy.SUCCESS) }, mainHandler)
          } else {
            val canvas = Canvas(bitmap)
            canvas.scale(bitmap.width.toFloat() / width, bitmap.height.toFloat() / height)
            content.draw(canvas)
            finish(true)
          }
        } catch (_: RuntimeException) {
          finish(false)
        }
      }
    }

    AsyncFunction("revealThemeCrossFade") { durationMs: Int, promise: Promise ->
      mainHandler.post { promise.resolve(revealCrossFade(durationMs)) }
    }

    View(LiquidGlassView::class) {
      Name("LiquidGlassView")

      Prop("blurTargetId") { view: LiquidGlassView, targetId: Int? ->
        view.setBlurTargetId(targetId)
      }

      Prop("allowTargetLookup") { view: LiquidGlassView, allow: Boolean ->
        view.updateStructuralBoolean(view.allowTargetLookup, allow) { view.allowTargetLookup = it }
      }

      Prop("blurRadius") { view: LiquidGlassView, radius: Float ->
        view.updateStructuralFloat(view.blurRadiusDp, radius) { view.blurRadiusDp = it }
      }

      Prop("cornerRadius") { view: LiquidGlassView, radius: Float ->
        view.updateStructuralFloat(view.cornerRadiusDp, radius) { view.cornerRadiusDp = it }
      }

      Prop("isDark") { view: LiquidGlassView, isDark: Boolean ->
        view.updateRenderBoolean(view.isDarkMode, isDark) { view.isDarkMode = it }
      }

      Prop("tintRgba") { view: LiquidGlassView, rgba: FloatArray? ->
        view.updateTintRgba(rgba)
      }

      Prop("accentRgb") { view: LiquidGlassView, rgb: FloatArray? ->
        view.updateRgb3(view.accentRgb, rgb) { view.accentRgb = it }
      }

      Prop("reflectionRgb") { view: LiquidGlassView, rgb: FloatArray? ->
        view.updateRgb3(view.reflectionRgb, rgb) { view.reflectionRgb = it }
      }

      Prop("refractionStrength") { view: LiquidGlassView, strength: Float ->
        view.updateRenderFloat(view.refractionStrength, strength) { view.refractionStrength = it }
      }

      Prop("dispersion") { view: LiquidGlassView, dispersion: Float ->
        view.updateRenderFloat(view.dispersion, dispersion) { view.dispersion = it }
      }

      Prop("saturation") { view: LiquidGlassView, saturation: Float ->
        view.updateRenderFloat(view.saturation, saturation) { view.saturation = it }
      }

      Prop("rimStrength") { view: LiquidGlassView, strength: Float ->
        view.updateRenderFloat(view.rimStrength, strength) { view.rimStrength = it }
      }

      Prop("reflectionStrength") { view: LiquidGlassView, strength: Float ->
        view.updateRenderFloat(view.reflectionStrength, strength) { view.reflectionStrength = it }
      }

      Prop("luminanceLift") { view: LiquidGlassView, lift: Float ->
        view.updateRenderFloat(view.luminanceLift, lift) { view.luminanceLift = it }
      }

      Prop("preset") { view: LiquidGlassView, preset: String? ->
        view.updateStructuralString(view.preset, preset ?: "legacy") { view.preset = it }
      }

      Prop("refreshToken") { view: LiquidGlassView, token: Int? ->
        view.refreshToken = token ?: 0
      }

      Prop("qualityTier") { view: LiquidGlassView, tier: String? ->
        view.updateStructuralString(view.qualityTier, tier ?: "ultra") { view.qualityTier = it }
      }

      Prop("haze") { view: LiquidGlassView, haze: Float ->
        view.updateStructuralFloat(view.haze, haze) { view.haze = it }
      }

      Prop("hazeBlur") { view: LiquidGlassView, hazeBlur: Float ->
        view.updateStructuralFloat(view.hazeBlur, hazeBlur) { view.hazeBlur = it }
      }

      Prop("bevel") { view: LiquidGlassView, bevel: Float ->
        view.updateRenderFloat(view.bevel, bevel) { view.bevel = it }
      }

      Prop("refractionDepth") { view: LiquidGlassView, depth: Float ->
        view.updateRenderFloat(view.refractionDepth, depth) { view.refractionDepth = it }
      }

      Prop("brightness") { view: LiquidGlassView, brightness: Float ->
        view.updateRenderFloat(view.brightness, brightness) { view.brightness = it }
      }

      Prop("contrast") { view: LiquidGlassView, contrast: Float ->
        view.updateRenderFloat(view.contrast, contrast) { view.contrast = it }
      }

      Prop("rimWidth") { view: LiquidGlassView, width: Float ->
        view.updateRenderFloat(view.rimWidth, width) { view.rimWidth = it }
      }

      Prop("rimTail") { view: LiquidGlassView, tail: Float ->
        view.updateRenderFloat(view.rimTail, tail) { view.rimTail = it }
      }

      Prop("rimFocus") { view: LiquidGlassView, focus: Float ->
        view.updateRenderFloat(view.rimFocus, focus) { view.rimFocus = it }
      }

      Prop("rimAdded") { view: LiquidGlassView, added: Float ->
        view.updateRenderFloat(view.rimAdded, added) { view.rimAdded = it }
      }

      Prop("endShade") { view: LiquidGlassView, shade: Float ->
        view.updateRenderFloat(view.endShade, shade) { view.endShade = it }
      }

      Prop("rimBlur") { view: LiquidGlassView, blur: Float ->
        view.updateRenderFloat(view.rimBlur, blur) { view.rimBlur = it }
      }

      Prop("hairline") { view: LiquidGlassView, hairline: Float ->
        view.updateRenderFloat(view.hairline, hairline) { view.hairline = it }
      }

      Prop("hairlineSide") { view: LiquidGlassView, hairlineSide: Float ->
        view.updateRenderFloat(view.hairlineSide, hairlineSide) { view.hairlineSide = it }
      }

      Prop("alertShine") { view: LiquidGlassView, alertShine: Float ->
        view.updateRenderFloat(view.alertShine, alertShine) { view.alertShine = it }
      }

      Prop("glowX") { view: LiquidGlassView, x: Float ->
        view.updateRenderFloat(view.glowX, x) { view.glowX = it }
      }

      Prop("glowY") { view: LiquidGlassView, y: Float ->
        view.updateRenderFloat(view.glowY, y) { view.glowY = it }
      }

      Prop("glowStrength") { view: LiquidGlassView, strength: Float ->
        view.updateRenderFloat(view.glowStrength, strength) { view.glowStrength = it }
      }

      Prop("glowReach") { view: LiquidGlassView, reach: Float ->
        view.updateRenderFloat(view.glowReach, reach) { view.glowReach = it }
      }

      Prop("glowWash") { view: LiquidGlassView, wash: Float ->
        view.updateRenderFloat(view.glowWash, wash) { view.glowWash = it }
      }

      Prop("lensZoom") { view: LiquidGlassView, zoom: Float ->
        view.updateRenderFloat(view.lensZoom, zoom) { view.lensZoom = it }
      }

      Prop("lensLift") { view: LiquidGlassView, lift: Float ->
        view.setLensLift(lift)
      }

      Prop("paused") { view: LiquidGlassView, paused: Boolean? ->
        view.setSamplingPaused(paused ?: false)
      }

      OnViewDidUpdateProps { view: LiquidGlassView ->
        view.syncGlassState()
      }
    }

    View(LiquidGlassTargetView::class) {
      Name("LiquidGlassTargetView")
    }

    View(DockContentLensView::class) {
      Name("DockContentLensView")

      Prop("lensFrame") { view: DockContentLensView, frame: FloatArray? ->
        view.lensFrame = frame
      }

      Prop("slotGeometry") { view: DockContentLensView, geo: FloatArray? ->
        view.slotGeometry = geo
      }

      Prop("isDark") { view: DockContentLensView, dark: Boolean ->
        view.isDark = dark
      }

      Prop("inkColor") { view: DockContentLensView, color: Int ->
        view.inkColor = color
      }

      Prop("dispersionEnabled") { view: DockContentLensView, enabled: Boolean ->
        view.dispersionEnabled = enabled
      }

      OnViewDidUpdateProps { view: DockContentLensView ->
        view.updateLens()
      }
    }
  }
}

private class UIManagerCompatibleLiquidBlurTarget(context: Context) : BlurTarget(context) {
  internal var drawGeneration: Int = 0
    private set

  init {
    clipChildren = false
    clipToPadding = false
    // Keep WILL_NOT_DRAW cleared so target.invalidate() is not skipped by Android View.skipInvalidate().
    setWillNotDraw(false)
  }

  override fun dispatchDraw(canvas: Canvas) {
    LiquidGlassView.clearPendingTargetInvalidate(this)
    drawGeneration++
    super.dispatchDraw(canvas)
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    if (w != oldw || h != oldh) {
      drawGeneration = 0
    }
  }

  override fun onDetachedFromWindow() {
    drawGeneration = 0
    LiquidGlassView.clearPendingTargetInvalidate(this)
    super.onDetachedFromWindow()
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    // React Native UIManager lays out children directly.
  }

  @SuppressLint("MissingSuperCall")
  override fun requestLayout() {
    // Prevent redundant layout passes inside RN Fabric/UIManager.
  }
}

@SuppressLint("ViewConstructor")
class LiquidGlassTargetView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  internal val blurTarget: BlurTarget = UIManagerCompatibleLiquidBlurTarget(context)

  init {
    clipChildren = false
    clipToPadding = false
    super.addView(
      blurTarget,
      LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)
    )
  }

  override fun addView(child: View?) {
    if (child === blurTarget) {
      super.addView(child)
      return
    }
    blurTarget.addView(child)
  }

  override fun addView(child: View?, index: Int) {
    if (child === blurTarget) {
      super.addView(child, index)
      return
    }
    blurTarget.addView(child, index)
  }

  override fun addView(child: View?, params: ViewGroup.LayoutParams?) {
    if (child === blurTarget) {
      super.addView(child, toHostLayoutParams(params))
      return
    }
    blurTarget.addView(child, params)
  }

  override fun addView(child: View?, index: Int, params: ViewGroup.LayoutParams?) {
    if (child === blurTarget) {
      super.addView(child, index, toHostLayoutParams(params))
      return
    }
    blurTarget.addView(child, index, params)
  }

  override fun addView(child: View?, width: Int, height: Int) {
    if (child === blurTarget) {
      super.addView(child, width, height)
      return
    }
    blurTarget.addView(child, width, height)
  }

  override fun updateViewLayout(view: View?, params: ViewGroup.LayoutParams?) {
    if (view === blurTarget) {
      super.updateViewLayout(view, toHostLayoutParams(params))
      return
    }
    blurTarget.updateViewLayout(view, params)
  }

  override fun removeView(view: View?) {
    if (view === blurTarget) {
      super.removeView(view)
      return
    }
    blurTarget.removeView(view)
  }

  override fun removeViewAt(index: Int) = blurTarget.removeViewAt(index)
  override fun removeViews(start: Int, count: Int) = blurTarget.removeViews(start, count)
  override fun removeViewsInLayout(start: Int, count: Int) = blurTarget.removeViewsInLayout(start, count)
  override fun removeAllViews() = blurTarget.removeAllViews()
  override fun removeAllViewsInLayout() = blurTarget.removeAllViewsInLayout()
  override fun getChildCount(): Int = blurTarget.childCount
  override fun getChildAt(index: Int): View? = blurTarget.getChildAt(index)

  override fun indexOfChild(child: View?): Int {
    if (child === blurTarget) {
      return super.indexOfChild(child)
    }
    return blurTarget.indexOfChild(child)
  }

  override fun startViewTransition(view: View?) {
    if (view === blurTarget) {
      super.startViewTransition(view)
      return
    }
    blurTarget.startViewTransition(view)
  }

  override fun endViewTransition(view: View?) {
    if (view === blurTarget) {
      super.endViewTransition(view)
      return
    }
    blurTarget.endViewTransition(view)
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    val width = MeasureSpec.getSize(widthMeasureSpec)
    val height = MeasureSpec.getSize(heightMeasureSpec)
    setMeasuredDimension(width, height)
    blurTarget.measure(
      MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
      MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY)
    )
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    blurTarget.layout(0, 0, right - left, bottom - top)
  }

  private fun toHostLayoutParams(params: ViewGroup.LayoutParams?): LayoutParams = when (params) {
    null -> LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)
    is LayoutParams -> params
    else -> LayoutParams(params)
  }
}

/**
 * Renders only the optical glass backdrop (pure zero-veil BlurView + Android 13+ AGSL
 * liquid glass shader, or Android 12 ColorMatrix vibrancy fallback).
 * Supports both legacy Dark Study presets and FlClash prism_ui optical presets
 * (regular / pill / lens / alert / menu / tinted) with two-stage frosting & quality tiers.
 */
@SuppressLint("ViewConstructor")
class LiquidGlassView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override val shouldUseAndroidLayout = true

  internal var allowTargetLookup = true
  internal var blurRadiusDp = 16f
  internal var cornerRadiusDp = 24f
  internal var isDarkMode = false
  internal var tintRgba = floatArrayOf(1f, 1f, 1f, 0.16f)
  internal var accentRgb = floatArrayOf(0.22f, 0.74f, 0.97f)
  internal var reflectionRgb = floatArrayOf(0.95f, 0.98f, 1f)
  internal var refractionStrength = 1.0f
  internal var dispersion = 0.45f
  internal var saturation = 1.42f
  internal var rimStrength = 0.85f
  internal var reflectionStrength = 0.78f
  internal var luminanceLift = 0.22f

  // FlClash prism_ui optical uniforms
  internal var preset = "legacy"
  internal var qualityTier = "ultra"
  internal val stabilizesCapture: Boolean
    get() = preset == "card" || preset == "sheet"
  internal var refreshToken = 0
    set(value) {
      if (field == value) return
      field = value
      refreshRequested = true
      markStructuralDirty()
    }
  private var refreshRequested = false
  private val frameClearDrawable = ColorDrawable(Color.TRANSPARENT)
  private var configuredFrameClear: android.graphics.drawable.Drawable? = null
  internal var haze = 0f
  internal var hazeBlur = 0f
  internal var bevel = 20f
  internal var refractionDepth = 60f
  internal var brightness = 1f
  internal var contrast = 0f
  internal var rimWidth = 1.2f
  internal var rimTail = 0f
  internal var rimFocus = 0f
  internal var rimAdded = 0f
  internal var endShade = 0f
  internal var rimBlur = 0f
  internal var hairline = 0f
  internal var hairlineSide = -1f
  internal var alertShine = 0f
  internal var glowX = 0f
  internal var glowY = 0f
  internal var glowStrength = 0f
  internal var glowReach = 1f
  internal var glowWash = 0f
  internal var lensZoom = 1f
  private var lensLift = 1f
    private set
  private var samplingPaused = false
  private var blurCaptureEnabled = false
  private var needsWakeRefresh = false
  private var pausedTargetGeneration = -1
  private var pausedCaptureX = Int.MIN_VALUE
  private var pausedCaptureY = Int.MIN_VALUE
  private var postBindFollowUpCount = 0
  private var forcePostBindRefresh = false
  private var lastCapturedTargetGen = 0
  private var lastCapturedWidth = -1
  private var lastCapturedHeight = -1
  private var structuralDirty = true
  private var renderEffectDirty = true
  private var lastEffectWidth = -1
  private var lastEffectHeight = -1
  private val lensAsleep: Boolean
    get() = preset == "lens" && lensLift <= LENS_SLEEP_THRESHOLD

  private var blurTargetId: Int? = null
  private var targetView: BlurTarget? = null
  private var configuredTarget: BlurTarget? = null
  private var configuredSharpTarget: BlurTarget? = null
  private var configuredBlurPrismMode: Boolean? = null
  private var observedTarget: BlurTarget? = null
  private var cachedShader: Any? = null
  private var cachedPrismShader: Any? = null
  private var cachedLensShellShader: Any? = null
  private val lensShellPaint = Paint(Paint.ANTI_ALIAS_FLAG)
  private var lensShellShaderFailed = false
  private var agslActive = false
  private var agslFailed = false
  private var bindRetryCount = 0
  private var bindRetryScheduled = false

  private val clipPath = Path()
  private val clipRect = RectF()
  private var needsClipUpdate = true

  private var captureObserver: ViewTreeObserver? = null
  private val glassLocation = IntArray(2)
  private val targetLocation = IntArray(2)
  private var captureX = Int.MIN_VALUE
  private var captureY = Int.MIN_VALUE
  private val capturePreDraw = ViewTreeObserver.OnPreDrawListener {
    val target = configuredTarget ?: configuredSharpTarget
    if (!samplingPaused && target != null &&
        ((sharpBlurView.visibility == View.VISIBLE && isShown) ||
          (blurView.visibility == View.VISIBLE && isShown))) {
      getLocationInWindow(glassLocation)
      target.getLocationInWindow(targetLocation)
      val x = glassLocation[0] - targetLocation[0]
      val y = glassLocation[1] - targetLocation[1]
      if (captureX != x || captureY != y) {
        captureX = x
        captureY = y
        // BlurView updates its sampling offset on pre-draw. Moving a glass
        // view does not change the background RenderNode it samples.
        if (sharpBlurView.visibility == View.VISIBLE) sharpBlurView.invalidate()
        if (blurView.visibility == View.VISIBLE) blurView.invalidate()
        invalidate()
      }
    }
    true
  }

  private fun observeCaptureGeometry(enabled: Boolean, resetCoords: Boolean = false) {
    val observer = if (enabled && isAttachedToWindow) viewTreeObserver else null
    if (captureObserver === observer) {
      if (resetCoords) {
        captureX = Int.MIN_VALUE
        captureY = Int.MIN_VALUE
      }
      return
    }
    captureObserver?.takeIf { it.isAlive }?.removeOnPreDrawListener(capturePreDraw)
    captureObserver = observer
    if (resetCoords) {
      captureX = Int.MIN_VALUE
      captureY = Int.MIN_VALUE
    }
    observer?.addOnPreDrawListener(capturePreDraw)
  }

  private val targetLayoutListener = OnLayoutChangeListener { v, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom ->
    val sizeChanged = (right - left) != (oldRight - oldLeft) || (bottom - top) != (oldBottom - oldTop)
    if (sizeChanged && v.width > 0 && v.height > 0 && isAttachedToWindow) {
      configureBlurTarget()
      applyRenderEffect()
      if (v is BlurTarget) requestTargetInvalidate(v) else v.invalidate()
      if (sharpBlurView.visibility == View.VISIBLE) sharpBlurView.invalidate()
      if (blurView.visibility == View.VISIBLE) blurView.invalidate()
      invalidate()
    }
  }

  private val retryBindRunnable = Runnable {
    bindRetryScheduled = false
    if (!isAttachedToWindow) return@Runnable
    if (!isShown || windowVisibility != View.VISIBLE) {
      needsWakeRefresh = true
      return@Runnable
    }
    resolveAndConfigure(allowRetry = true)
  }

  private val postBindRefreshRunnable = Runnable {
    runPostBindRefresh()
  }

  private fun hasValidChildBounds(): Boolean {
    if (width <= 0 || height <= 0) return false
    val sharpOk = sharpBlurView.visibility != View.VISIBLE ||
      (sharpBlurView.width == width && sharpBlurView.height == height)
    val primaryOk = blurView.visibility != View.VISIBLE ||
      (blurView.width == width && blurView.height == height)
    return sharpOk && primaryOk
  }

  private fun syncChildBlurBounds(): Boolean {
    val w = width
    val h = height
    if (w <= 0 || h <= 0) return false
    val sharpNeedsLayout = sharpBlurView.visibility == View.VISIBLE &&
      (sharpBlurView.width != w || sharpBlurView.height != h)
    val primaryNeedsLayout = blurView.visibility == View.VISIBLE &&
      (blurView.width != w || blurView.height != h)
    if (!sharpNeedsLayout && !primaryNeedsLayout) return false
    val widthSpec = MeasureSpec.makeMeasureSpec(w, MeasureSpec.EXACTLY)
    val heightSpec = MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY)
    sharpBlurView.measure(widthSpec, heightSpec)
    blurView.measure(widthSpec, heightSpec)
    sharpBlurView.layout(0, 0, w, h)
    blurView.layout(0, 0, w, h)
    return true
  }

  private fun hasValidCapturedFrame(
    target: BlurTarget? = configuredTarget ?: configuredSharpTarget
  ): Boolean {
    if (!blurCaptureEnabled || !isShown || windowVisibility != View.VISIBLE ||
        width <= 0 || height <= 0 || !hasValidChildBounds()) {
      return false
    }
    if (Build.VERSION.SDK_INT >= 33 && !agslFailed && !agslActive) return false
    if (target == null || !target.isAttachedToWindow || target.width <= 0 || target.height <= 0) {
      return false
    }
    val targetGen = (target as? UIManagerCompatibleLiquidBlurTarget)?.drawGeneration ?: 1
    return targetGen > 0 &&
      lastCapturedTargetGen > 0 &&
      lastCapturedWidth == width &&
      lastCapturedHeight == height &&
      !renderEffectDirty &&
      lastEffectWidth == width &&
      lastEffectHeight == height
  }

  private fun runPostBindRefresh() {
    if (!isAttachedToWindow) return
    if (!isShown || windowVisibility != View.VISIBLE) {
      needsWakeRefresh = true
      return
    }
    if (samplingPaused) {
      needsWakeRefresh = true
      return
    }
    val target = configuredTarget ?: configuredSharpTarget
    if (target == null || !target.isAttachedToWindow || target.width <= 0 || target.height <= 0) {
      scheduleBindRetry()
      return
    }
    val force = forcePostBindRefresh
    forcePostBindRefresh = false
    val alreadyCapturedValidFrame = !force && hasValidCapturedFrame(target)
    if (alreadyCapturedValidFrame) {
      val autoUpdate = !samplingPaused
      if (sharpBlurView.visibility == View.VISIBLE) sharpBlurView.setBlurAutoUpdate(autoUpdate)
      if (blurView.visibility == View.VISIBLE) blurView.setBlurAutoUpdate(autoUpdate)
      postBindFollowUpCount = 0
      return
    }
    if (!blurCaptureEnabled) {
      resolveAndConfigure(allowRetry = true)
    } else {
      syncChildBlurBounds()
      val autoUpdate = !samplingPaused
      if (force || target !is UIManagerCompatibleLiquidBlurTarget ||
          target.drawGeneration == 0 || !hasValidCapturedFrame(target)) {
        requestTargetInvalidate(target)
      }
      if (sharpBlurView.visibility == View.VISIBLE) {
        sharpBlurView.setBlurEnabled(true)
        sharpBlurView.setBlurAutoUpdate(autoUpdate)
        sharpBlurView.invalidate()
      }
      if (blurView.visibility == View.VISIBLE) {
        blurView.setBlurEnabled(true)
        blurView.setBlurAutoUpdate(autoUpdate)
        blurView.invalidate()
      }
    }
    if (renderEffectDirty || lastEffectWidth != width || lastEffectHeight != height) {
      applyRenderEffect()
    }
    invalidate()
    val needsFollowUp = !hasValidCapturedFrame(target) ||
      (target is UIManagerCompatibleLiquidBlurTarget && target.drawGeneration == 0)
    if (needsFollowUp && postBindFollowUpCount < 2) {
      postBindFollowUpCount++
      postOnAnimation(postBindRefreshRunnable)
    } else {
      postBindFollowUpCount = 0
    }
  }

  // Underlying sharp capture layer (used by pill two-stage frosting and raised convex lens).
  private val sharpBlurView = BlurView(context).also {
    it.layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)
    it.setOverlayColor(Color.TRANSPARENT)
    it.visibility = View.GONE
    addView(it)
  }

  // Primary frosted capture layer (composited above sharpBlurView with alpha = haze when two-stage).
  private val blurView = BlurView(context).also {
    it.layoutParams = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)
    it.setOverlayColor(Color.TRANSPARENT)
    addView(it)
  }

  init {
    setBackgroundColor(Color.TRANSPARENT)
    setWillNotDraw(false)
  }

  fun setBlurTargetId(targetId: Int?) {
    if (blurTargetId == targetId && targetView != null && targetView?.isAttachedToWindow == true &&
        blurCaptureEnabled && (configuredTarget === targetView || configuredSharpTarget === targetView)) {
      return
    }
    blurTargetId = targetId
    val existing = targetView
    if (existing != null && existing.isAttachedToWindow && targetId != null) {
      val resolved = extractBlurTarget(appContext.findView<View>(targetId))
      if (resolved === existing) {
        if (blurCaptureEnabled &&
            (configuredTarget === existing || configuredSharpTarget === existing) &&
            existing.width > 0 && existing.height > 0) {
          return
        }
      }
    }
    targetView = null
    bindRetryCount = 0
    markStructuralDirty()
  }

  internal inline fun updateRenderFloat(current: Float, next: Float, assign: (Float) -> Unit) {
    if (current.toBits() != next.toBits()) {
      assign(next)
      markRenderEffectDirty()
    }
  }

  internal inline fun updateStructuralFloat(current: Float, next: Float, assign: (Float) -> Unit) {
    if (current.toBits() != next.toBits()) {
      assign(next)
      markStructuralDirty()
    }
  }

  internal inline fun updateRenderBoolean(current: Boolean, next: Boolean, assign: (Boolean) -> Unit) {
    if (current != next) {
      assign(next)
      markRenderEffectDirty()
    }
  }

  internal inline fun updateStructuralBoolean(current: Boolean, next: Boolean, assign: (Boolean) -> Unit) {
    if (current != next) {
      assign(next)
      markStructuralDirty()
    }
  }

  internal inline fun updateStructuralString(current: String, next: String, assign: (String) -> Unit) {
    if (current != next) {
      assign(next)
      markStructuralDirty()
    }
  }

  internal inline fun updateRgb3(current: FloatArray, next: FloatArray?, assign: (FloatArray) -> Unit) {
    if (next != null && next.size >= 3 && (
          current[0].toBits() != next[0].toBits() ||
            current[1].toBits() != next[1].toBits() ||
            current[2].toBits() != next[2].toBits()
          )
    ) {
      assign(floatArrayOf(next[0], next[1], next[2]))
      markRenderEffectDirty()
    }
  }

  internal fun updateTintRgba(rgba: FloatArray?) {
    if (rgba == null || rgba.size < 4) return
    if (tintRgba[0].toBits() == rgba[0].toBits() &&
        tintRgba[1].toBits() == rgba[1].toBits() &&
        tintRgba[2].toBits() == rgba[2].toBits() &&
        tintRgba[3].toBits() == rgba[3].toBits()) {
      return
    }
    tintRgba = floatArrayOf(rgba[0], rgba[1], rgba[2], rgba[3])
    if (stabilizesCapture || preset == "legacy") {
      markStructuralDirty()
    } else {
      markRenderEffectDirty()
    }
  }

  fun markStructuralDirty() {
    structuralDirty = true
    renderEffectDirty = true
    if (samplingPaused) {
      needsWakeRefresh = true
    }
  }

  fun markRenderEffectDirty() {
    renderEffectDirty = true
    if (samplingPaused) {
      needsWakeRefresh = true
    }
  }

  private fun currentRelativeCaptureOffset(target: BlurTarget): Pair<Int, Int> {
    getLocationInWindow(glassLocation)
    target.getLocationInWindow(targetLocation)
    return (glassLocation[0] - targetLocation[0]) to (glassLocation[1] - targetLocation[1])
  }

  private fun syncPausedSnapshot() {
    if (!samplingPaused) return
    val target = configuredTarget ?: configuredSharpTarget
    pausedTargetGeneration = (target as? UIManagerCompatibleLiquidBlurTarget)?.drawGeneration ?: -1
    if (target != null && isAttachedToWindow && target.isAttachedToWindow) {
      val (rx, ry) = currentRelativeCaptureOffset(target)
      pausedCaptureX = rx
      pausedCaptureY = ry
    }
    if (target is UIManagerCompatibleLiquidBlurTarget && isAttachedToWindow) {
      target.post {
        if (samplingPaused && (configuredTarget === target || configuredSharpTarget === target)) {
          pausedTargetGeneration = target.drawGeneration
        }
      }
    }
  }

  fun setSamplingPaused(paused: Boolean) {
    if (samplingPaused == paused) return
    samplingPaused = paused
    if (paused) {
      if (bindRetryScheduled || !hasValidCapturedFrame()) {
        needsWakeRefresh = true
      }
      removeCallbacks(retryBindRunnable)
      removeCallbacks(postBindRefreshRunnable)
      bindRetryScheduled = false
      postBindFollowUpCount = 0
      val target = configuredTarget ?: configuredSharpTarget
      pausedTargetGeneration = (target as? UIManagerCompatibleLiquidBlurTarget)?.drawGeneration ?: -1
      if (target != null && isAttachedToWindow && target.isAttachedToWindow) {
        val (rx, ry) = currentRelativeCaptureOffset(target)
        pausedCaptureX = rx
        pausedCaptureY = ry
      } else {
        pausedCaptureX = Int.MIN_VALUE
        pausedCaptureY = Int.MIN_VALUE
      }
      // Freeze blur sampling in place while keeping the last captured frame visible.
      sharpBlurView.setBlurAutoUpdate(false)
      blurView.setBlurAutoUpdate(false)
      observeCaptureGeometry(false)
      return
    }
    if (!isAttachedToWindow || lensAsleep || !isShown || windowVisibility != View.VISIBLE) {
      needsWakeRefresh = true
      return
    }
    if (structuralDirty || !blurCaptureEnabled ||
        (configuredTarget == null && configuredSharpTarget == null && preset != "lens")) {
      structuralDirty = false
      needsClipUpdate = true
      needsWakeRefresh = false
      resolveAndConfigure(allowRetry = true)
      val needsPostWake = refreshRequested || !hasValidCapturedFrame()
      refreshRequested = false
      if (needsPostWake) {
        schedulePostBindRefresh(force = true)
      }
      invalidate()
      return
    }
    val target = configuredTarget ?: configuredSharpTarget
    val effectNeedsUpdate = renderEffectDirty || lastEffectWidth != width || lastEffectHeight != height
    val targetRedrew = target is UIManagerCompatibleLiquidBlurTarget &&
      (target.drawGeneration == 0 || target.drawGeneration != pausedTargetGeneration)
    val missingValidCapture = !hasValidCapturedFrame(target)
    if (target != null && target.isAttachedToWindow &&
        pausedCaptureX != Int.MIN_VALUE && pausedCaptureY != Int.MIN_VALUE) {
      val (rx, ry) = currentRelativeCaptureOffset(target)
      if (rx != pausedCaptureX || ry != pausedCaptureY) {
        needsWakeRefresh = true
      }
    }
    val shouldInvalidate = needsWakeRefresh || targetRedrew || effectNeedsUpdate ||
      missingValidCapture ||
      (target != null && target !is UIManagerCompatibleLiquidBlurTarget)
    needsWakeRefresh = false
    if (shouldInvalidate && target != null && target.width > 0 && target.height > 0 &&
        (target !is UIManagerCompatibleLiquidBlurTarget ||
          target.drawGeneration == 0 ||
          missingValidCapture ||
          targetRedrew)) {
      requestTargetInvalidate(target)
    }
    syncChildBlurBounds()
    if (sharpBlurView.visibility == View.VISIBLE) {
      sharpBlurView.setBlurEnabled(true)
      sharpBlurView.setBlurAutoUpdate(true)
      if (shouldInvalidate) sharpBlurView.invalidate()
    }
    if (blurView.visibility == View.VISIBLE) {
      blurView.setBlurEnabled(true)
      blurView.setBlurAutoUpdate(true)
      if (shouldInvalidate) blurView.invalidate()
    }
    blurCaptureEnabled = sharpBlurView.visibility == View.VISIBLE || blurView.visibility == View.VISIBLE
    observeCaptureGeometry(
      !samplingPaused && blurCaptureEnabled && preset != "lens" &&
        (configuredTarget != null || configuredSharpTarget != null)
    )
    if (effectNeedsUpdate) {
      applyRenderEffect()
    }
    if (shouldInvalidate) {
      invalidate()
    }
    if (missingValidCapture) {
      schedulePostBindRefresh(force = true)
    }
  }

  fun setLensLift(lift: Float) {
    val clamped = lift.coerceIn(0f, 1f)
    if (lensLift == clamped) return
    val wasActive = lensLift > LENS_SLEEP_THRESHOLD
    val nowActive = clamped > LENS_SLEEP_THRESHOLD
    lensLift = clamped
    markRenderEffectDirty()
    if (wasActive != nowActive) markStructuralDirty()
    if (preset == "lens" && nowActive) invalidate()
  }

  private fun isAncestorOfSelf(candidate: View): Boolean {
    var current: Any? = parent
    while (current is View) {
      if (current === candidate) return true
      current = current.parent
    }
    return false
  }

  private fun extractBlurTarget(view: View?): BlurTarget? {
    return when (view) {
      is LiquidGlassTargetView -> view.blurTarget
      is BlurTarget -> view
      is ViewGroup -> {
        if (view.childCount > 0) {
          val firstChildParent = view.getChildAt(0)?.parent
          if (firstChildParent is BlurTarget) firstChildParent else null
        } else {
          null
        }
      }
      else -> null
    }
  }

  /**
   * Resolves the page's BlurTarget via explicit React tag first, then falls back to
   * walking up the native Android ancestor chain to locate the sibling LiquidGlassTargetView.
   * Skips any ancestor BlurTarget to avoid recursive RenderNode capture.
   */
  private fun findNearestBlurTarget(): BlurTarget? {
    var current: ViewGroup? = parent as? ViewGroup
    var depth = 0
    while (current != null && depth < 48) {
      for (i in 0 until current.childCount) {
        val child = current.getChildAt(i)
        if (child === this) continue
        val candidate = when (child) {
          is LiquidGlassTargetView -> child.blurTarget
          is BlurTarget -> child
          else -> null
        }
        if (candidate != null && candidate.rootView === this.rootView && !isAncestorOfSelf(candidate)) {
          return candidate
        }
      }
      current = current.parent as? ViewGroup
      depth++
    }
    return null
  }

  private fun resolveBlurTarget(targetId: Int?): BlurTarget? {
    if (targetId != null) {
      val byId = extractBlurTarget(appContext.findView<View>(targetId))
      if (byId != null && byId.rootView === this.rootView && !isAncestorOfSelf(byId)) {
        return byId
      }
    }
    if (allowTargetLookup && isAttachedToWindow) {
      return findNearestBlurTarget()
    }
    return null
  }

  private fun observeTarget(nextTarget: BlurTarget?) {
    if (observedTarget === nextTarget) return
    observedTarget?.removeOnLayoutChangeListener(targetLayoutListener)
    observedTarget = nextTarget
    nextTarget?.addOnLayoutChangeListener(targetLayoutListener)
  }

  private fun scheduleBindRetry() {
    if (bindRetryScheduled || !isAttachedToWindow || bindRetryCount >= MAX_BIND_RETRIES) {
      return
    }
    bindRetryScheduled = true
    bindRetryCount++
    postOnAnimation(retryBindRunnable)
  }

  private fun resolveAndConfigure(allowRetry: Boolean) {
    if (preset == "lens") {
      removeCallbacks(retryBindRunnable)
      removeCallbacks(postBindRefreshRunnable)
      bindRetryScheduled = false
      bindRetryCount = 0
      observeTarget(null)
      targetView = null
      disableSharpBlur()
      disablePrimaryBlur()
      agslActive = false
      if (Build.VERSION.SDK_INT >= 31) setRenderEffect(null)
      return
    }
    val currentTarget = targetView
    if (currentTarget == null || !currentTarget.isAttachedToWindow || isAncestorOfSelf(currentTarget)) {
      targetView = resolveBlurTarget(blurTargetId)
    }
    observeTarget(targetView)
    configureBlurTarget()
    if (!isShown || windowVisibility != View.VISIBLE) {
      sharpBlurView.setBlurAutoUpdate(false)
      sharpBlurView.setBlurEnabled(false)
      blurView.setBlurAutoUpdate(false)
      blurView.setBlurEnabled(false)
      blurCaptureEnabled = false
      lastCapturedTargetGen = 0
      needsWakeRefresh = true
      observeCaptureGeometry(false)
    } else if (samplingPaused) {
      sharpBlurView.setBlurAutoUpdate(false)
      blurView.setBlurAutoUpdate(false)
      observeCaptureGeometry(false)
    }
    applyRenderEffect()

    val target = targetView
    if (allowRetry && isAttachedToWindow && Build.VERSION.SDK_INT >= 31 && qualityTier != "none") {
      if (target == null || !target.isAttachedToWindow || target.width <= 0 || target.height <= 0) {
        if (isShown && windowVisibility == View.VISIBLE) {
          scheduleBindRetry()
        } else {
          needsWakeRefresh = true
        }
      }
    }
  }

  private fun disableSharpBlur() {
    sharpBlurView.setBlurAutoUpdate(false)
    sharpBlurView.setBlurEnabled(false)
    sharpBlurView.visibility = View.GONE
    configuredSharpTarget = null
    if (blurView.visibility != View.VISIBLE) {
      blurCaptureEnabled = false
      lastCapturedTargetGen = 0
      observeCaptureGeometry(false, resetCoords = true)
    }
  }

  private fun disablePrimaryBlur() {
    blurView.setBlurAutoUpdate(false)
    blurView.setBlurEnabled(false)
    blurView.visibility = View.GONE
    configuredTarget = null
    configuredBlurPrismMode = null
    configuredFrameClear = null
    if (sharpBlurView.visibility != View.VISIBLE) {
      blurCaptureEnabled = false
      lastCapturedTargetGen = 0
      observeCaptureGeometry(false, resetCoords = true)
    }
  }

  private fun ensureSharpBlur(target: BlurTarget) {
    val canShow = isAttachedToWindow && isShown && windowVisibility == View.VISIBLE
    val autoUpdate = !samplingPaused && canShow
    var newlyConfigured = false
    if (configuredSharpTarget !== target) {
      if (configuredSharpTarget != null) {
        sharpBlurView.setBlurAutoUpdate(false)
      }
      sharpBlurView.setupWith(target, 1f, false)
        .setBlurRadius(0.05f)
      sharpBlurView.setOverlayColor(Color.TRANSPARENT)
      configuredSharpTarget = target
      lastCapturedTargetGen = 0
      newlyConfigured = true
    } else {
      sharpBlurView.setBlurRadius(0.05f)
    }
    sharpBlurView.setBlurAutoUpdate(autoUpdate)
    sharpBlurView.alpha = 1f
    sharpBlurView.visibility = View.VISIBLE
    sharpBlurView.setBlurEnabled(canShow)
    if (canShow) {
      blurCaptureEnabled = true
      syncChildBlurBounds()
    } else {
      needsWakeRefresh = true
    }
    if (samplingPaused && (newlyConfigured || !hasValidCapturedFrame(target))) {
      needsWakeRefresh = true
    }
    val targetNotDrawnYet = target is UIManagerCompatibleLiquidBlurTarget && target.drawGeneration == 0
    if (canShow && !samplingPaused &&
        ((newlyConfigured &&
          (target.width <= 0 || target.height <= 0 || targetNotDrawnYet || !sharpBlurView.isAttachedToWindow)) ||
          (width > 0 && height > 0 && !hasValidCapturedFrame(target)))) {
      schedulePostBindRefresh()
    }
  }

  private fun ensurePrimaryBlur(
    target: BlurTarget,
    decorBg: android.graphics.drawable.Drawable?,
    radiusValue: Float,
    alphaValue: Float,
    prismMode: Boolean
  ) {
    val canShow = isAttachedToWindow && isShown && windowVisibility == View.VISIBLE
    val autoUpdate = !samplingPaused && canShow
    var newlyConfigured = false
    if (configuredTarget !== target || configuredBlurPrismMode != prismMode ||
        configuredFrameClear !== decorBg) {
      if (configuredTarget != null) {
        blurView.setBlurAutoUpdate(false)
      }
      val facade = if (prismMode) {
        blurView.setupWith(target, 1f, false)
      } else {
        blurView.setupWith(target)
      }
      facade.setBlurRadius(radiusValue)
      if (decorBg != null) {
        facade.setFrameClearDrawable(decorBg)
      }
      blurView.setOverlayColor(Color.TRANSPARENT)
      configuredTarget = target
      configuredBlurPrismMode = prismMode
      configuredFrameClear = decorBg
      lastCapturedTargetGen = 0
      newlyConfigured = true
    } else {
      blurView.setBlurRadius(radiusValue)
    }
    blurView.setBlurAutoUpdate(autoUpdate)
    blurView.alpha = alphaValue
    blurView.visibility = View.VISIBLE
    blurView.setBlurEnabled(canShow)
    if (canShow) {
      blurCaptureEnabled = true
      syncChildBlurBounds()
    } else {
      needsWakeRefresh = true
    }
    if (samplingPaused && (newlyConfigured || !hasValidCapturedFrame(target))) {
      needsWakeRefresh = true
    }
    val targetNotDrawnYet = target is UIManagerCompatibleLiquidBlurTarget && target.drawGeneration == 0
    if (canShow && !samplingPaused &&
        ((newlyConfigured &&
          (target.width <= 0 || target.height <= 0 || targetNotDrawnYet || !blurView.isAttachedToWindow)) ||
          (width > 0 && height > 0 && !hasValidCapturedFrame(target)))) {
      schedulePostBindRefresh()
    }
  }

  private fun schedulePostBindRefresh(force: Boolean = false) {
    if (!isAttachedToWindow) return
    if (force) forcePostBindRefresh = true
    postBindFollowUpCount = 0
    removeCallbacks(postBindRefreshRunnable)
    postOnAnimation(postBindRefreshRunnable)
  }

  private fun captureClearColor(target: BlurTarget): ColorDrawable {
    frameClearDrawable.color = Color.rgb(
      tintRgba[0].coerceIn(0f, 1f),
      tintRgba[1].coerceIn(0f, 1f),
      tintRgba[2].coerceIn(0f, 1f)
    )
    frameClearDrawable.setBounds(0, 0, target.width, target.height)
    return frameClearDrawable
  }

  private fun configureBlurTarget() {
    val target = targetView
    if (target == null || Build.VERSION.SDK_INT < 31 || qualityTier == "none") {
      disableSharpBlur()
      disablePrimaryBlur()
      return
    }
    if (!isAttachedToWindow || !target.isAttachedToWindow) {
      return
    }

    if (preset == "legacy") {
      disableSharpBlur()
      val clampedRadius = blurRadiusDp.coerceIn(1f, 25f)
      ensurePrimaryBlur(target, captureClearColor(target), clampedRadius, 1f, prismMode = false)
    } else {
      val density = resources.displayMetrics.density.coerceAtLeast(1f)
      val isUltra = qualityTier == "ultra"
      val effectiveHaze = if (isUltra) haze.coerceIn(0f, 1f) else 0f
      val useTwoStage = effectiveHaze > 0.001f && blurRadiusDp <= 0.5f && hazeBlur > 0.1f
      val isSharpOnly = blurRadiusDp <= 0.1f && effectiveHaze <= 0.001f

      if (isSharpOnly) {
        ensureSharpBlur(target)
        disablePrimaryBlur()
      } else if (useTwoStage) {
        ensureSharpBlur(target)
        val hazePx = (hazeBlur * density).coerceIn(0.5f, 150f)
        ensurePrimaryBlur(target, null, hazePx, effectiveHaze, prismMode = true)
      } else {
        disableSharpBlur()
        val singleDp = if (haze > 0.001f && hazeBlur > 0.1f) hazeBlur else blurRadiusDp
        val singlePx = (singleDp * density).coerceIn(0.05f, 150f)
        val clear = if (stabilizesCapture) captureClearColor(target) else null
        ensurePrimaryBlur(target, clear, singlePx, 1f, prismMode = true)
      }
    }

    observeCaptureGeometry(
      !samplingPaused && blurCaptureEnabled && preset != "lens" &&
        (configuredTarget === target || configuredSharpTarget === target)
    )
    if (blurCaptureEnabled && !samplingPaused && target.width > 0 && target.height > 0 &&
        (target !is UIManagerCompatibleLiquidBlurTarget ||
          target.drawGeneration == 0 ||
          !hasValidCapturedFrame(target))) {
      requestTargetInvalidate(target)
    }
    if (sharpBlurView.visibility == View.VISIBLE) sharpBlurView.invalidate()
    if (blurView.visibility == View.VISIBLE) blurView.invalidate()
  }

  fun syncGlassState() {
    if (samplingPaused && (configuredTarget != null || configuredSharpTarget != null)) {
      if (blurCaptureEnabled && !structuralDirty && !renderEffectDirty) {
        if (!hasValidCapturedFrame()) {
          needsWakeRefresh = true
        }
        return
      }
    }
    val needsRecovery = !blurCaptureEnabled && isAttachedToWindow && isShown &&
      windowVisibility == View.VISIBLE && preset != "lens" && qualityTier != "none"
    if (!structuralDirty && !needsRecovery) {
      if (preset == "lens") {
        if (!lensAsleep) invalidate()
      } else {
        applyRenderEffect()
        if (samplingPaused) {
          if (sharpBlurView.visibility == View.VISIBLE) sharpBlurView.invalidate()
          if (blurView.visibility == View.VISIBLE) blurView.invalidate()
          invalidate()
          if (blurCaptureEnabled && isShown && windowVisibility == View.VISIBLE) {
            if (hasValidCapturedFrame()) {
              needsWakeRefresh = false
              syncPausedSnapshot()
            } else {
              needsWakeRefresh = true
            }
          }
        }
      }
      return
    }
    structuralDirty = false
    needsClipUpdate = true
    if (lensAsleep) {
      removeCallbacks(retryBindRunnable)
      removeCallbacks(postBindRefreshRunnable)
      bindRetryScheduled = false
      bindRetryCount = 0
      observeTarget(null)
      disableSharpBlur()
      disablePrimaryBlur()
      agslActive = false
      if (Build.VERSION.SDK_INT >= 31) setRenderEffect(null)
      visibility = View.INVISIBLE
      return
    }
    if (visibility != View.VISIBLE) visibility = View.VISIBLE
    resolveAndConfigure(allowRetry = true)
    if (refreshRequested) {
      refreshRequested = false
      schedulePostBindRefresh(force = true)
    }
    if (samplingPaused && blurCaptureEnabled && isShown && windowVisibility == View.VISIBLE) {
      if (hasValidCapturedFrame()) {
        needsWakeRefresh = false
        syncPausedSnapshot()
      } else {
        needsWakeRefresh = true
      }
    }
    invalidate()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    bindRetryCount = 0
    postBindFollowUpCount = 0
    forcePostBindRefresh = false
    blurCaptureEnabled = false
    lastCapturedTargetGen = 0
    lastCapturedWidth = -1
    lastCapturedHeight = -1
    configuredTarget = null
    configuredSharpTarget = null
    configuredBlurPrismMode = null
    renderEffectDirty = true
    lastEffectWidth = -1
    lastEffectHeight = -1
    resolveAndConfigure(allowRetry = true)
  }

  override fun onDetachedFromWindow() {
    removeCallbacks(retryBindRunnable)
    removeCallbacks(postBindRefreshRunnable)
    bindRetryScheduled = false
    postBindFollowUpCount = 0
    forcePostBindRefresh = false
    blurCaptureEnabled = false
    lastCapturedTargetGen = 0
    lastCapturedWidth = -1
    lastCapturedHeight = -1
    observeTarget(null)
    observeCaptureGeometry(false, resetCoords = true)
    disableSharpBlur()
    disablePrimaryBlur()
    agslActive = false
    lastEffectWidth = -1
    lastEffectHeight = -1
    if (Build.VERSION.SDK_INT >= 31) {
      setRenderEffect(null)
    }
    lensShellPaint.shader = null
    targetView = null
    super.onDetachedFromWindow()
  }

  override fun onVisibilityAggregated(isVisible: Boolean) {
    super.onVisibilityAggregated(isVisible)
    if (!isVisible) {
      sharpBlurView.setBlurAutoUpdate(false)
      sharpBlurView.setBlurEnabled(false)
      blurView.setBlurAutoUpdate(false)
      blurView.setBlurEnabled(false)
      blurCaptureEnabled = false
      lastCapturedTargetGen = 0
      observeCaptureGeometry(false)
      needsWakeRefresh = true
      return
    }
    if (!lensAsleep && (configuredTarget != null || configuredSharpTarget != null || preset != "lens")) {
      bindRetryCount = 0
      if (!samplingPaused) needsWakeRefresh = false
      resolveAndConfigure(allowRetry = true)
      syncChildBlurBounds()
      if (samplingPaused) {
        if (!hasValidCapturedFrame()) needsWakeRefresh = true
      } else if (width > 0 && height > 0 && !hasValidCapturedFrame()) {
        schedulePostBindRefresh(force = true)
      }
    }
    // Kept-mounted tabs may become visible without a new layout or target bind.
    if (sharpBlurView.visibility == View.VISIBLE) sharpBlurView.invalidate()
    if (blurView.visibility == View.VISIBLE) blurView.invalidate()
    invalidate()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    needsClipUpdate = true
    renderEffectDirty = true
    if (w > 0 && h > 0 && isAttachedToWindow && !lensAsleep) {
      val needsTargetBind =
        (configuredTarget == null && configuredSharpTarget == null) ||
          (!blurCaptureEnabled && isShown && windowVisibility == View.VISIBLE)
      if (needsTargetBind && preset != "lens") {
        resolveAndConfigure(allowRetry = true)
      } else {
        if (sharpBlurView.visibility == View.VISIBLE) sharpBlurView.invalidate()
        if (blurView.visibility == View.VISIBLE) blurView.invalidate()
        applyRenderEffect()
      }
      syncChildBlurBounds()
      if (samplingPaused) {
        needsWakeRefresh = true
      } else if (preset != "lens" && !hasValidCapturedFrame()) {
        schedulePostBindRefresh()
      }
    }
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    // ExpoView is a LinearLayout. The sharp and frosted captures occupy the same frame.
    val w = right - left
    val h = bottom - top
    val childSizeChanged =
      (sharpBlurView.visibility == View.VISIBLE && (sharpBlurView.width != w || sharpBlurView.height != h)) ||
        (blurView.visibility == View.VISIBLE && (blurView.width != w || blurView.height != h))
    val widthSpec = MeasureSpec.makeMeasureSpec(w, MeasureSpec.EXACTLY)
    val heightSpec = MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY)
    sharpBlurView.measure(widthSpec, heightSpec)
    blurView.measure(widthSpec, heightSpec)
    sharpBlurView.layout(0, 0, w, h)
    blurView.layout(0, 0, w, h)
    if ((changed || childSizeChanged) && w > 0 && h > 0 && isAttachedToWindow) {
      if (samplingPaused) {
        needsWakeRefresh = true
      } else {
        if (sharpBlurView.visibility == View.VISIBLE) sharpBlurView.invalidate()
        if (blurView.visibility == View.VISIBLE) blurView.invalidate()
        if (preset != "lens" && !hasValidCapturedFrame()) {
          schedulePostBindRefresh()
        }
      }
    }
  }

  private fun recordValidDrawCapture() {
    if (!blurCaptureEnabled || !isShown || windowVisibility != View.VISIBLE ||
        width <= 0 || height <= 0 || !hasValidChildBounds()) {
      return
    }
    if (Build.VERSION.SDK_INT >= 33 && !agslFailed && !agslActive) return
    val target = configuredTarget ?: configuredSharpTarget ?: return
    if (!target.isAttachedToWindow || target.width <= 0 || target.height <= 0) return
    val gen = (target as? UIManagerCompatibleLiquidBlurTarget)?.drawGeneration ?: 1
    if (gen > 0) {
      lastCapturedTargetGen = gen
      lastCapturedWidth = width
      lastCapturedHeight = height
    }
  }

  override fun draw(canvas: Canvas) {
    if (preset == "lens") {
      if (!lensAsleep && qualityTier != "none") drawLensShell(canvas)
      return
    }
    if (width > 0 && height > 0 && !hasValidChildBounds()) {
      syncChildBlurBounds()
    }
    // When AGSL is active, the shader itself performs smooth subpixel SDF clipping.
    // On API 31-32 fallback or qualityTier == "none", clip via rounded rect Path.
    if (agslActive || cornerRadiusDp <= 0f) {
      super.draw(canvas)
      recordValidDrawCapture()
      return
    }
    if (needsClipUpdate) {
      val rPx = cornerRadiusDp * resources.displayMetrics.density
      clipRect.set(0f, 0f, width.toFloat(), height.toFloat())
      clipPath.reset()
      clipPath.addRoundRect(clipRect, rPx, rPx, Path.Direction.CW)
      needsClipUpdate = false
    }
    val save = canvas.save()
    canvas.clipPath(clipPath)
    super.draw(canvas)
    canvas.restoreToCount(save)
    recordValidDrawCapture()
  }

  private fun drawLensShell(canvas: Canvas) {
    val radius = cornerRadiusDp * resources.displayMetrics.density
    val fillAlpha = if (isDarkMode) 0.08f else 0.12f
    if (Build.VERSION.SDK_INT >= 33 && canvas.isHardwareAccelerated &&
        !lensShellShaderFailed && drawAgslLensShell(canvas, radius, fillAlpha)) return

    lensShellPaint.shader = null
    lensShellPaint.color = Color.WHITE
    lensShellPaint.alpha = (255f * fillAlpha * lensLift).toInt()
    canvas.drawRoundRect(0f, 0f, width.toFloat(), height.toFloat(), radius, radius, lensShellPaint)
    lensShellPaint.style = Paint.Style.STROKE
    lensShellPaint.strokeWidth = 1f
    lensShellPaint.alpha = (255f * (if (isDarkMode) 0.28f else 0.45f) * lensLift).toInt()
    canvas.drawRoundRect(0.5f, 0.5f, width - 0.5f, height - 0.5f, radius, radius, lensShellPaint)
    lensShellPaint.style = Paint.Style.FILL
  }

  @RequiresApi(33)
  private fun drawAgslLensShell(canvas: Canvas, radius: Float, fillAlpha: Float): Boolean {
    return try {
      val shader = (cachedLensShellShader as? RuntimeShader) ?: RuntimeShader(LENS_SHELL_AGSL).also {
        cachedLensShellShader = it
      }
      shader.setFloatUniform("size", width.toFloat(), height.toFloat())
      shader.setFloatUniform("radius", radius)
      shader.setFloatUniform("density", resources.displayMetrics.density)
      shader.setFloatUniform("lift", lensLift)
      shader.setFloatUniform("fillAlpha", fillAlpha)
      shader.setFloatUniform("rimStrength", rimStrength.coerceIn(0f, 1.5f))
      shader.setFloatUniform("rimWidth", rimWidth.coerceIn(0.1f, 10f))
      shader.setFloatUniform("hairline", hairline.coerceIn(0f, 1f))
      shader.setFloatUniform("hairlineSide", hairlineSide.coerceIn(-1f, 1f))
      shader.setFloatUniform("dispersion", if (qualityTier == "ultra") dispersion.coerceIn(0f, 1f) else 0f)
      lensShellPaint.alpha = 255
      lensShellPaint.shader = shader
      canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), lensShellPaint)
      true
    } catch (error: IllegalArgumentException) {
      android.util.Log.w("DarkStudyLiquidGlass", "Lens shell shader fell back to rounded drawing", error)
      lensShellShaderFailed = true
      false
    }
  }

  private fun applyRenderEffect() {
    if (preset == "lens" || Build.VERSION.SDK_INT < 31 || width <= 0 || height <= 0) {
      return
    }
    if (qualityTier == "none" || lensAsleep) {
      agslActive = false
      renderEffectDirty = false
      lastEffectWidth = -1
      lastEffectHeight = -1
      setRenderEffect(null)
      return
    }
    if (!renderEffectDirty && lastEffectWidth == width && lastEffectHeight == height &&
        (agslActive || Build.VERSION.SDK_INT < 33 || agslFailed)) {
      return
    }
    if (Build.VERSION.SDK_INT >= 33 && !agslFailed) {
      val ok = if (preset == "legacy") applyAgslLiquidGlass() else applyPrismAgslLiquidGlass()
      if (ok) {
        agslActive = true
        renderEffectDirty = false
        lastEffectWidth = width
        lastEffectHeight = height
        return
      }
    }
    agslActive = false
    renderEffectDirty = false
    lastEffectWidth = width
    lastEffectHeight = height
    applyApi31VibrancyFallback()
  }

  @RequiresApi(33)
  private fun applyAgslLiquidGlass(): Boolean {
    return try {
      val shader = (cachedShader as? RuntimeShader) ?: RuntimeShader(LIQUID_GLASS_AGSL).also {
        cachedShader = it
      }
      val density = resources.displayMetrics.density
      shader.setFloatUniform("size", width.toFloat(), height.toFloat())
      shader.setFloatUniform("radius", cornerRadiusDp * density)
      shader.setFloatUniform("density", density)
      shader.setFloatUniform("isDark", if (isDarkMode) 1f else 0f)
      shader.setFloatUniform("tintColor", tintRgba[0], tintRgba[1], tintRgba[2], tintRgba[3])
      shader.setFloatUniform("accentColor", accentRgb[0], accentRgb[1], accentRgb[2])
      shader.setFloatUniform("reflectionTint", reflectionRgb[0], reflectionRgb[1], reflectionRgb[2])
      shader.setFloatUniform("refractionStrength", refractionStrength.coerceIn(0f, 2f))
      shader.setFloatUniform("dispersion", dispersion.coerceIn(0f, 1.5f))
      shader.setFloatUniform("saturation", saturation.coerceIn(0.8f, 2.0f))
      shader.setFloatUniform("rimStrength", rimStrength.coerceIn(0f, 1.5f))
      shader.setFloatUniform("reflectionStrength", reflectionStrength.coerceIn(0f, 1.5f))
      shader.setFloatUniform("luminanceLift", luminanceLift.coerceIn(0f, 0.7f))
      setRenderEffect(RenderEffect.createRuntimeShaderEffect(shader, "backdrop"))
      true
    } catch (_: Throwable) {
      agslFailed = true
      false
    }
  }

  @RequiresApi(33)
  private fun applyPrismAgslLiquidGlass(): Boolean {
    val s = if (preset == "lens") lensLift else 1f
    if (s <= LENS_SLEEP_THRESHOLD) {
      setRenderEffect(null)
      return false
    }
    return try {
      val shader = (cachedPrismShader as? RuntimeShader) ?: RuntimeShader(PRISM_LIQUID_GLASS_AGSL).also {
        cachedPrismShader = it
      }
      val density = resources.displayMetrics.density.coerceAtLeast(1f)
      val isStandard = qualityTier == "standard"
      val effectiveDispersion = if (isStandard) 0f else dispersion.coerceIn(0f, 12f)
      val effectiveRimBlur = if (isStandard) 0f else rimBlur.coerceIn(0f, 6f)
      val effectiveHairlineSide = (if (hairlineSide >= 0f) hairlineSide else hairline).coerceIn(0f, 1f)

      shader.setFloatUniform("size", width.toFloat(), height.toFloat())
      shader.setFloatUniform("radius", cornerRadiusDp * density)
      shader.setFloatUniform("density", density)
      shader.setFloatUniform("tintColor", tintRgba[0], tintRgba[1], tintRgba[2], tintRgba[3])
      shader.setFloatUniform("stabilizeCoverage", if (stabilizesCapture) 1f else 0f)
      shader.setFloatUniform("bevel", bevel.coerceIn(0.5f, 64f))
      shader.setFloatUniform("refractionDepth", refractionDepth.coerceIn(-24f, 120f) * s)
      shader.setFloatUniform("saturation", saturation.coerceIn(0.5f, 3.2f))
      shader.setFloatUniform("brightness", 1f + (brightness.coerceIn(0.5f, 2.5f) - 1f) * s)
      shader.setFloatUniform("contrast", contrast.coerceIn(-1f, 1f))
      shader.setFloatUniform("rimStrength", rimStrength.coerceIn(0f, 1.5f) * s)
      shader.setFloatUniform("rimWidth", rimWidth.coerceIn(0.1f, 10f))
      shader.setFloatUniform("rimTail", rimTail.coerceIn(0f, 1f))
      shader.setFloatUniform("rimFocus", rimFocus.coerceIn(0f, 1f))
      shader.setFloatUniform("rimAdded", rimAdded.coerceIn(0f, 1f))
      shader.setFloatUniform("endShade", endShade.coerceIn(0f, 0.5f) * s)
      shader.setFloatUniform("dispersion", effectiveDispersion * s)
      shader.setFloatUniform("rimBlur", effectiveRimBlur * s)
      shader.setFloatUniform("hairline", hairline.coerceIn(0f, 1f) * s)
      shader.setFloatUniform("hairlineSide", effectiveHairlineSide * s)
      shader.setFloatUniform("alertShine", alertShine.coerceIn(0f, 1f))
      shader.setFloatUniform("glowParams", glowX, glowY, glowStrength.coerceIn(0f, 1f), glowReach.coerceAtLeast(1f))
      shader.setFloatUniform("glowWash", glowWash.coerceIn(0f, 1f))
      shader.setFloatUniform("lensZoom", 1f + (lensZoom.coerceIn(1f, 1.45f) - 1f) * s)
      setRenderEffect(RenderEffect.createRuntimeShaderEffect(shader, "backdrop"))
      true
    } catch (_: Throwable) {
      agslFailed = true
      false
    }
  }

  @RequiresApi(31)
  private fun applyApi31VibrancyFallback() {
    val matrix = ColorMatrix().apply {
      setSaturation(saturation.coerceIn(1.0f, 1.8f))
      if (preset != "legacy" && brightness != 1f) {
        val s = if (preset == "lens") lensLift else 1f
        val scale = 1f + (brightness.coerceIn(0.95f, 1.25f) - 1f) * s
        val scaleMatrix = ColorMatrix().apply { setScale(scale, scale, scale, 1f) }
        postConcat(scaleMatrix)
      }
    }
    setRenderEffect(RenderEffect.createColorFilterEffect(ColorMatrixColorFilter(matrix)))
  }

  companion object {
    private const val MAX_BIND_RETRIES = 48
    private const val LENS_SLEEP_THRESHOLD = 0.001f
    private val pendingTargets: MutableSet<BlurTarget> = Collections.newSetFromMap(WeakHashMap())

    internal fun clearPendingTargetInvalidate(target: BlurTarget) {
      pendingTargets.remove(target)
    }

    private fun requestTargetInvalidate(target: BlurTarget) {
      if (!target.isAttachedToWindow || target.width <= 0 || target.height <= 0) return
      if (!pendingTargets.add(target)) return
      target.invalidate()
      target.post { pendingTargets.remove(target) }
      android.view.Choreographer.getInstance().postFrameCallback {
        pendingTargets.remove(target)
      }
    }
  }
}

private const val LENS_SHELL_AGSL = """
  uniform float2 size;
  uniform float radius;
  uniform float density;
  uniform float lift;
  uniform float fillAlpha;
  uniform float rimStrength;
  uniform float rimWidth;
  uniform float hairline;
  uniform float hairlineSide;
  uniform float dispersion;

  half4 main(float2 p) {
    float2 halfSize = size * 0.5;
    float r = clamp(radius, 0.0, min(halfSize.x, halfSize.y));
    float2 centered = p - halfSize;
    float2 q = abs(centered) - (halfSize - r);
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    float aa = 1.0 - smoothstep(-0.75, 0.75, d);
    float depth = max(-d, 0.0);
    float diagonal = clamp(0.5 + dot(centered / max(halfSize, float2(1.0)), float2(0.25, 0.25)), 0.0, 1.0);
    float glint = pow(abs(2.0 * diagonal - 1.0), 1.5);
    float rim = 1.0 - smoothstep(0.0, max(rimWidth * density, 1.0), depth);
    float line = (1.0 - smoothstep(0.5, 1.5, depth)) * hairline;
    float side = mix(1.0 - diagonal, diagonal, clamp((hairlineSide + 1.0) * 0.5, 0.0, 1.0));
    float bevel = (1.0 - smoothstep(0.0, 4.0 * density, depth)) * 0.035;
    float alpha = aa * lift * clamp(fillAlpha + bevel + rim * rimStrength * (0.16 + 0.62 * glint) + line * side * 0.3, 0.0, 0.8);
    float3 color = mix(float3(1.0), mix(float3(0.74, 0.89, 1.0), float3(1.0, 0.93, 0.79), diagonal), rim * dispersion * 0.45);
    return half4(color * alpha, alpha);
  }
"""

private const val LIQUID_GLASS_AGSL = """
  uniform shader backdrop;
  uniform float2 size;
  uniform float radius;
  uniform float density;
  uniform float isDark;
  uniform float4 tintColor;
  uniform float3 accentColor;
  uniform float3 reflectionTint;
  uniform float refractionStrength;
  uniform float dispersion;
  uniform float saturation;
  uniform float rimStrength;
  uniform float reflectionStrength;
  uniform float luminanceLift;

  half4 main(float2 fragCoord) {
    float2 halfSize = size * 0.5;
    float minHalf = max(min(halfSize.x, halfSize.y), 1.0);
    float r = clamp(radius, 0.0, minHalf);
    float2 p = fragCoord - halfSize;
    float2 q = abs(p) - (halfSize - float2(r));
    float2 cornerVec = max(q, float2(0.0));
    float cornerLen = length(cornerVec);
    float d = cornerLen + min(max(q.x, q.y), 0.0) - r;

    float aa = smoothstep(0.65, -0.65, d);
    if (aa <= 0.001) {
      return half4(0.0);
    }

    // Smooth outward normal with seamless interior transition (no 45-deg crease).
    float2 edgeBlend = float2(
      smoothstep(q.y - 2.0 * density, q.y + 2.0 * density, q.x),
      smoothstep(q.x - 2.0 * density, q.x + 2.0 * density, q.y)
    );
    float2 innerDir = normalize(edgeBlend + float2(0.0001));
    float2 rawDir = cornerLen > 0.001 ? (cornerVec / cornerLen) : innerDir;
    float2 sgn = float2(p.x >= 0.0 ? 1.0 : -1.0, p.y >= 0.0 ? 1.0 : -1.0);
    float2 n = sgn * rawDir;

    // Curved convex bevel lens refraction + subtle chromatic dispersion along edges.
    float bevelWidth = clamp(13.5 * density, 5.0 * density, minHalf * 0.58);
    float depth = max(-d, 0.0);
    float t = clamp(depth / max(bevelWidth, 0.001), 0.0, 1.0);
    float edgeCurve = pow(max(1.0 - t, 0.0001), 2.15);
    float bendPx = bevelWidth * 0.56 * refractionStrength * edgeCurve;
    float dispPx = 2.0 * density * dispersion * edgeCurve;

    float2 minBound = float2(1.0);
    float2 maxBound = max(size - float2(1.0), minBound);
    float2 basePos = fragCoord - n * bendPx;
    float2 posR = clamp(basePos - n * dispPx, minBound, maxBound);
    float2 posG = clamp(basePos, minBound, maxBound);
    float2 posB = clamp(basePos + n * dispPx, minBound, maxBound);

    float4 sampleR = float4(backdrop.eval(posR));
    float4 sampleG = float4(backdrop.eval(posG));
    float4 sampleB = float4(backdrop.eval(posB));
    float3 coverage = clamp(float3(sampleR.a, sampleG.a, sampleB.a), 0.0, 1.0);
    float3 col = float3(sampleR.r, sampleG.g, sampleB.b) + tintColor.rgb * (1.0 - coverage);

    // Vibrancy / saturation boost so blurred colors transmit vividly without turning gray.
    float luma = dot(col, float3(0.2126, 0.7152, 0.0722));
    col = clamp(mix(float3(luma), col, saturation), 0.0, 1.0);

    float2 uv = fragCoord / max(size, float2(1.0));
    if (isDark < 0.5) {
      // Light mode: adaptive shadow lift keeps dark text legible while bright hues pass clearly.
      float shadowLift = (1.0 - luma) * luminanceLift;
      col = mix(col, float3(0.985, 0.992, 1.0), clamp(shadowLift, 0.0, 0.42));
      col = mix(col, tintColor.rgb, tintColor.a);
      // Gentle physical thickness tone across the pane so light glass reads as tangible crystal.
      float bodyGrad = clamp(uv.x * 0.35 + uv.y * 0.65, 0.0, 1.0);
      col = mix(col, col * (0.955 + 0.045 * (1.0 - bodyGrad)) + accentColor * 0.025, 0.35);
    } else {
      // Dark mode: luminous vibrant transmission like HyperOS Control Center.
      col = clamp(col * (1.06 + luminanceLift * 0.35) + float3(0.015), 0.0, 1.0);
      col = mix(col, tintColor.rgb, tintColor.a);
    }

    // Opposing diagonal light vectors (iconic top-left + bottom-right liquid glass speculars).
    float2 keyLight = normalize(float2(-0.68, -0.73));
    float2 bounceLight = normalize(float2(0.66, 0.75));
    float keyDot = max(dot(n, keyLight), 0.0);
    float bounceDot = max(dot(n, bounceLight), 0.0);

    // 1) Glossy glass surface reflection sweep across upper-left pane.
    float diag = uv.x * 0.52 + uv.y * 0.85;
    float topSheen = smoothstep(0.62, 0.0, diag);
    float glossRibbon = exp(-pow((diag - 0.18) / 0.14, 2.0)) * 0.45;
    float surfaceRefl = (topSheen * 0.55 + glossRibbon) * reflectionStrength;
    float3 reflCol = mix(float3(1.0), reflectionTint, 0.25);
    float reflGain = isDark < 0.5 ? 0.23 : 0.11;
    col = mix(col, reflCol, clamp(surfaceRefl * reflGain, 0.0, 0.34));

    // 2) Inner bevel caustic glow (internal light reflection hugging the curved edge).
    float causticFalloff = exp(-depth / max(4.6 * density, 0.001));
    float causticDir = 0.20
      + pow(max(keyDot, 0.0001), 1.45) * 0.85
      + pow(max(bounceDot, 0.0001), 1.80) * 0.52;
    float causticAmt = causticFalloff * causticDir * reflectionStrength * (isDark < 0.5 ? 0.25 : 0.22);
    float3 causticCol = mix(float3(1.0), mix(col, accentColor, 0.45) * 0.35 + 0.72, 0.38);
    col = clamp(col + causticCol * causticAmt, 0.0, 1.0);

    // 3) Razor-sharp specular rim highlight around the glass perimeter.
    float rimCenter = 0.85 * density;
    float rimWidth = 0.85 * density;
    float rimLine = exp(-pow((depth - rimCenter) / max(rimWidth, 0.001), 2.0));
    float rimDir = 0.26
      + pow(max(keyDot, 0.0001), 1.55) * 0.92
      + pow(max(bounceDot, 0.0001), 1.95) * 0.68;
    float rimAlpha = clamp(rimLine * rimDir * rimStrength, 0.0, 0.96);
    float3 rimCol = mix(float3(1.0), mix(col, reflectionTint, 0.40) * 0.25 + 0.80, 0.24);
    col = mix(col, rimCol, rimAlpha);

    // 4) Light-mode subtle outer bevel definition on shadow-facing side so glass pops on pale themes.
    if (isDark < 0.5 && rimStrength > 0.01) {
      float outerLine = exp(-pow(depth / max(0.85 * density, 0.001), 2.0));
      float shadowSide = clamp(1.0 - keyDot * 0.85 - bounceDot * 0.35, 0.18, 1.0);
      float3 edgeTone = mix(float3(0.42, 0.50, 0.62), accentColor * 0.52, 0.42);
      col = mix(col, edgeTone, clamp(outerLine * shadowSide * 0.20 * min(rimStrength, 1.0), 0.0, 0.24));
    }

    return half4(clamp(col, 0.0, 1.0) * aa, aa);
  }
"""

private const val PRISM_LIQUID_GLASS_AGSL = """
  uniform shader backdrop;
  uniform float2 size;
  uniform float radius;
  uniform float density;
  uniform float4 tintColor;
  uniform float stabilizeCoverage;
  uniform float bevel;
  uniform float refractionDepth;
  uniform float saturation;
  uniform float brightness;
  uniform float contrast;
  uniform float rimStrength;
  uniform float rimWidth;
  uniform float rimTail;
  uniform float rimFocus;
  uniform float rimAdded;
  uniform float endShade;
  uniform float dispersion;
  uniform float rimBlur;
  uniform float hairline;
  uniform float hairlineSide;
  uniform float alertShine;
  uniform float4 glowParams;
  uniform float glowWash;
  uniform float lensZoom;

  const float3 kLuma = float3(0.2126, 0.7152, 0.0722);
  const float kLine = 0.67;
  const float kLineCap = 0.298;
  const float kEndShade = 3.0;
  const float kPartHold = 7.0;
  const float kPartReach = 10.0;
  const float kRimTail = 4.5;
  const float kHalfPi = 1.57079632679;

  float4 sampleBackdrop(float2 px, float offPx, float2 minBound, float2 maxBound) {
    if (offPx <= 0.01) {
      return float4(backdrop.eval(clamp(px, minBound, maxBound)));
    }
    float2 d1 = float2(offPx, offPx);
    float2 d2 = float2(offPx, -offPx);
    float4 c = float4(backdrop.eval(clamp(px + d1, minBound, maxBound)))
      + float4(backdrop.eval(clamp(px - d1, minBound, maxBound)))
      + float4(backdrop.eval(clamp(px + d2, minBound, maxBound)))
      + float4(backdrop.eval(clamp(px - d2, minBound, maxBound)));
    return c * 0.25;
  }

  float3 colorOver(float4 capture, float3 base) {
    return capture.rgb + base * (1.0 - capture.a);
  }

  float alertShineAround(float turn, float2 halfSizeDp, float rDp) {
    float t1 = atan(max(halfSizeDp.x - min(1.53 * rDp, halfSizeDp.x), 0.0), max(halfSizeDp.y, 0.001));
    float t2 = max(t1, atan(max(halfSizeDp.x - min(1.0 * rDp, halfSizeDp.x), 0.0), max(halfSizeDp.y, 0.001)));
    float t3 = max(t2, atan(max(halfSizeDp.x - min(0.3 * rDp, halfSizeDp.x), 0.0), max(halfSizeDp.y - min(0.3 * rDp, halfSizeDp.y), 0.001)));
    float t4 = max(t3, atan(max(halfSizeDp.x, 0.0), max(halfSizeDp.y - min(1.0 * rDp, halfSizeDp.y), 0.001)));
    float t5 = max(t4, atan(max(halfSizeDp.x, 0.0), max(halfSizeDp.y - min(1.5 * rDp, halfSizeDp.y), 0.001)));
    float t6 = max(t5, atan(max(halfSizeDp.x, 0.0), max(halfSizeDp.y - min(2.0 * rDp, halfSizeDp.y), 0.001)));

    if (turn <= t1) return mix(1.0, 0.68, clamp(turn / max(t1, 1e-4), 0.0, 1.0));
    if (turn <= t2) return mix(0.68, 0.48, clamp((turn - t1) / max(t2 - t1, 1e-4), 0.0, 1.0));
    if (turn <= t3) return mix(0.48, 0.38, clamp((turn - t2) / max(t3 - t2, 1e-4), 0.0, 1.0));
    if (turn <= t4) return mix(0.38, 0.17, clamp((turn - t3) / max(t4 - t3, 1e-4), 0.0, 1.0));
    if (turn <= t5) return mix(0.17, 0.07, clamp((turn - t4) / max(t5 - t4, 1e-4), 0.0, 1.0));
    if (turn <= t6) return mix(0.07, 0.03, clamp((turn - t5) / max(t6 - t5, 1e-4), 0.0, 1.0));
    return mix(0.03, 0.0, clamp((turn - t6) / max(kHalfPi - t6, 1e-4), 0.0, 1.0));
  }

  float alertShineDepth(float insetDp) {
    if (insetDp < 0.333333) return 1.0;
    if (insetDp < 0.666667) return 0.70;
    if (insetDp < 1.0) return 0.47;
    if (insetDp < 1.666667) return 0.18;
    if (insetDp < 2.333333) return 0.12;
    if (insetDp < 3.0) return 0.085;
    if (insetDp < 3.666667) return 0.065;
    if (insetDp < 4.333333) return 0.045;
    if (insetDp < 5.0) return 0.035;
    return 0.0;
  }

  half4 main(float2 fragCoord) {
    float invDensity = 1.0 / max(density, 0.001);
    float2 halfSizePx = size * 0.5;
    float2 halfSizeDp = halfSizePx * invDensity;
    float halfMinor = max(min(halfSizeDp.x, halfSizeDp.y), 0.5);
    float rDp = clamp(radius * invDensity, 0.0, halfMinor);
    float2 pDp = (fragCoord - halfSizePx) * invDensity;

    float2 q = abs(pDp) - (halfSizeDp - float2(rDp));
    float2 cornerVec = max(q, float2(0.0));
    float cornerLen = length(cornerVec);
    float dDp = cornerLen + min(max(q.x, q.y), 0.0) - rDp;

    float aa = 1.0 - smoothstep(-0.55 * invDensity, 0.55 * invDensity, dDp);
    if (aa <= 0.001) {
      return half4(0.0);
    }

    float2 edgeBlend = float2(
      smoothstep(q.y - 1.5, q.y + 1.5, q.x),
      smoothstep(q.x - 1.5, q.x + 1.5, q.y)
    );
    float2 innerDir = normalize(edgeBlend + float2(0.0001));
    float2 rawDir = cornerLen > 0.001 ? (cornerVec / cornerLen) : innerDir;
    float2 sgn = float2(pDp.x >= 0.0 ? 1.0 : -1.0, pDp.y >= 0.0 ? 1.0 : -1.0);
    float2 n = sgn * rawDir;

    float inset = max(-dDp, 0.0);
    float bevelDp = max(min(bevel, halfMinor * 0.5), 0.001);
    float rise = 1.0 - clamp(inset / bevelDp, 0.0, 1.0);
    bool lens = refractionDepth < 0.0;

    float2 shiftDp;
    if (lens && abs(refractionDepth) > 0.001) {
      float zoomGain = clamp(lensZoom - 1.0, 0.0, 0.45);
      float radialFactor = smoothstep(0.0, bevelDp * 1.1, inset);
      float2 magShiftDp = pDp * (1.0 / (1.0 + zoomGain * radialFactor) - 1.0);
      float2 bevelShiftDp = n * (-refractionDepth)
        * smoothstep(0.0, bevelDp, inset)
        * (1.0 - smoothstep(bevelDp, halfMinor, inset));
      shiftDp = magShiftDp + bevelShiftDp;
    } else {
      float depth = min(refractionDepth, halfMinor) * (1.0 - sqrt(max(1.0 - rise * rise, 0.0)));
      shiftDp = -n * depth;
    }

    float2 minBound = float2(0.5);
    float2 maxBound = max(size - float2(0.5), minBound);
    float2 basePx = fragCoord + shiftDp * density;
    float microFrostPx = rimBlur * rise * rise * density * 0.65;

    // A partially clipped or pending capture may be transparent. Preserve that coverage
    // so Android can composite the glass over the actual page instead of opaque black.
    float4 capture = sampleBackdrop(basePx, microFrostPx, minBound, maxBound);
    float coverage = clamp(capture.a, 0.0, 1.0);
    float3 col = capture.rgb / max(coverage, 0.001);
    if (dispersion > 0.001 && inset < kPartReach) {
      float2 partDp = n.yx * 0.5 * dispersion
        * (0.6 + 0.4 * abs(n.y) * max(1.0 - inset / kPartHold, 0.0))
        * (1.0 - smoothstep(kPartHold, kPartReach, inset));
      float2 partPx = partDp * density;
      float3 redSample = colorOver(sampleBackdrop(basePx + partPx, microFrostPx, minBound, maxBound), col);
      float3 blueSample = colorOver(sampleBackdrop(basePx - partPx, microFrostPx, minBound, maxBound), col);
      col = float3(redSample.r, col.g, blueSample.b);
    }

    col = clamp(mix(float3(dot(col, kLuma)), col, saturation) * brightness, 0.0, 1.0);
    if (endShade > 0.001) {
      col *= 1.0 - endShade * abs(n.x) * exp(-inset / kEndShade);
    }

    float clash = 0.0;
    if (abs(contrast) > 0.001) {
      float3 b0 = colorOver(sampleBackdrop(halfSizePx, 0.0, minBound, maxBound), tintColor.rgb);
      float3 b1 = colorOver(sampleBackdrop(halfSizePx * float2(0.4, 0.6), 0.0, minBound, maxBound), tintColor.rgb);
      float3 b2 = colorOver(sampleBackdrop(halfSizePx * float2(1.6, 0.6), 0.0, minBound, maxBound), tintColor.rgb);
      float3 b3 = colorOver(sampleBackdrop(halfSizePx * float2(0.4, 1.4), 0.0, minBound, maxBound), tintColor.rgb);
      float3 b4 = colorOver(sampleBackdrop(halfSizePx * float2(1.6, 1.4), 0.0, minBound, maxBound), tintColor.rgb);
      float behindLuma = dot((b0 + b1 + b2 + b3 + b4) * 0.2, kLuma);
      float signC = contrast >= 0.0 ? 1.0 : -1.0;
      clash = clamp((signC * (dot(tintColor.rgb, kLuma) - behindLuma) - 0.3) / 0.5, 0.0, 1.0);
    }

    float cover = tintColor.a + (1.0 - tintColor.a) * clash * abs(contrast);
    float capturedAlpha = coverage * (1.0 - cover);
    float alpha = capturedAlpha + cover;
    float3 glass = mix(tintColor.rgb, col, capturedAlpha / max(alpha, 0.001));
    if (stabilizeCoverage > 0.5) {
      glass = mix(tintColor.rgb, mix(tintColor.rgb, col, 1.0 - cover), smoothstep(0.0, 1.0, coverage));
      alpha = 1.0;
    }

    float within = max(inset - kLine, 0.0);
    float facing;
    if (lens) {
      float2 normN = normalize(n + float2(0.0001));
      float diag1 = clamp(dot(normN, normalize(float2(-0.72, -0.69))), 0.0, 1.0);
      float diag2 = clamp(dot(normN, normalize(float2(0.72, 0.69))), 0.0, 1.0);
      facing = clamp(0.28 + 0.72 * pow(max(diag1, diag2), 1.6) + 0.35 * smoothstep(0.65, 0.98, abs(n.y)), 0.0, 1.35);
    } else {
      float rise2 = n.y * n.y;
      float rise4 = rise2 * rise2;
      float rise16 = rise4 * rise4 * rise4 * rise4;
      facing = mix(rise2, 0.5 * rise2 * abs(n.y) * (1.0 + rise16), rimFocus);
    }
    float band = clamp(1.0 - within / max(rimWidth, 0.001), 0.0, 1.0);
    float tail = clamp(1.0 - max(inset - kLine, 0.0) / kRimTail, 0.0, 1.0);
    float shine = min(rimStrength * facing * mix(band, tail, rimTail), 1.0);
    glass += (float3(1.0) - (1.0 - rimAdded) * glass) * shine;

    if (alertShine > 0.001 && inset < 5.05) {
      float turn = atan(abs(pDp.x), max(abs(pDp.y), 0.001));
      float perim = alertShineAround(turn, halfSizeDp, rDp);
      float depthLit = alertShineDepth(inset);
      glass += float3(alertShine * perim * depthLit);
    }

    float lineAlpha = clamp((kLine - inset) * density + 0.5, 0.0, 1.0);
    float across = abs(n.x);
    float darken = mix(hairline, hairlineSide, across * across * across);
    if (darken > 0.001 && lineAlpha > 0.001) {
      float3 under = colorOver(sampleBackdrop(fragCoord, 0.0, minBound, maxBound), glass);
      float3 dark = max(under - float3(kLineCap), 0.22 * under);
      glass = mix(glass, mix(under, dark, darken), lineAlpha);
    }

    if (glowParams.z > 0.001) {
      float2 toGlow = (fragCoord * invDensity) - glowParams.xy;
      float reach = max(glowParams.w * glowParams.w, 1.0);
      glass += glowParams.z * mix(exp(-dot(toGlow, toGlow) / reach), 1.0, glowWash);
    }

    alpha *= aa;
    return half4(clamp(glass, 0.0, 1.0) * alpha, alpha);
  }
"""
