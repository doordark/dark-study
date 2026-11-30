import Ionicons from "@expo/vector-icons/Ionicons";
import { BlurTargetView } from "expo-blur";
import React, {
  type ComponentRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  findNodeHandle,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  hasAgslLiquidGlass,
  NativeLiquidGlassTargetView,
} from "@/components/LiquidGlassNative";
import { GlassTargetProvider } from "@/components/prism/GlassTargetContext";
import { PrismLiquidGlass } from "@/components/prism/PrismLiquidGlass";
import {
  reportWhaleDockOrigin,
  triggerWhaleWave,
} from "@/components/WhaleSummonFX";
import { resolveTint } from "@/constants/backgrounds";
import { useReducedTransparency } from "@/hooks/useReducedTransparency";
import { useSettings } from "@/store/useSettings";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import {
  AppCorner,
  floatingSurfaceLevel,
  PrismSpacing,
  resolveSurfaceColor,
} from "@/theme/prismTokens";
import { selectHaptic } from "@/utils/haptics";
import { renderQuality } from "@/utils/renderQuality";

/**
 * FlClash `navigation_dock.dart` 与 iOS 27 实测参数（`ios-measurements.md`）对齐常量。
 */
export const PRISM_DOCK_METRICS = {
  height: PrismSpacing.dockHeight,
  edgeMargin: PrismSpacing.dockEdgeMargin,
  padding: PrismSpacing.dockPadding,
  itemHeight: PrismSpacing.dockHeight - PrismSpacing.dockPadding * 2,
  bottomClearance: PrismSpacing.dockBottomClearance,
  jellySpeed: 3,
  jellyStretch: 0.2,
  jellyBrake: 25,
  jellySquash: 0.15,
  jellyAspect: 1.4,
  lensGrowth: 8,
  overdrag: 0.35,
  flingProjectionSec: 0.1,
  maxFourItemWidth: 360,
  maxFiveItemWidth: 398,
  maxSingleItemWidth: 86,
} as const;

const JELLY_SPEED = PRISM_DOCK_METRICS.jellySpeed;
const JELLY_STRETCH = PRISM_DOCK_METRICS.jellyStretch;
const JELLY_BRAKE = PRISM_DOCK_METRICS.jellyBrake;
const JELLY_SQUASH = PRISM_DOCK_METRICS.jellySquash;
const JELLY_ASPECT = PRISM_DOCK_METRICS.jellyAspect;
const LENS_GROWTH = PRISM_DOCK_METRICS.lensGrowth;
const OVERDRAG = PRISM_DOCK_METRICS.overdrag;
const FLING_PROJECTION_SEC = PRISM_DOCK_METRICS.flingProjectionSec;

/** 临界阻尼切换弹簧（ζ ≈ 0.96，干脆到位无生硬回弹） */
const TRACK_SPRING = { damping: 32, stiffness: 280, mass: 1 } as const;
/** 拖拽随手跟手弹簧（对齐 FlClash `_followSpring(stiffness: 1024, ratio: 0.9)`） */
const FOLLOW_SPRING = { damping: 57, stiffness: 1024, mass: 1 } as const;
/** 指示器抬升/落回弹簧 */
const LIFT_SPRING = { damping: 24, stiffness: 260, mass: 0.9 } as const;
/** 果冻拉伸/挤压回弹弹簧（对齐 FlClash `_jellySpring(stiffness: 100, ratio: 0.4)`） */
const JELLY_SPRING = { damping: 8, stiffness: 100, mass: 1 } as const;
/** 整体按压微膨弹簧（对齐 FlClash `_pressSpring(stiffness: 311, ratio: 0.593)`） */
const PRESS_SPRING = { damping: 21, stiffness: 311, mass: 1 } as const;

function rubberBand(overshoot: number, limit: number): number {
  "worklet";
  const abs = Math.abs(overshoot);
  const pull = 1 - 1 / ((abs * 0.55) / limit + 1);
  return limit * pull * (overshoot >= 0 ? 1 : -1);
}

function saturate(value: number): number {
  "worklet";
  return 1 - 2 / (Math.exp(2 * value) + 1);
}

function getWorkletClockMs(): number {
  "worklet";
  return Date.now();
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
  hidden: boolean;
  layoutKey: string;
  onPress: () => void;
}

