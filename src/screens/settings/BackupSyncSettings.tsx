import { BackupRestoreOptions } from "@/components/BackupRestoreOptions";
import { usePrismNestedFill } from "@/components/prism/PrismLiquidGlass";
import React, { Suspense, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import {
  prismAlert,
  PrismButton,
  PrismListGroup,
} from "@/components/prism";
import { useActiveSchedule, useStore } from "@/store/useStore";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import { backupSummary, type Backup } from "@/utils/backup";
import { countDistinctCourses } from "@/utils/time";

import { SettingsCategoryFallback } from "./SettingsShared";

const LazyWebdavSyncCard = React.lazy(() =>
  import("@/components/WebdavSyncCard").then((m) => ({
    default: m.WebdavSyncCard,
  })),
);

export function BackupSyncSettings() {
  const [backup, setBackup] = useState<Backup | null>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const schedules = useStore((s) => s.schedules);
  const activeSchedule = useActiveSchedule();
  const clearActiveCourses = useStore((s) => s.clearActiveCourses);
  const grades = useStore((s) => s.grades);
  const resetToSample = useStore((s) => s.resetToSample);

  const { colorScheme } = usePrismTheme();
  const bodySize = useScaledFont(13.5);
  const hintSize = useScaledFont(12);
  const blockBg = usePrismNestedFill("block");

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "操作未完成，请重试",
      );
    } finally {
      setBusy(false);
    }
  };

  const totalCourses = schedules.reduce(
    (sum, s) => sum + countDistinctCourses(s.courses),
    0,
  );
  const activeCourseCount = countDistinctCourses(activeSchedule.courses);

  const confirmClearCurrentCourses = () => {
    if (!activeSchedule.courses.length) {
      prismAlert("当前课表已为空");
      return;
    }
    prismAlert(
      "清空当前课表课程？",
      `将清空「${activeSchedule.name}」中的 ${activeCourseCount} 门课程（共 ${activeSchedule.courses.length} 条记录），保留作息时间、学期日期以及其他课表和成绩。此操作不可撤销。`,
      [
        { text: "取消", style: "cancel" },
        {
          text: "确认清空",
          style: "destructive",
          onPress: () => {
            clearActiveCourses();
            setMessage(`已清空「${activeSchedule.name}」的课程。`);
          },
        },
      ],
    );
  };

  const confirmResetAll = () => {
    prismAlert(
      "重置全部课表与成绩？",
      `此操作将清空当前全部 ${schedules.length} 份课表（共 ${totalCourses} 门课）以及 ${grades.length} 条成绩和绩点规则，并恢复为默认示例数据。操作不可撤销，建议先导出备份。`,
      [
        { text: "取消", style: "cancel" },
        {
          text: "确认重置",
          style: "destructive",
          onPress: () => {
            resetToSample();
            setMessage("已重置为示例数据。");
          },
        },
      ],
    );
  };

  const summary = backup ? backupSummary(backup) : null;

  return (
    <View style={styles.root}>
      <PrismListGroup
        header="本地备份与恢复"
        atTop
        footer="备份不含 API 密钥、联网用量及本地图片文件；聊天中的待应用课程操作不会恢复。"
      >
        <View style={styles.groupBlock}>
          <Text
            style={{
              fontSize: bodySize,
              lineHeight: Math.round(bodySize * 1.45),
              color: colorScheme.onSurface,
            }}
          >
            保存课表、成绩、农场进度、星空记录、人物记忆和偏好，便于换设备或恢复数据。
          </Text>

          <PrismButton
            label="导出备份"
            icon="download-outline"
            loading={busy}
            disabled={busy}
            fullWidth
            onPress={() =>
              void run(async () => {
                const { collectBackup } = await import(
                  "@/services/backupStorage"
                );
                const { saveBackupFile } = await import(
                  "@/services/backupFiles"
                );
                if (await saveBackupFile(await collectBackup())) {
                  setMessage("备份已导出，请保存好备份文件。");
                }
              })
            }
          />

          <PrismButton
            label="选择备份并预览"
            icon="folder-open-outline"
            variant="tonal"
            disabled={busy}
            fullWidth
            onPress={() =>
              void run(async () => {
                const { pickBackupFile } = await import(
                  "@/services/backupFiles"
                );
                const value = await pickBackupFile();
                if (value) {
                  setBackup(value);
                  setMode("merge");
                }
              })
            }
          />

          {backup && summary ? (
            <View style={styles.previewSection}>
              <View style={[styles.previewBox, { backgroundColor: blockBg }]}>
                <Text
                  style={{
                    fontSize: bodySize,
                    fontWeight: "700",
                    color: colorScheme.onSurface,
                  }}
                >
                  文件校验通过 · {new Date(backup.createdAt).toLocaleString()}
                </Text>
                <Text
                  style={{
                    marginTop: 4,
                    fontSize: hintSize,
                    lineHeight: Math.round(hintSize * 1.45),
                    color: colorScheme.onSurfaceVariant,
                  }}
                >
                  {summary.schedules} 份课表 · {summary.courses} 条课程 ·{" "}
                  {summary.grades} 条成绩 · {summary.messages} 条聊天
                  {summary.farm
                    ? ` · 含农场进度（${summary.coins} dark币）`
                    : ""}
                </Text>
              </View>

              <BackupRestoreOptions mode={mode} onChange={setMode} disabled={busy} />

              <PrismButton
                label={
                  mode === "replace" ? "确认覆盖以上数据" : "确认合并以上数据"
                }
                tintColor={colorScheme.success}
                disabled={busy}
                loading={busy}
                fullWidth
                onPress={() =>
                  void run(async () => {
                    const { restoreBackup } = await import(
                      "@/services/backupStorage"
                    );
                    await restoreBackup(backup, mode);
                    setBackup(null);
                    setMessage("数据已恢复。");
                  })
                }
              />

              <PrismButton
                label="取消恢复"
                variant="text"
                disabled={busy}
                fullWidth
                onPress={() => setBackup(null)}
              />
            </View>
          ) : null}

          {message ? (
            <Text
              accessibilityLiveRegion="polite"
              style={{
                fontSize: bodySize,
                fontWeight: "600",
                color: colorScheme.primary,
              }}
            >
              {message}
            </Text>
          ) : null}
        </View>
      </PrismListGroup>

      <Suspense
        fallback={<SettingsCategoryFallback label="加载 WebDAV 云同步…" />}
      >
        <LazyWebdavSyncCard />
      </Suspense>

      <PrismListGroup header="重置课表">
        <View style={styles.groupBlock}>
          <Text
            style={{
              fontSize: hintSize,
              lineHeight: Math.round(hintSize * 1.45),
              color: colorScheme.onSurfaceVariant,
            }}
          >
            当前课表「{activeSchedule.name}」共有 {activeCourseCount} 门课；全库共有{" "}
            {schedules.length} 份课表（{totalCourses} 门课）和 {grades.length}{" "}
            条成绩记录。建议操作前先导出备份。
          </Text>
          <PrismButton
            label="清空当前课表课程"
            variant="destructive"
            disabled={busy}
            fullWidth
            onPress={confirmClearCurrentCourses}
          />
          <PrismButton
            label="重置全部课表与成绩为示例数据"
            variant="destructive"
            disabled={busy}
            fullWidth
            onPress={confirmResetAll}
          />
        </View>
      </PrismListGroup>
    </View>
  );
}

export default BackupSyncSettings;

const styles = StyleSheet.create({
  root: {
    gap: 14,
  },
  groupBlock: {
    padding: 16,
    gap: 12,
  },
  previewSection: {
    gap: 10,
    marginTop: 4,
  },
  previewBox: {
    padding: 14,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
  },
});
