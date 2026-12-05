import Ionicons from "@expo/vector-icons/Ionicons";
import React, {
  type ComponentRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import {
  Pressable,
  processColor,
  type StyleProp,
  StyleSheet,
  type TextProps,
  type TextStyle,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  NativeDockContentLensView,
  type NativeDockContentLensProps,
} from "@/components/LiquidGlassNative";
import {
  PrismLiquidGlass,
  usePrismGlassMode,
} from "@/components/prism/PrismLiquidGlass";
import {
  PRISM_JELLY_METRICS,
  PRISM_JELLY_SPRING,
  prismJellyStretch,
  prismMotionTime,
  prismSaturate,
} from "@/components/prism/prismJelly";
import {
  reportWhaleDockOrigin,
  triggerWhaleWave,
} from "@/components/WhaleSummonFX";
import { resolveTint } from "@/constants/backgrounds";
import { useSettings } from "@/store/useSettings";
import { hexToHct, hexToRgb, hctToHex, rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import {
  AppCorner,
  floatingSurfaceLevel,
  PrismSpacing,
  resolveSurfaceColor,
} from "@/theme/prismTokens";
import { selectHaptic } from "@/utils/haptics";

/**
 * FlClash `navigation_dock.dart` 与 iOS 27 实测参数（`ios-measurements.md`）对齐常量。
 */
export const PRISM_DOCK_METRICS = {
  height: PrismSpacing.dockHeight,
  edgeMargin: PrismSpacing.dockEdgeMargin,
  padding: PrismSpacing.dockPadding,
  itemHeight: PrismSpacing.dockHeight - PrismSpacing.dockPadding * 2,
  bottomClearance: PrismSpacing.dockBottomClearance,
  ...PRISM_JELLY_METRICS,
  lensGrowth: 8,
  overdrag: 0.35,
  flingProjectionSec: 0.1,
  maxFourItemWidth: 360,
  maxFiveItemWidth: 398,
  maxSingleItemWidth: 86,
} as const;

const JELLY_STRETCH = PRISM_DOCK_METRICS.jellyStretch;
const JELLY_SQUASH = PRISM_DOCK_METRICS.jellySquash;
const JELLY_ASPECT = PRISM_DOCK_METRICS.jellyAspect;
const LENS_GROWTH = PRISM_DOCK_METRICS.lensGrowth;
const LENS_BLEED = 16;
const TRACK_HEIGHT = PRISM_DOCK_METRICS.itemHeight;
const OVERDRAG = PRISM_DOCK_METRICS.overdrag;
const FLING_PROJECTION_SEC = PRISM_DOCK_METRICS.flingProjectionSec;

/** 临界阻尼切换弹簧（ζ ≈ 0.96，干脆到位无生硬回弹） */
const TRACK_SPRING = { damping: 34, stiffness: 280, mass: 1 } as const;
/** 拖拽随手跟手弹簧（对齐 FlClash `_followSpring(stiffness: 1024, ratio: 0.9)`） */
const FOLLOW_SPRING = { damping: 57, stiffness: 1024, mass: 1 } as const;
/** 指示器抬升/落回弹簧 */
const LIFT_SPRING = { damping: 24, stiffness: 260, mass: 0.9 } as const;
/** 整体按压微膨弹簧（对齐 FlClash `_pressSpring(stiffness: 311, ratio: 0.593)`） */
const PRESS_SPRING = { damping: 21, stiffness: 311, mass: 1 } as const;
const AnimatedDockContentLens = NativeDockContentLensView
  ? Animated.createAnimatedComponent(NativeDockContentLensView)
  : null;
const AnimatedIonicons = Animated.createAnimatedComponent(
  Ionicons as React.ComponentClass<TextProps & { name: string; size: number; color: string }>,
);

type DockLensFrame = NonNullable<NativeDockContentLensProps["lensFrame"]>;

function clickLift() {
  return withSequence(
    withTiming(1, { duration: 90, easing: Easing.out(Easing.quad) }),
    withDelay(130, withSpring(0, LIFT_SPRING)),
  );
}

function rubberBand(overshoot: number, limit: number): number {
  "worklet";
  const abs = Math.abs(overshoot);
  const pull = 1 - 1 / ((abs * 0.55) / limit + 1);
  return limit * pull * (overshoot >= 0 ? 1 : -1);
}

/**
 * 计算 Tab 页面底部安全区避让高度，确保滚动内容末行不会被悬浮/贴底导航栏遮挡。
 */
export function getDockBottomClearance(
  floatingNavBar: boolean,
  bottomInset: number,
): number {
  if (floatingNavBar) {
    return Math.max(
      PrismSpacing.dockBottomClearance,
      PrismSpacing.dockHeight +
        Math.max(bottomInset, PrismSpacing.dockEdgeMargin) +
        16,
    );
  }
  return PrismSpacing.dockHeight + Math.max(bottomInset, 8) + 12;
}

export interface PrismDockDestination {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  selectedIcon?: keyof typeof Ionicons.glyphMap;
  /** 自定义图标节点（如大肥鱼模式下的 Q 版头像） */
  iconNode?: React.ReactNode;
  /** 标记为大肥鱼波纹发射锚点，上报 window 中心坐标给 `WhaleSummonFX` */
  isWhaleAnchor?: boolean;
  /** 动作项（如底栏「编辑」拦截按钮）：触发回调但透镜指示器保留在真实页面 Tab 上 */
  isAction?: boolean;
  accessibilityLabel?: string;
}

export interface PrismNavigationDockProps {
  destinations: readonly PrismDockDestination[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  /** 显式覆盖悬浮/贴底双态；默认跟随 `usePrismTheme().floatingNavBar` */
  floating?: boolean;
  /** 软键盘弹起等场景下平滑隐去底栏并屏蔽触控 */
  hidden?: boolean;
  /** 启用大肥鱼进场波纹联动（点击 `isWhaleAnchor` 项时从底栏坐标触发） */
  whaleWaveEnabled?: boolean;
  /** 可选刷新令牌：切换 Tab 或从极简模式恢复时通知底栏重采背景 */
  refreshToken?: number;
  style?: StyleProp<ViewStyle>;
}

interface DockGeometry {
  barWidth: number;
  span: number;
  lensWidth: number;
  firstCenter: number;
  pitch: number;
  centers: number[];
  cellWidths: number[];
}

function computeDockGeometry(
  windowWidth: number,
  count: number,
  floating: boolean,
): DockGeometry {
  const safeCount = Math.max(1, count);
  const availableWidth = floating
    ? Math.max(200, windowWidth - PRISM_DOCK_METRICS.edgeMargin * 2)
    : Math.max(200, windowWidth - 16);

  let barWidth = availableWidth;
  if (floating) {
    if (safeCount <= 3) {
      barWidth = Math.min(
        availableWidth,
        PRISM_DOCK_METRICS.maxSingleItemWidth * safeCount +
          PRISM_DOCK_METRICS.padding * 2,
      );
    } else if (safeCount === 4) {
      barWidth = Math.min(availableWidth, PRISM_DOCK_METRICS.maxFourItemWidth);
    } else {
      barWidth = Math.min(availableWidth, PRISM_DOCK_METRICS.maxFiveItemWidth);
    }
  }

  const span = Math.max(
    64,
    barWidth - (floating ? PRISM_DOCK_METRICS.padding * 2 : 0),
  );

  if (safeCount === 1) {
    return {
      barWidth,
      span,
      lensWidth: span,
      firstCenter: span / 2,
      pitch: span,
      centers: [span / 2],
      cellWidths: [span],
    };
  }

  // 对齐 FlClash `_DockLayout.even`：相邻透镜轻微重叠，首尾贴齐内边距 4dp
  const desiredOverlap = safeCount === 4 ? 10 : 8.25;
  const rawLens = (span + (safeCount - 1) * desiredOverlap) / safeCount;
  const lensWidth = Math.min(span, Math.max(span / safeCount, rawLens));
  const firstCenter = lensWidth / 2;
  const pitch = (span - lensWidth) / (safeCount - 1);
  const centers: number[] = [];
  for (let i = 0; i < safeCount; i++) {
    centers.push(firstCenter + i * pitch);
  }
  const cellWidths = Array.from({ length: safeCount }, () => span / safeCount);

  return {
    barWidth,
    span,
    lensWidth,
    firstCenter,
    pitch,
    centers,
    cellWidths,
  };
}

interface DockItemSlotProps {
  dest: PrismDockDestination;
  active: boolean;
  left: number;
  width: number;
  labelFontSize: number;
  activeTint: string;
  inactiveTint: string;
  contentLens: "off" | "shader" | "fallback";
  lensFrame: SharedValue<DockLensFrame>;
  hidden: boolean;
  layoutKey: string;
  onPress: () => void;
}

interface DockItemFaceProps {
  dest: PrismDockDestination;
  active: boolean;
  glassEnabled: boolean;
  labelFontSize: number;
  tint: string;
  tintStyle?: ReturnType<typeof useAnimatedStyle<TextStyle>>;
}

function DockItemFace({ dest, active, glassEnabled, labelFontSize, tint, tintStyle }: DockItemFaceProps) {
  const iconName = glassEnabled || active ? (dest.selectedIcon ?? dest.icon) : dest.icon;

  return (
    <>
      <View style={styles.iconBox}>
        {dest.iconNode ?? (tintStyle ? (
          <AnimatedIonicons name={iconName} size={22} color={tint} style={tintStyle} />
        ) : (
          <Ionicons name={iconName} size={22} color={tint} />
        ))}
      </View>
      <Animated.Text
        numberOfLines={1}
        ellipsizeMode="tail"
        style={[
          styles.itemLabel,
          { fontSize: labelFontSize, fontWeight: glassEnabled || active ? "600" : "500", color: tint },
          tintStyle,
        ]}
      >
        {dest.label}
      </Animated.Text>
    </>
  );
}

interface DockFallbackFaceProps {
  dest: PrismDockDestination;
  labelFontSize: number;
  left: number;
  width: number;
  lensFrame: SharedValue<DockLensFrame>;
  tint: string;
  clipped?: boolean;
  tintStyle?: ReturnType<typeof useAnimatedStyle<TextStyle>>;
}

function DockFallbackFace({
  dest,
  labelFontSize,
  left,
  width,
  lensFrame,
  tint,
  clipped = false,
  tintStyle,
}: DockFallbackFaceProps) {
  const artworkHalfWidth = Math.max(0, Math.min(
    width / 2 - 2,
    Math.max(11, labelFontSize * dest.label.length / 2),
  ));
  const artworkHalfHeight = 20; // 26dp icon box + 1dp gap + 12dp label.
  const faceStyle = useAnimatedStyle(() => {
    const [lensLeft, lensTop, lensWidth, lensHeight, lift] = lensFrame.get();
    const halfWidth = lensWidth / 2;
    const halfHeight = lensHeight / 2;
    const radius = Math.min(halfWidth, halfHeight);
    // The farthest corner of the artwork must be inside the capsule before it can grow.
    const farX = Math.abs(left + width / 2 - lensLeft - halfWidth) + artworkHalfWidth;
    const farY = Math.abs(TRACK_HEIGHT / 2 - lensTop - halfHeight) + artworkHalfHeight;
    const inset = radius - Math.hypot(
      Math.max(0, farX - (halfWidth - radius)),
      Math.max(0, farY - (halfHeight - radius)),
    );
    const cover = prismSaturate(inset / 4);
    const fullCover = cover * cover * (3 - 2 * cover);
    if (clipped) {
      return { transform: [{ scale: 1 + 0.16 * lift * fullCover }] };
    }
    return { opacity: 1 - fullCover * prismSaturate(lift / 0.15) };
  });

  return (
    <Animated.View style={[styles.itemFace, faceStyle]}>
      <DockItemFace
        dest={dest}
        active={false}
        glassEnabled
        labelFontSize={labelFontSize}
        tint={tint}
        tintStyle={tintStyle}
      />
    </Animated.View>
  );
}

function DockItemSlot({
  dest,
  active,
  left,
  width,
  labelFontSize,
  activeTint,
  inactiveTint,
  contentLens,
  lensFrame,
  hidden,
  layoutKey,
  onPress,
}: DockItemSlotProps) {
  const anchorRef = useRef<ComponentRef<typeof View> | null>(null);
  const measureAnchor = useCallback(() => {
    if (!dest.isWhaleAnchor) return;
    const node = anchorRef.current;
    if (!node) return;
    node.measureInWindow((x, y, w, h) => {
      if (w > 0 && h > 0) {
        reportWhaleDockOrigin({ x: x + w / 2, y: y + h / 2 });
      }
    });
  }, [dest.isWhaleAnchor]);

  useEffect(() => {
    if (!dest.isWhaleAnchor || hidden) return;
    const timer = setTimeout(measureAnchor, 120);
    return () => clearTimeout(timer);
  }, [dest.isWhaleAnchor, hidden, layoutKey, measureAnchor]);

  return (
    <View
      ref={dest.isWhaleAnchor ? anchorRef : undefined}
      collapsable={false}
      onLayout={dest.isWhaleAnchor ? measureAnchor : undefined}
      style={[
        styles.itemSlot,
        {
          left,
          width,
          height: PRISM_DOCK_METRICS.itemHeight,
        },
      ]}
    >
      <Pressable
        accessibilityRole="tab"
        accessibilityLabel={dest.accessibilityLabel ?? dest.label}
        accessibilityState={{ selected: active }}
        onPress={onPress}
        style={styles.itemPressable}
      >
        {contentLens === "fallback" ? (
          <DockFallbackFace
            dest={dest}
            labelFontSize={labelFontSize}
            left={left}
            width={width}
            lensFrame={lensFrame}
            tint={inactiveTint}
          />
        ) : (
          <DockItemFace
            dest={dest}
            active={active}
            glassEnabled={contentLens !== "off"}
            labelFontSize={labelFontSize}
            tint={active && contentLens === "off" ? activeTint : inactiveTint}
          />
        )}
      </Pressable>
    </View>
  );
}

/**
 * 底板、页面背景透镜与导航内容透镜分开绘制。两层透镜共用 Reanimated 几何。
 */
export function PrismNavigationDock({
  destinations,
  selectedIndex,
  onSelect,
  floating,
  hidden = false,
  whaleWaveEnabled = false,
  refreshToken,
  style,
}: PrismNavigationDockProps) {
  const { width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const {
    brightness,
    isDark,
    colorScheme,
    floatingNavBar,
    minimalMode,
  } = usePrismTheme();
  const liquidGlassMode = usePrismGlassMode();
  const backgroundTint = useSettings((s) => s.backgroundTint);
  const scaledLabelSize = useScaledFont(10);
  const labelFontSize = Math.min(11.5, Math.max(9, scaledLabelSize));

  const isFloating = floating ?? floatingNavBar;
  const count = Math.max(1, destinations.length);
  const lastIndex = count - 1;
  const clampedIndex = Math.max(0, Math.min(lastIndex, selectedIndex));
  const geometry = useMemo(
    () => computeDockGeometry(windowWidth, count, isFloating),
    [windowWidth, count, isFloating],
  );
  const slotGeometry = useMemo<NonNullable<NativeDockContentLensProps["slotGeometry"]>>(
    () => [geometry.firstCenter, geometry.pitch, count, TRACK_HEIGHT, LENS_BLEED],
    [geometry.firstCenter, geometry.pitch, count],
  );

  // UI 线程动画状态
  const lensPos = useSharedValue(clampedIndex);
  const lift = useSharedValue(0);
  const jelly = useSharedValue(0);
  const dockScale = useSharedValue(1);
  const pendingSelection = useSharedValue<number | null>(null);
  const hiddenProgress = useSharedValue(hidden ? 1 : 0);

  // 拖拽追踪状态（UI 线程）
  const isDragging = useSharedValue(0);
  const dragStartPos = useSharedValue(clampedIndex);
  const lastDragVel = useSharedValue(0);
  const lastDragTime = useSharedValue(0);
  const lastHoveredIdx = useSharedValue(clampedIndex);

  // 几何共享值供 worklet 读取
  const pitchSV = useSharedValue(geometry.pitch);
  const firstCenterSV = useSharedValue(geometry.firstCenter);
  const lensWidthSV = useSharedValue(geometry.lensWidth);
  const lastIndexSV = useSharedValue(lastIndex);
  const reducedSV = useSharedValue(Boolean(reducedMotion));

  useEffect(() => {
    pitchSV.set(geometry.pitch);
    firstCenterSV.set(geometry.firstCenter);
    lensWidthSV.set(geometry.lensWidth);
    lastIndexSV.set(lastIndex);
  }, [
    geometry,
    lastIndex,
    pitchSV,
    firstCenterSV,
    lensWidthSV,
    lastIndexSV,
  ]);

  useEffect(() => {
    reducedSV.set(Boolean(reducedMotion));
  }, [reducedMotion, reducedSV]);

  // 外部或点击导致选中项变化时，以临界阻尼弹簧 + 果冻脉冲平滑过渡
  const prevSelectedRef = useRef(clampedIndex);
  useEffect(() => {
    const prev = prevSelectedRef.current;
    prevSelectedRef.current = clampedIndex;

    const delta = Math.abs(clampedIndex - prev);
    const fromDock = delta > 0 && pendingSelection.get() === clampedIndex;
    if (delta > 0) pendingSelection.set(null);
    if (isDragging.get() === 1) return;

    if (reducedMotion) {
      lensPos.set(clampedIndex);
      lift.set(0);
      jelly.set(0);
      return;
    }
    if (delta === 0 || fromDock) return;

    lensPos.set(withSpring(clampedIndex, TRACK_SPRING));
    if (liquidGlassMode !== "none") {
      lift.set(withSequence(
        withTiming(0.55, { duration: 90, easing: Easing.out(Easing.quad) }),
        withDelay(130, withSpring(0, LIFT_SPRING)),
      ));
    }
    const stretchPeak = JELLY_STRETCH * prismSaturate(delta * 1.15);
    const squashPeak = -JELLY_SQUASH * prismSaturate(delta * 0.85);
    jelly.set(
      withSequence(
        withTiming(stretchPeak, {
          duration: 95,
          easing: Easing.out(Easing.quad),
        }),
        withTiming(squashPeak, {
          duration: 115,
          easing: Easing.inOut(Easing.quad),
        }),
        withSpring(0, PRISM_JELLY_SPRING),
      ),
    );
  }, [clampedIndex, reducedMotion, isDragging, lensPos, jelly, lift, liquidGlassMode, pendingSelection]);

  useEffect(() => {
    if (reducedMotion) {
      hiddenProgress.set(hidden ? 1 : 0);
      return;
    }
    hiddenProgress.set(
      withTiming(hidden ? 1 : 0, {
        duration: hidden ? 180 : 220,
        easing: Easing.out(Easing.cubic),
      }),
    );
  }, [hidden, reducedMotion, hiddenProgress]);

  useEffect(
    () => () => {
      cancelAnimation(lensPos);
      cancelAnimation(lift);
      cancelAnimation(jelly);
      cancelAnimation(dockScale);
      cancelAnimation(hiddenProgress);
    },
    [lensPos, lift, jelly, dockScale, hiddenProgress],
  );

  const triggerStepHaptic = useCallback(() => {
    selectHaptic();
  }, []);

  const commitSelection = useCallback(
    (nextIndex: number, fromDrag = false) => {
      const target = Math.max(0, Math.min(lastIndex, nextIndex));
      const dest = destinations[target];
      if (dest?.isAction) {
        selectHaptic();
        if (reducedMotion) {
          lensPos.set(clampedIndex);
        } else {
          lensPos.set(withSpring(clampedIndex, TRACK_SPRING));
          dockScale.set(
            withSequence(
              withSpring(1.025, PRESS_SPRING),
              withSpring(1, PRESS_SPRING),
            ),
          );
        }
        onSelect(target);
        return;
      }
      if (target !== clampedIndex) {
        selectHaptic();
        if (!reducedMotion && !fromDrag) {
          lift.set(liquidGlassMode === "none"
            ? withSequence(
              withSpring(0.55, LIFT_SPRING),
              withSpring(0, LIFT_SPRING),
            )
            : clickLift());
        }
      }
      if (dest?.isWhaleAnchor && whaleWaveEnabled && target !== clampedIndex) {
        triggerWhaleWave({
          kind: "enter",
          tint: resolveTint(backgroundTint),
        });
      }
      if (target !== clampedIndex) {
        pendingSelection.set(target);
        if (!fromDrag) {
          lensPos.set(reducedMotion ? target : withSpring(target, TRACK_SPRING));
        }
        onSelect(target);
      }
    },
    [
      lastIndex,
      destinations,
      clampedIndex,
      reducedMotion,
      lensPos,
      dockScale,
      lift,
      liquidGlassMode,
      pendingSelection,
      whaleWaveEnabled,
      backgroundTint,
      onSelect,
    ],
  );

  // 水平拖拽手势：左右滑动随手跟随、橡皮筋拉扯、速度果冻形变、离手惯性投影吸附
  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-6, 6])
        .failOffsetY([-22, 22])
        .onBegin(() => {
          "worklet";
          if (!reducedSV.get()) {
            dockScale.set(withSpring(1.018, PRESS_SPRING));
          }
        })
        .onStart((event) => {
          "worklet";
          isDragging.set(1);
          const p = pitchSV.get();
          const rawPos = p > 0 ? (event.x - firstCenterSV.get()) / p : 0;
          const maxIdx = lastIndexSV.get();
          const clampedStart = Math.max(0, Math.min(maxIdx, rawPos));
          dragStartPos.set(clampedStart - (p > 0 ? event.translationX / p : 0));
          lastHoveredIdx.set(Math.round(clampedStart));
          lastDragVel.set(0);
          lastDragTime.set(prismMotionTime());
          if (reducedSV.get()) {
            lensPos.set(clampedStart);
            lift.set(1);
          } else {
            lensPos.set(withSpring(clampedStart, FOLLOW_SPRING));
            lift.set(withSpring(1, LIFT_SPRING));
          }
        })
        .onUpdate((event) => {
          "worklet";
          const p = pitchSV.get();
          if (p <= 0) return;
          const maxIdx = lastIndexSV.get();
          const rawPos = dragStartPos.get() + event.translationX / p;
          let mappedPos = rawPos;
          if (rawPos < 0) {
            mappedPos = rubberBand(rawPos, OVERDRAG);
          } else if (rawPos > maxIdx) {
            mappedPos = maxIdx + rubberBand(rawPos - maxIdx, OVERDRAG);
          }

          lensPos.set(mappedPos);

          const snapped = Math.max(0, Math.min(maxIdx, Math.round(mappedPos)));
          if (snapped !== lastHoveredIdx.get()) {
            lastHoveredIdx.set(snapped);
            runOnJS(triggerStepHaptic)();
          }

          if (!reducedSV.get()) {
            const now = prismMotionTime();
            const dt = Math.max(0.008, (now - lastDragTime.get()) / 1000);
            const velTabs = event.velocityX / p;
            const prevVel = lastDragVel.get();
            jelly.set(withSpring(prismJellyStretch(velTabs, prevVel, dt), PRISM_JELLY_SPRING));
            lastDragVel.set(velTabs);
            lastDragTime.set(now);
          }
        })
        .onEnd((event, success) => {
          "worklet";
          if (!success) return;
          const p = pitchSV.get();
          const maxIdx = lastIndexSV.get();
          const projected =
            p > 0
              ? lensPos.get() + (event.velocityX / p) * FLING_PROJECTION_SEC
              : lensPos.get();
          const finalIndex = Math.max(0, Math.min(maxIdx, Math.round(projected)));
          isDragging.set(0);

          if (reducedSV.get()) {
            lensPos.set(finalIndex);
            lift.set(0);
            jelly.set(0);
          } else {
            lensPos.set(withSpring(finalIndex, TRACK_SPRING));
            lift.set(withSpring(0, LIFT_SPRING));
            jelly.set(
              withSequence(
                withTiming(-JELLY_SQUASH * 0.65, {
                  duration: 85,
                  easing: Easing.out(Easing.quad),
                }),
                withSpring(0, PRISM_JELLY_SPRING),
              ),
            );
          }

          runOnJS(commitSelection)(finalIndex, true);
        })
        .onFinalize((_event, success) => {
          "worklet";
          const cancelledDrag = !success && isDragging.get() === 1;
          isDragging.set(0);
          const reduced = reducedSV.get();
          dockScale.set(reduced ? 1 : withSpring(1, PRESS_SPRING));
          if (!cancelledDrag) return;
          lensPos.set(reduced ? clampedIndex : withSpring(clampedIndex, TRACK_SPRING));
          lift.set(reduced ? 0 : withSpring(0, LIFT_SPRING));
          jelly.set(reduced ? 0 : withSpring(0, PRISM_JELLY_SPRING));
        }),
    [
      clampedIndex,
      reducedSV,
      dockScale,
      isDragging,
      pitchSV,
      firstCenterSV,
      lastIndexSV,
      dragStartPos,
      lastHoveredIdx,
      lastDragVel,
      lastDragTime,
      lensPos,
      lift,
      jelly,
      triggerStepHaptic,
      commitSelection,
    ],
  );

  // 容器隐藏/显露动画
  const wrapperAnimStyle = useAnimatedStyle(() => {
    const h = hiddenProgress.get();
    return {
      opacity: 1 - h,
      transform: [{ translateY: h * 110 }],
    };
  });

  // 整体按压微膨动画
  const barScaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: dockScale.get() }],
  }));

  const lensFrame = useDerivedValue<DockLensFrame>(() => {
    const liftVal = Math.min(1, Math.max(0, lift.get()));
    const stretchVal = jelly.get();
    const growth = LENS_GROWTH * 2 * liftVal;
    const width = Math.max(24, (lensWidthSV.get() + growth) * (1 + stretchVal));
    const height = Math.max(
      28,
      (PRISM_DOCK_METRICS.itemHeight + growth) * (1 - stretchVal * JELLY_ASPECT),
    );
    const cx = firstCenterSV.get() + lensPos.get() * pitchSV.get();
    return [
      cx - width / 2,
      (PRISM_DOCK_METRICS.itemHeight - height) / 2,
      width,
      height,
      reducedSV.get() ? 0 : liftVal,
    ];
  });
  const lensAnimStyle = useAnimatedStyle(() => {
    const [left, top, width, height] = lensFrame.get();
    return { left, top, width, height };
  });
  const counterTranslateStyle = useAnimatedStyle(() => {
    const [left, top] = lensFrame.get();
    return { transform: [{ translateX: -left }, { translateY: -top }] };
  });
  const contentLensProps = useAnimatedProps<NativeDockContentLensProps>(() => ({
    lensFrame: lensFrame.get(),
  }));

  // 静止态主题托盘柔色（拖拽抬升后让位于纯折射透镜光效）
  const restingPlatterStyle = useAnimatedStyle(() => {
    const liftVal = prismSaturate(lift.get());
    return {
      opacity: liquidGlassMode === "none" ? 1 - liftVal * 0.9 : Math.max(0, 1 - liftVal),
    };
  });
  const glassLensVisibilityStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, lift.get()) / 0.15),
  }));
  const glassLensShadowStyle = useAnimatedStyle(() => ({
    opacity: prismSaturate(lift.get()),
  }));

  const bottomMargin = isFloating
    ? Math.max(insets.bottom, PRISM_DOCK_METRICS.edgeMargin)
    : 0;
  const attachedBottomPad = Math.max(insets.bottom, 6);
  const restingPlatterColor = useMemo(() => {
    if (liquidGlassMode === "none") {
      return rgba(colorScheme.primary, isDark ? 0.2 : 0.12);
    }
    const { hue, chroma } = hexToHct(colorScheme.secondary);
    return rgba(hctToHex(hue, chroma, isDark ? 4 : 90), 0.85);
  }, [liquidGlassMode, colorScheme.primary, colorScheme.secondary, isDark]);
  const inactiveTint = liquidGlassMode === "none"
    ? rgba(colorScheme.onSurface, isDark ? 0.68 : 0.62)
    : colorScheme.onSurfaceVariant;
  const activeTint = colorScheme.primary;
  const inkColor = processColor(activeTint);
  const useNativeContentLens =
    liquidGlassMode !== "none" && AnimatedDockContentLens && typeof inkColor === "number";
  const contentLens =
    liquidGlassMode === "none" ? "off" : useNativeContentLens ? "shader" : "fallback";
  const [red, green, blue] = useMemo(() => hexToRgb(activeTint), [activeTint]);
  const activeTintStyle = useAnimatedStyle<TextStyle>(() => {
    if (contentLens !== "fallback" || !isDark) return {};
    const gain = 1 + 0.33 * lensFrame.get()[4];
    return {
      color: `rgb(${Math.min(255, red * gain)}, ${Math.min(255, green * gain)}, ${Math.min(255, blue * gain)})`,
    };
  });
  const dockItems = destinations.map((dest, index) => {
    const cellWidth = geometry.cellWidths[index] ?? geometry.span / count;
    const center = geometry.centers[index] ?? cellWidth * (index + 0.5);

    return (
      <DockItemSlot
        key={dest.key}
        dest={dest}
        active={index === clampedIndex && !dest.isAction}
        left={center - cellWidth / 2}
        width={cellWidth}
        labelFontSize={labelFontSize}
        activeTint={activeTint}
        inactiveTint={inactiveTint}
        contentLens={contentLens}
        lensFrame={lensFrame}
        hidden={hidden}
        layoutKey={`${isFloating ? "f" : "a"}:${Math.round(windowWidth)}`}
        onPress={() => commitSelection(index)}
      />
    );
  });
  const attachedSurface = resolveSurfaceColor(
    colorScheme,
    floatingSurfaceLevel(brightness),
  );
  const trackContent = (
    <GestureDetector gesture={panGesture}>
      <View
        style={[
          styles.track,
          {
            width: geometry.span,
            height: PRISM_DOCK_METRICS.itemHeight,
          },
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[styles.lensWrap, lensAnimStyle]}
        >
          {liquidGlassMode !== "none" ? (
            <>
              <Animated.View
                style={[
                  StyleSheet.absoluteFill,
                  {
                    borderRadius: AppCorner.full,
                    boxShadow: [{
                      offsetX: 0,
                      offsetY: 8,
                      blurRadius: 5,
                      color: rgba("#000000", 0.055 * (isDark ? 3 : 1)),
                    }],
                  },
                  glassLensShadowStyle,
                ]}
              />
              <Animated.View style={[StyleSheet.absoluteFill, glassLensVisibilityStyle]}>
                <PrismLiquidGlass
                  preset="lens"
                  clearLens
                  lensLift={lift}
                  radius={AppCorner.full}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>
            </>
          ) : null}
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: AppCorner.full,
                backgroundColor: restingPlatterColor,
              },
              restingPlatterStyle,
            ]}
          />
        </Animated.View>

        {useNativeContentLens ? (
          <AnimatedDockContentLens
            pointerEvents="box-none"
            style={{
              position: "absolute",
              left: -LENS_BLEED,
              top: -LENS_BLEED,
              width: geometry.span + LENS_BLEED * 2,
              height: TRACK_HEIGHT + LENS_BLEED * 2,
            }}
            animatedProps={contentLensProps}
            slotGeometry={slotGeometry}
            inkColor={inkColor}
            isDark={isDark}
            dispersionEnabled={liquidGlassMode === "ultra"}
          >
            <View
              pointerEvents="box-none"
              style={{
                position: "absolute",
                left: LENS_BLEED,
                top: LENS_BLEED,
                width: geometry.span,
                height: TRACK_HEIGHT,
              }}
            >
              {dockItems}
            </View>
          </AnimatedDockContentLens>
        ) : dockItems}
        {contentLens === "fallback" ? (
          <Animated.View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[styles.lensClipHost, lensAnimStyle]}
          >
            <Animated.View
              style={[
                styles.lensClipInner,
                counterTranslateStyle,
                { width: geometry.span, height: TRACK_HEIGHT },
              ]}
            >
              {destinations.map((dest, index) => {
                const width = geometry.cellWidths[index];
                const left = geometry.centers[index] - width / 2;
                return (
                  <View key={dest.key} style={[styles.itemSlot, { left, width, height: TRACK_HEIGHT }]}>
                    <View style={styles.itemPressable}>
                      <DockFallbackFace
                        dest={dest}
                        left={left}
                        width={width}
                        lensFrame={lensFrame}
                        labelFontSize={labelFontSize}
                        tint={activeTint}
                        tintStyle={isDark ? activeTintStyle : undefined}
                        clipped
                      />
                    </View>
                  </View>
                );
              })}
            </Animated.View>
          </Animated.View>
        ) : null}
      </View>
    </GestureDetector>
  );

  return (
    <Animated.View
      pointerEvents={hidden ? "none" : "box-none"}
      style={[
        styles.outerHost,
        isFloating
          ? {
              bottom: bottomMargin,
              paddingHorizontal: PRISM_DOCK_METRICS.edgeMargin,
              alignItems: "center",
            }
          : {
              bottom: 0,
              left: 0,
              right: 0,
            },
        wrapperAnimStyle,
        style,
      ]}
    >
      {isFloating ? (
        <Animated.View
          style={[
            styles.floatingBar,
            {
              width: geometry.barWidth,
              height: PRISM_DOCK_METRICS.height,
            },
            barScaleStyle,
          ]}
        >
          {minimalMode ? (
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                styles.minimalFloatingShell,
                {
                  boxShadow: [{
                    offsetX: 0,
                    offsetY: 5,
                    blurRadius: 10,
                    color: rgba("#000000", isDark ? 0.18 : 0.09),
                  }],
                },
              ]}
            />
          ) : (
            <PrismLiquidGlass
              preset="pill"
              radius={AppCorner.full}
              shadow="dock"
              refreshToken={refreshToken}
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
            />
          )}
          <View style={styles.floatingTrackPadding}>{trackContent}</View>
        </Animated.View>
      ) : (
        <Animated.View
          style={[
            styles.attachedBar,
            {
              borderTopColor: rgba(
                colorScheme.outlineVariant,
                minimalMode ? (isDark ? 0.16 : 0.22) : (isDark ? 0.35 : 0.6),
              ),
              backgroundColor: minimalMode
                ? "transparent"
                : liquidGlassMode === "none" ? attachedSurface : "transparent",
            },
          ]}
        >
          {!minimalMode && liquidGlassMode !== "none" ? (
            <PrismLiquidGlass
              preset="pill"
              radius={AppCorner.none}
              refreshToken={refreshToken}
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          <View
            style={[
              styles.attachedTrackWrap,
              { paddingBottom: attachedBottomPad },
            ]}
          >
            {trackContent}
          </View>
        </Animated.View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  outerHost: {
    position: "absolute",
    left: 0,
    right: 0,
    zIndex: 20,
  },
  floatingBar: {
    position: "relative",
    overflow: "visible",
    justifyContent: "center",
    alignItems: "center",
  },
  floatingTrackPadding: {
    padding: PRISM_DOCK_METRICS.padding,
    overflow: "visible",
  },
  minimalFloatingShell: {
    borderRadius: AppCorner.full,
    borderCurve: "continuous",
  },
  attachedBar: {
    position: "relative",
    width: "100%",
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    overflow: "visible",
  },
  attachedTrackWrap: {
    paddingTop: PRISM_DOCK_METRICS.padding,
    paddingHorizontal: 8,
    overflow: "visible",
  },
  track: {
    position: "relative",
    overflow: "visible",
  },
  lensWrap: {
    position: "absolute",
    borderRadius: AppCorner.full,
    overflow: "visible",
  },
  lensClipHost: {
    position: "absolute",
    borderRadius: AppCorner.full,
    overflow: "hidden",
  },
  lensClipInner: {
    position: "absolute",
    left: 0,
    top: 0,
  },
  itemSlot: {
    position: "absolute",
    top: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  itemPressable: {
    flex: 1,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 2,
  },
  itemFace: {
    width: "100%",
    alignItems: "center",
  },
  iconBox: {
    height: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  itemLabel: {
    marginTop: 1,
    lineHeight: 12,
    textAlign: "center",
  },
});