function DockItemSlot({
  dest,
  active,
  left,
  width,
  labelFontSize,
  activeTint,
  inactiveTint,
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

  const iconName = active ? (dest.selectedIcon ?? dest.icon) : dest.icon;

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
        <View style={styles.iconBox}>
          {dest.iconNode ?? (
            <Ionicons
              name={iconName}
              size={22}
              color={active ? activeTint : inactiveTint}
            />
          )}
        </View>
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[
            styles.itemLabel,
            {
              fontSize: labelFontSize,
              fontWeight: active ? "600" : "500",
              color: active ? activeTint : inactiveTint,
            },
          ]}
        >
          {dest.label}
        </Text>
      </Pressable>
    </View>
  );
}

/**
 * FlClash 同款双层液态玻璃悬浮导航栏：
 * - 底板：`<PrismLiquidGlass preset="pill" radius={AppCorner.full} shadow="dock" />`
 * - 指示器：可点击与水平拖拽的 `<PrismLiquidGlass preset="lens" radius={AppCorner.full} />`
 * - 物理：Reanimated 4 + GestureHandler 临界阻尼切换、边缘橡皮筋拉扯与果冻拉伸/刹车挤压形变
 * - 双态：兼容 `floatingNavBar: true` 悬浮胶囊与 `floatingNavBar: false` 贴底栏
 */
