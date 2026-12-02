import type { PropsWithChildren } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

export function TabEnterSection({
  style,
  children,
}: PropsWithChildren<{
  index: number;
  containsGlass?: boolean;
  style?: StyleProp<ViewStyle>;
}>) {
  return <View style={style}>{children}</View>;
}
