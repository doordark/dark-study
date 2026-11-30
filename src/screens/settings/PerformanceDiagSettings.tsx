import React, { useState, useSyncExternalStore } from "react";
import { StyleSheet, Text, View } from "react-native";

import {
  PrismButton,
  PrismListGroup,
  PrismRow,
} from "@/components/prism";
import { useSettings } from "@/store/useSettings";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { flushPendingWrites } from "@/utils/coalescedWriter";
import { storageHealth } from "@/utils/coordinatedStorage";
import { RENDER_QUALITY, type RenderQuality } from "@/utils/renderQuality";
import { aiRequests } from "@/utils/requestCoordinator";

export function PerformanceDiagSettings() {
  const quality = useSettings((s) => s.renderQuality);
  const setQuality = useSettings((s) => s.setRenderQuality);
  const requests = useSyncExternalStore(
    aiRequests.subscribe,
    aiRequests.getSnapshot,
    aiRequests.getSnapshot,
  );
  const failedSaves = useSyncExternalStore(
    storageHealth.subscribe,
    storageHealth.getSnapshot,
    storageHealth.getSnapshot,
  );
  const [details, setDetails] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const { colorScheme } = usePrismTheme();
  const bodySize = useScaledFont(13);
  const hintSize = useScaledFont(12);

  const qualityKeys = Object.keys(RENDER_QUALITY) as RenderQuality[];

  return (
    <View style={styles.root}>
      <PrismListGroup
        header="画面表现"
        atTop
        footer="立即生效。人物走动、对话和游戏进度不受画质选择影响；系统的减少动态效果设置继续优先生效。"
      >
        {qualityKeys.map((key) => (
          <PrismRow
            key={key}
            title={RENDER_QUALITY[key].label}
            subtitle={RENDER_QUALITY[key].hint}
            selected={key === quality}
            onPress={() => setQuality(key)}
          />
        ))}
      </PrismListGroup>

      <PrismListGroup header="本地保存状态">
        <View style={styles.block}>
          <Text
            style={{
              fontSize: bodySize,
              lineHeight: Math.round(bodySize * 1.45),
              color: failedSaves.length
                ? colorScheme.error
                : colorScheme.onSurface,
            }}
          >
            {failedSaves.length
              ? `${failedSaves.length} 项数据尚未保存成功，当前修改仍保留在内存中。`
              : "本次启动暂未发现保存错误。"}
          </Text>
          {failedSaves.length ? (
            <PrismButton
              label={retrying ? "正在重试…" : "重试保存"}
              variant="tonal"
              size="section"
              loading={retrying}
              disabled={retrying}
              onPress={() => {
                setRetrying(true);
                void flushPendingWrites()
                  .catch(() => {})
                  .finally(() => setRetrying(false));
              }}
            />
          ) : null}
        </View>
      </PrismListGroup>

      <PrismListGroup
        header="AI 请求状态"
        footer="主动操作优先，后台闲聊最多同时处理一项。各功能仍使用原有额度。"
      >
        <PrismRow
          title="当前队列"
          value={`处理 ${requests.active} · 等待 ${requests.queued}`}
        />
        <PrismRow
          title={details ? "收起耗时记录" : "查看最近请求耗时"}
          chevron
          onPress={() => setDetails((value) => !value)}
        />
        {details ? (
          <View style={styles.recordsBlock}>
            {requests.recent.length > 0 ? (
              requests.recent.slice(0, 8).map((record, index) => (
                <Text
                  key={index}
                  style={{
                    fontSize: hintSize,
                    lineHeight: Math.round(hintSize * 1.45),
                    color: colorScheme.onSurfaceVariant,
                  }}
                >
                  {record.label} ·{" "}
                  {record.outcome === "success"
                    ? "完成"
                    : record.outcome === "cancelled"
                      ? "取消"
                      : "未完成"}{" "}
                  · 等待 {(record.waitMs / 1000).toFixed(1)} 秒 · 处理{" "}
                  {(record.durationMs / 1000).toFixed(1)} 秒
                </Text>
              ))
            ) : (
              <Text
                style={{
                  fontSize: hintSize,
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                本次启动还没有请求记录。
              </Text>
            )}
          </View>
        ) : null}
      </PrismListGroup>
    </View>
  );
}

export default PerformanceDiagSettings;

const styles = StyleSheet.create({
  root: {
    gap: 14,
  },
  block: {
    padding: 16,
    gap: 10,
  },
  recordsBlock: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 6,
  },
});