export function PrismNavigationDock({
  destinations,
  selectedIndex,
  onSelect,
  floating,
  hidden = false,
  whaleWaveEnabled = false,
  style,
}: PrismNavigationDockProps) {
  const { width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const reduceTransparency = useReducedTransparency();
  const {
    brightness,
    isDark,
    colorScheme,
    floatingNavBar,
    liquidGlassMode,
  } = usePrismTheme();
  const backgroundTint = useSettings((s) => s.backgroundTint);
  const quality = useSettings((s) => s.renderQuality);
  const scaledLabelSize = useScaledFont(10);
  const labelFontSize = Math.min(11.5, Math.max(9, scaledLabelSize));

  const isFloating = floating ?? floatingNavBar;
  const count = Math.max(1, destinations.length);
  const lastIndex = count - 1;
  const clampedIndex = Math.max(0, Math.min(lastIndex, selectedIndex));
  const canCaptureLocalLens =
    liquidGlassMode !== "none" &&
    !reduceTransparency &&
    renderQuality(quality).blur;

  const localTargetRef = useRef<ComponentRef<typeof View> | null>(null);
  const [localTargetId, setLocalTargetId] = useState<number | undefined>(
    undefined,
  );
  const bindLocalTarget = useCallback((node: ComponentRef<typeof View> | null) => {
    localTargetRef.current = node;
    const nextId = node ? (findNodeHandle(node) ?? undefined) : undefined;
    setLocalTargetId((prev) => (prev === nextId ? prev : nextId));
  }, []);
  const LocalTargetContainer = NativeLiquidGlassTargetView ?? BlurTargetView;

  const geometry = useMemo(
    () => computeDockGeometry(windowWidth, count, isFloating),
    [windowWidth, count, isFloating],
  );
  const padX = isFloating
    ? PRISM_DOCK_METRICS.padding
    : (windowWidth - geometry.span) / 2;
  const padY = PRISM_DOCK_METRICS.padding;

  // UI 线程动画状态
  const lensPos = useSharedValue(clampedIndex);
  const lift = useSharedValue(0);
  const jelly = useSharedValue(0);
  const dockScale = useSharedValue(1);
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
  const padXSV = useSharedValue(padX);
  const padYSV = useSharedValue(padY);
  const reducedSV = useSharedValue(Boolean(reducedMotion));

  useEffect(() => {
    pitchSV.set(geometry.pitch);
    firstCenterSV.set(geometry.firstCenter);
    lensWidthSV.set(geometry.lensWidth);
    lastIndexSV.set(lastIndex);
    padXSV.set(padX);
    padYSV.set(padY);
  }, [
    geometry,
    lastIndex,
    padX,
    padY,
    pitchSV,
    firstCenterSV,
    lensWidthSV,
    lastIndexSV,
    padXSV,
    padYSV,
  ]);

  useEffect(() => {
    reducedSV.set(Boolean(reducedMotion));
  }, [reducedMotion, reducedSV]);

  // 外部或点击导致选中项变化时，以临界阻尼弹簧 + 果冻脉冲平滑过渡
  const prevSelectedRef = useRef(clampedIndex);
  useEffect(() => {
    const prev = prevSelectedRef.current;
    prevSelectedRef.current = clampedIndex;

    if (isDragging.get() === 1) return;

    const delta = Math.abs(clampedIndex - prev);
    if (reducedMotion || delta === 0) {
      lensPos.set(clampedIndex);
      jelly.set(0);
      return;
    }

    lensPos.set(withSpring(clampedIndex, TRACK_SPRING));
    const stretchPeak = JELLY_STRETCH * saturate(delta * 1.15);
    const squashPeak = -JELLY_SQUASH * saturate(delta * 0.85);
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
        withSpring(0, JELLY_SPRING),
      ),
    );
  }, [clampedIndex, reducedMotion, isDragging, lensPos, jelly]);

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
    (nextIndex: number) => {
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
        if (!reducedMotion) {
          lift.set(
            withSequence(
              withSpring(0.55, LIFT_SPRING),
              withSpring(0, LIFT_SPRING),
            ),
          );
        }
      }
      if (dest?.isWhaleAnchor && whaleWaveEnabled && target !== clampedIndex) {
        triggerWhaleWave({
          kind: "enter",
          tint: resolveTint(backgroundTint),
        });
      }
      if (target !== clampedIndex) {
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
          const pad = isFloating ? PRISM_DOCK_METRICS.padding : 0;
          const localX = event.x - pad;
          const p = pitchSV.get();
          const rawPos = p > 0 ? (localX - firstCenterSV.get()) / p : 0;
          const maxIdx = lastIndexSV.get();
          const clampedStart = Math.max(0, Math.min(maxIdx, rawPos));
          dragStartPos.set(clampedStart);
          lastHoveredIdx.set(Math.round(clampedStart));
          lastDragVel.set(0);
          lastDragTime.set(getWorkletClockMs());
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
            const now = getWorkletClockMs();
            const dt = Math.max(0.008, (now - lastDragTime.get()) / 1000);
            const velTabs = event.velocityX / p;
            const prevVel = lastDragVel.get();
            const accel = (velTabs - prevVel) / dt;
            const velSign = velTabs >= 0 ? 1 : -1;
            const braking = Math.max(0, -accel * velSign);
            const targetJelly =
              JELLY_STRETCH * saturate(Math.abs(velTabs) / JELLY_SPEED) -
              JELLY_SQUASH * saturate(braking / JELLY_BRAKE);
            jelly.set(withSpring(targetJelly, JELLY_SPRING));
            lastDragVel.set(velTabs);
            lastDragTime.set(now);
          }
        })
        .onEnd((event) => {
          "worklet";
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
                withSpring(0, JELLY_SPRING),
              ),
            );
          }

          runOnJS(commitSelection)(finalIndex);
        })
        .onFinalize(() => {
          "worklet";
          isDragging.set(0);
          if (reducedSV.get()) {
            dockScale.set(1);
            lift.set(0);
            jelly.set(0);
          } else {
            dockScale.set(withSpring(1, PRESS_SPRING));
            lift.set(withSpring(0, LIFT_SPRING));
            jelly.set(withSpring(0, JELLY_SPRING));
          }
        }),
    [
      isFloating,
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

  // 选中指示器透镜的位置、抬升扩大与果冻拉伸形变动画（track 内兜底渲染用）
  const lensAnimStyle = useAnimatedStyle(() => {
    const liftVal = lift.get();
    const stretchVal = jelly.get();
    const growth = LENS_GROWTH * 2 * liftVal;
    const width = Math.max(24, (lensWidthSV.get() + growth) * (1 + stretchVal));
    const height = Math.max(
      28,
      (PRISM_DOCK_METRICS.itemHeight + growth) * (1 - stretchVal * JELLY_ASPECT),
    );
    const cx = firstCenterSV.get() + lensPos.get() * pitchSV.get();
    return {
      left: cx - width / 2,
      top: (PRISM_DOCK_METRICS.itemHeight - height) / 2,
      width,
      height,
    };
  });

  // 顶层原生透镜动画样式（位于 LocalTargetContainer 外部，叠加 padX/padY 对齐图标层）
  const topLensAnimStyle = useAnimatedStyle(() => {
    const liftVal = lift.get();
    const stretchVal = jelly.get();
    const growth = LENS_GROWTH * 2 * liftVal;
    const width = Math.max(24, (lensWidthSV.get() + growth) * (1 + stretchVal));
    const height = Math.max(
      28,
      (PRISM_DOCK_METRICS.itemHeight + growth) * (1 - stretchVal * JELLY_ASPECT),
    );
    const cx = firstCenterSV.get() + lensPos.get() * pitchSV.get();
    return {
      left: padXSV.get() + cx - width / 2,
      top: padYSV.get() + (PRISM_DOCK_METRICS.itemHeight - height) / 2,
      width,
      height,
    };
  });

  // 静止态主题托盘柔色（拖拽抬升后让位于纯折射透镜光效）
  const restingPlatterStyle = useAnimatedStyle(() => {
    const liftVal = lift.get();
    return {
      opacity: 1 - liftVal * 0.72,
    };
  });

  const bottomMargin = isFloating
    ? Math.max(insets.bottom, PRISM_DOCK_METRICS.edgeMargin)
    : 0;
  const attachedBottomPad = Math.max(insets.bottom, 6);
  const restingPlatterColor =
    liquidGlassMode === "none"
      ? rgba(colorScheme.primary, isDark ? 0.2 : 0.12)
      : rgba(colorScheme.onSurface, isDark ? 0.14 : 0.08);
  const inactiveTint = rgba(colorScheme.onSurface, isDark ? 0.68 : 0.62);
  const activeTint = colorScheme.primary;
  const attachedSurface = resolveSurfaceColor(
    colorScheme,
    floatingSurfaceLevel(brightness),
  );
  const useTopNativeLens =
    liquidGlassMode !== "none" && canCaptureLocalLens && hasAgslLiquidGlass;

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
        {/* 选中指示器底托柔色（非原生 AGSL 平台时兼作兜底透镜，不遮挡文字） */}
        <Animated.View
          pointerEvents="none"
          style={[styles.lensWrap, lensAnimStyle]}
        >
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
          {liquidGlassMode !== "none" && !useTopNativeLens ? (
            <PrismLiquidGlass
              preset="lens"
              radius={AppCorner.full}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
        </Animated.View>

        {/* Tab 项层（按单元格中心排布，点击切换 + 无障碍焦点支持） */}
        {destinations.map((dest, index) => {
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
              hidden={hidden}
              layoutKey={`${isFloating ? "f" : "a"}:${Math.round(windowWidth)}`}
              onPress={() => commitSelection(index)}
            />
          );
        })}
      </View>
    </GestureDetector>
  );

  // 顶层液态玻璃透镜（位于 LocalTargetContainer 外部，zIndex 高于图标层，实现真实放大与棱镜色散）
  const topLensNode = useTopNativeLens ? (
    <GlassTargetProvider target={localTargetRef} targetId={localTargetId}>
      <Animated.View
        pointerEvents="none"
        style={[styles.lensWrap, styles.topLensLayer, topLensAnimStyle]}
      >
        <PrismLiquidGlass
          preset="lens"
          radius={AppCorner.full}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </GlassTargetProvider>
  ) : null;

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
          {useTopNativeLens ? (
            <LocalTargetContainer
              ref={bindLocalTarget}
              style={styles.localTargetBox}
            >
              {/* 底板层：FlClash `pill` 双通道磨砂液态玻璃 + 悬浮阴影（采样外层页面 BlurTarget） */}
              <PrismLiquidGlass
                preset="pill"
                radius={AppCorner.full}
                shadow="dock"
                pointerEvents="none"
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.floatingTrackPadding}>{trackContent}</View>
            </LocalTargetContainer>
          ) : (
            <>
              <PrismLiquidGlass
                preset="pill"
                radius={AppCorner.full}
                shadow="dock"
                pointerEvents="none"
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.floatingTrackPadding}>{trackContent}</View>
            </>
          )}
          {topLensNode}
        </Animated.View>
      ) : (
        <Animated.View
          style={[
            styles.attachedBar,
            {
              borderTopColor: rgba(
                colorScheme.outlineVariant,
                isDark ? 0.35 : 0.6,
              ),
              backgroundColor:
                liquidGlassMode === "none" ? attachedSurface : "transparent",
            },
          ]}
        >
          {useTopNativeLens ? (
            <LocalTargetContainer
              ref={bindLocalTarget}
              style={styles.localTargetBox}
            >
              <PrismLiquidGlass
                preset="pill"
                radius={AppCorner.none}
                shadow="none"
                pointerEvents="none"
                style={StyleSheet.absoluteFill}
              />
              <View
                style={[
                  styles.attachedTrackWrap,
                  { paddingBottom: attachedBottomPad },
                ]}
              >
                {trackContent}
              </View>
            </LocalTargetContainer>
          ) : (
            <>
              {liquidGlassMode !== "none" ? (
                <PrismLiquidGlass
                  preset="pill"
                  radius={AppCorner.none}
                  shadow="none"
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
            </>
          )}
          {topLensNode}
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
  localTargetBox: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    overflow: "visible",
  },
  floatingTrackPadding: {
    padding: PRISM_DOCK_METRICS.padding,
    overflow: "visible",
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
  topLensLayer: {
    zIndex: 10,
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
