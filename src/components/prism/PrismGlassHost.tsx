import { BlurTargetView } from "expo-blur";
import { useIsFocused } from "expo-router";
import React, {
  type ComponentRef,
  useCallback,
  useRef,
  useState,
} from "react";
import {
  findNodeHandle,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";

import { NativeLiquidGlassTargetView } from "@/components/LiquidGlassNative";
import { GlassSamplingScope, GlassTargetProvider } from "@/components/prism/GlassTargetContext";
import { useReducedTransparency } from "@/hooks/useReducedTransparency";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { resolveSurfaceColor } from "@/theme/prismTokens";

export interface PrismGlassHostProps {
  /** 可滚动正文内容，放于原生 BlurTarget 内供悬浮控件实时采样与折射 */
  children: React.ReactNode;
  /** 悬浮在页面之上的液态玻璃控件（如顶栏按钮、底栏胶囊、浮层横幅） */
  overlay?: React.ReactNode;
  /** 可选页面底色覆写；默认使用 HCT 主题 `page` 层级色 */
  backgroundColor?: string;
  /** 透明背景模式（例如包裹透明浮层时关闭默认底色） */
  transparentBackground?: boolean;
  /** 显式开关 BlurTarget 捕获；默认遵循 liquidGlassMode */
  captureEnabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * 实时折射宿主：将页面底色与滚动正文放在 `LiquidGlassTargetView`（或 `BlurTargetView`）内部，
 * 并将 `overlay` 悬浮层放到其外部兄弟节点，使悬浮底栏与按钮能实时折射背后滚动的文字与卡片。
 */
export function PrismGlassHost({
  children,
  overlay,
  backgroundColor,
  transparentBackground = false,
  captureEnabled,
  style,
}: PrismGlassHostProps) {
  const { colorScheme, liquidGlassMode } = usePrismTheme();
  const reduceTransparency = useReducedTransparency();
  const hostFocused = useIsFocused();

  const shouldCapture =
    Boolean(overlay) &&
    (captureEnabled ?? true) &&
    liquidGlassMode !== "none" &&
    !reduceTransparency;

  const targetRef = useRef<ComponentRef<typeof View> | null>(null);
  const [targetId, setTargetId] = useState<number | undefined>(undefined);

  const bindTarget = useCallback((node: ComponentRef<typeof View> | null) => {
    targetRef.current = node;
    const nextId = node ? (findNodeHandle(node) ?? undefined) : undefined;
    React.startTransition(() => {
      setTargetId((prev) => (prev === nextId ? prev : nextId));
    });
  }, []);

  const TargetContainer = NativeLiquidGlassTargetView ?? BlurTargetView;
  const pageFill = transparentBackground
    ? "transparent"
    : (backgroundColor ?? resolveSurfaceColor(colorScheme, "page"));

  return (
    <View style={[styles.root, { backgroundColor: pageFill }, style]}>
      {shouldCapture ? (
        <TargetContainer
          ref={bindTarget}
          style={[styles.targetLayer, { backgroundColor: pageFill }]}
        >
          {/* 屏蔽目标内部子级继承同一 target，避免祖先嵌套递归采样 */}
          <GlassTargetProvider target={undefined} targetId={undefined}>
            {children}
          </GlassTargetProvider>
        </TargetContainer>
      ) : (
        <View style={[styles.targetLayer, { backgroundColor: pageFill }]}>
          <GlassTargetProvider target={undefined} targetId={undefined}>
            {children}
          </GlassTargetProvider>
        </View>
      )}

      {overlay ? (
        <GlassTargetProvider
          target={shouldCapture ? targetRef : undefined}
          targetId={shouldCapture ? targetId : undefined}
        >
          <GlassSamplingScope paused={!hostFocused}>
            <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
              {overlay}
            </View>
          </GlassSamplingScope>
        </GlassTargetProvider>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: "hidden",
  },
  targetLayer: {
    flex: 1,
  },
});
