package expo.modules.liquidglass

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.os.Build
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/** The shader input is this view's tab artwork, composited over the separate backdrop lens. */
@SuppressLint("ViewConstructor")
class DockContentLensView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  var lensFrame: FloatArray? = null
  var slotGeometry: FloatArray? = null
  var isDark = false
  var inkColor: Int = Color.WHITE
  var dispersionEnabled = false

  private var shader: RuntimeShader? = null
  private var shaderFailed = false

  init {
    clipChildren = false
    clipToPadding = false
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), MeasureSpec.getSize(heightMeasureSpec))
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    // Fabric positions the tab slots. LinearLayout would lay them out a second time.
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    if (slotGeometry == null || slotGeometry!!.isEmpty()) {
      updateLens()
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (lensFrame != null && !shaderFailed) {
      updateLens()
    }
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    if (Build.VERSION.SDK_INT >= 33) {
      runCatching { setRenderEffect(null) }
    }
    shader = null
  }

  fun updateLens() {
    if (Build.VERSION.SDK_INT < 33) return
    if (shaderFailed) {
      runCatching { setRenderEffect(null) }
      return
    }
    val frame = lensFrame
    if (frame == null || frame.size != 5 || !frame.all { it.isFinite() } ||
      frame[2] <= 0f || frame[3] <= 0f
    ) {
      setRenderEffect(null)
      return
    }

    val density = resources.displayMetrics.density
    val geo = slotGeometry?.takeIf {
      it.size == 5 && it.all { value -> value.isFinite() } &&
        it[1] > 0f && it[2] >= 1f && it[3] > 0f && it[4] >= 0f
    }
    val bleed = geo?.get(4) ?: 16f
    val lift = frame[4].coerceIn(0f, 1f)
    try {
      val effectShader = shader ?: RuntimeShader(DOCK_CONTENT_AGSL).also { shader = it }
      effectShader.setFloatUniform("lensCenterDp", frame[0] + frame[2] / 2, frame[1] + frame[3] / 2)
      effectShader.setFloatUniform("lensHalfDp", frame[2] / 2, frame[3] / 2)
      if (geo != null) {
        effectShader.setFloatUniform("slotMetrics", geo[0], geo[1], geo[2], geo[3])
      } else {
        val trackWidth = (width / density - 2 * bleed).coerceAtLeast(0f)
        val trackHeight = (height / density - 2 * bleed).coerceAtLeast(0f)
        effectShader.setFloatUniform("slotMetrics", trackWidth / 2, 0f, 1f, trackHeight)
      }
      effectShader.setFloatUniform("bleedDp", bleed)
      effectShader.setFloatUniform("density", density)
      effectShader.setFloatUniform("lift", lift)
      effectShader.setFloatUniform("warpEnabled", if (dispersionEnabled) 1f else 0f)
      effectShader.setFloatUniform("contentBrightness", 1f + if (isDark) 0.33f * lift else 0f)
      effectShader.setColorUniform("inkColor", inkColor)
      setRenderEffect(RenderEffect.createRuntimeShaderEffect(effectShader, "artwork"))
    } catch (_: Throwable) {
      shaderFailed = true
      shader = null
      runCatching { setRenderEffect(null) }
    }
  }
}

private const val DOCK_CONTENT_AGSL = """
  uniform shader artwork;
  uniform float2 lensCenterDp;
  uniform float2 lensHalfDp;
  uniform float4 slotMetrics;
  uniform float bleedDp;
  uniform float density;
  uniform float lift;
  uniform float warpEnabled;
  uniform float contentBrightness;
  layout(color) uniform half4 inkColor;

  half4 main(float2 xy) {
    float invDensity = 1.0 / max(density, 1.0);
    float2 ptDp = xy * invDensity - float2(bleedDp, bleedDp);

    float2 localDp = ptDp - lensCenterDp;
    float radiusDp = max(min(lensHalfDp.x, lensHalfDp.y), 0.5);
    float2 segDp = max(lensHalfDp - float2(radiusDp), float2(0.0));
    float2 radialDp = localDp - clamp(localDp, -segDp, segDp);
    float radialLen = length(radialDp);
    float insetDp = radiusDp - radialLen;

    float aaDp = 0.65 * invDensity;
    float inside = smoothstep(-aaDp, aaDp, insetDp);
    if (inside <= 0.001) {
      return artwork.eval(xy);
    }

    float firstCenterDp = slotMetrics.x;
    float pitchDp = slotMetrics.y;
    float maxSlot = max(slotMetrics.z - 1.0, 0.0);
    float trackCenterY = slotMetrics.w * 0.5;

    float slotIdx = (pitchDp > 0.001)
      ? clamp(floor((ptDp.x - firstCenterDp) / pitchDp + 0.5), 0.0, maxSlot)
      : 0.0;
    float2 itemCenterDp = float2(firstCenterDp + slotIdx * pitchDp, trackCenterY);
    float mag = 1.0 + 0.16 * lift;
    float2 sampleDp = itemCenterDp + (ptDp - itemCenterDp) / mag;

    float2 normal = radialDp / max(radialLen, 0.001);
    if (warpEnabled > 0.5 && lift > 0.001) {
      float bevelDp = max(min(10.0, radiusDp * 0.5), 0.001);
      float rise = 1.0 - clamp(insetDp / bevelDp, 0.0, 1.0);
      float bendDp = min(5.0 * lift, radiusDp * 0.35) * (1.0 - sqrt(max(1.0 - rise * rise, 0.0)));
      float2 bentDp = sampleDp - normal * bendDp;
      if (pitchDp > 0.001) {
        float cellMinX = itemCenterDp.x - pitchDp * 0.5;
        float cellMaxX = itemCenterDp.x + pitchDp * 0.5;
        bentDp.x = clamp(bentDp.x, cellMinX, cellMaxX);
      }
      sampleDp = bentDp;
    }

    float2 sourcePx = (sampleDp + float2(bleedDp, bleedDp)) * density;
    half alpha = artwork.eval(sourcePx).a;
    half3 tintedRgb = clamp(inkColor.rgb * half(contentBrightness), half3(0.0), half3(1.0));
    half4 ink = half4(tintedRgb * alpha, alpha);

    if (warpEnabled > 0.5 && lift > 0.001 && insetDp < 10.0) {
      float2 partDp = normal.yx * (0.5 * 3.6 * lift)
        * (0.6 + 0.4 * abs(normal.y) * max(1.0 - insetDp / 7.0, 0.0))
        * (1.0 - smoothstep(7.0, 10.0, insetDp));
      float2 partPx = partDp * density;
      half aR = artwork.eval(sourcePx + partPx).a;
      half aB = artwork.eval(sourcePx - partPx).a;
      half cov = max(alpha, max(aR, aB));
      half3 dispRgb = min(
        half3(tintedRgb.r * aR, tintedRgb.g * alpha, tintedRgb.b * aB),
        half3(cov)
      );
      ink = half4(dispRgb, cov);
    }

    if (inside >= 0.999) {
      return ink;
    }
    return mix(artwork.eval(xy), ink, half(inside));
  }
"""
