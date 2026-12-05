import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { PrismDialog, type PrismDialogAction } from "@/components/prism";
import {
  commitSchedulePreview,
  undoSchedulePreview,
  type ScheduleActionPreview,
} from "@/services/assistantSchedule";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";

export interface ScheduleChangeDialogProps {
  preview: ScheduleActionPreview | null;
  visible?: boolean;
  onClose: () => void;
  onApplied: () => void;
}

export function ScheduleChangeDialog({
  preview,
  visible,
  onClose,
  onApplied,
}: ScheduleChangeDialogProps) {
  const { colorScheme } = usePrismTheme();
  const itemTitleSize = useScaledFont(14);
  const detailSize = useScaledFont(13);

  const resolvedVisible = visible ?? Boolean(preview);
  const [lastPreview, setLastPreview] = useState<ScheduleActionPreview | null>(
    preview,
  );
  const [prevPreview, setPrevPreview] = useState<ScheduleActionPreview | null>(
    preview,
  );
  const [prevVisible, setPrevVisible] = useState(resolvedVisible);
  const [applied, setApplied] = useState(false);
  const [message, setMessage] = useState("");

  if (preview !== prevPreview) {
    setPrevPreview(preview);
    if (preview) {
      setLastPreview(preview);
      setApplied(false);
      setMessage("");
    }
  }
  if (resolvedVisible !== prevVisible) {
    setPrevVisible(resolvedVisible);
    if (resolvedVisible) {
      setApplied(false);
      setMessage("");
    }
  }

  const activePreview = preview ?? lastPreview;
  const actions: PrismDialogAction[] = activePreview
    ? [
        {
          label: applied || !activePreview.hasChanges ? "关闭" : "取消",
          role: "cancel",
          onPress: onClose,
        },
        ...(activePreview.hasChanges
          ? [
              {
                label: applied ? "撤销本次变更" : "应用可执行项",
                role: "default" as const,
                onPress: () => {
                  if (applied) {
                    if (undoSchedulePreview(activePreview)) {
                      onClose();
                    } else {
                      setMessage("课表之后又有变更，无法安全撤销这次操作。");
                    }
                  } else if (commitSchedulePreview(activePreview)) {
                    setApplied(true);
                    setMessage("");
                    onApplied();
                  } else {
                    setMessage("课表已更新，请关闭后重新预览。");
                  }
                },
              },
            ]
          : []),
      ]
    : [];

  return (
    <PrismDialog
      visible={resolvedVisible && Boolean(activePreview)}
      onClose={onClose}
      title={applied ? "课表变更结果" : "预览课表变更"}
      actions={actions}
    >
      {activePreview ? (
        <View style={styles.body}>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {activePreview.changes.map(({ result, details }, index) => (
              <View key={index} style={styles.changeGroup}>
                <Text
                  style={{
                    fontSize: itemTitleSize,
                    lineHeight: Math.round(itemTitleSize * 1.38),
                    fontWeight: "600",
                    color: colorScheme.onSurface,
                  }}
                >
                  {index + 1}. {result}
                </Text>
                {details.map((detail, i) => (
                  <Text
                    key={i}
                    style={{
                      fontSize: detailSize,
                      lineHeight: Math.round(detailSize * 1.42),
                      color: detail.startsWith("时间冲突")
                        ? colorScheme.warning
                        : colorScheme.onSurfaceVariant,
                    }}
                  >
                    {detail}
                  </Text>
                ))}
              </View>
            ))}
          </ScrollView>
          {message ? (
            <Text
              accessibilityLiveRegion="polite"
              style={{
                fontSize: detailSize,
                lineHeight: Math.round(detailSize * 1.4),
                color: colorScheme.warning,
              }}
            >
              {message}
            </Text>
          ) : null}
        </View>
      ) : null}
    </PrismDialog>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: 10,
  },
  scroll: {
    maxHeight: 320,
    flexGrow: 0,
    flexShrink: 1,
  },
  scrollContent: {
    gap: 12,
  },
  changeGroup: {
    gap: 4,
  },
});
