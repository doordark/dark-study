import { Switch, type SwitchProps } from "react-native";

import { rgba } from "@/theme/hct";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { selectHaptic } from "@/utils/haptics";

export interface PrismSwitchProps extends Pick<SwitchProps, "disabled" | "accessibilityLabel" | "style"> {
  value: boolean;
  onValueChange: (next: boolean) => void;
  haptic?: boolean;
}

export function PrismSwitch({ onValueChange, haptic = true, ...props }: PrismSwitchProps) {
  const { colorScheme, isDark } = usePrismTheme();
  const offTrack = rgba(colorScheme.onSurface, isDark ? 0.24 : 0.18);
  return (
    <Switch
      {...props}
      trackColor={{ true: colorScheme.primary, false: offTrack }}
      ios_backgroundColor={offTrack}
      thumbColor="#FFFFFF"
      onValueChange={(next) => {
        if (haptic) selectHaptic();
        onValueChange(next);
      }}
    />
  );
}
