import { useState } from "react";
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { usePrismNestedFill } from "@/components/prism";
import { useWhalePersona } from "@/store/useWhalePersona";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import { renderPersonaText } from "@/utils/whalePersona";

/**
 * 聊天里的生成图：加载中转圈，失败给一句可爱兜底，
 * 尺寸固定，避免图片加载时气泡跳动。
 */
export function ChatImage({
  uri,
  aspectRatio = 1,
}: {
  uri: string;
  aspectRatio?: number;
}) {
  const { colorScheme } = usePrismTheme();
  const blockFill = usePrismNestedFill("block");
  const errorSize = useScaledFont(10.5);
  const persona = useWhalePersona((s) => s.persona);
  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");

  return (
    <View
      style={[
        styles.container,
        { aspectRatio, backgroundColor: blockFill },
      ]}
    >
      {status !== "error" ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onLoad={() => setStatus("ok")}
          onError={() => setStatus("error")}
        />
      ) : (
        <Text
          style={[
            styles.errorText,
            {
              fontSize: errorSize,
              lineHeight: Math.round(errorSize * 1.5),
              color: colorScheme.onSurfaceVariant,
            },
          ]}
        >
          {renderPersonaText("画布被海浪卷走了…{{user}}再让我画一次吧", persona)}
        </Text>
      )}
      {status === "loading" ? (
        <ActivityIndicator size="small" color={colorScheme.primary} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: 208,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  errorText: {
    paddingHorizontal: 16,
    textAlign: "center",
  },
});
