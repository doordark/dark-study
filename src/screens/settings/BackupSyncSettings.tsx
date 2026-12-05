import { BackupRestoreOptions } from "@/components/BackupRestoreOptions";
import { usePrismNestedFill } from "@/components/prism/PrismLiquidGlass";
import { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";

import {
  prismAlert,
  PrismButton,
  PrismListGroup,
} from "@/components/prism";
import { useActiveSchedule, useStore } from "@/store/useStore";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import { pickBackupFile, saveBackupFile, type SelectedBackup } from "@/services/backupFiles";
import { readLocalBackupImage } from "@/services/backupMedia";
import { backupModuleNames, backupSummary } from "@/utils/backup";
import { encodeBackupJson, prepareBackupArchive } from "@/utils/backupArchive";
import { countDistinctCourses } from "@/utils/time";

type Operation = "zip" | "json" | "pick" | "restore";
type ImportMode = "merge" | "replace";
type Feedback = { text: string; error?: boolean };

function confirmPartialExport(omitted: number) {
  return new Promise<boolean>(resolve => {
    prismAlert(
      "部分图片无法打包",
      omitted + " 张本机图片已丢失、无法读取或超出容量限制。其他数据和可读取的图片仍可导出。",
      [
        { text: "取消", style: "cancel", onPress: () => resolve(false) },
        { text: "继续导出", onPress: () => resolve(true) },
      ],
      { onDismiss: () => resolve(false) },
    );
  });
}

export function BackupSyncSettings() {
  const [selection, setSelection] = useState<SelectedBackup | null>(null);
  const [mode, setMode] = useState<ImportMode>("merge");
  const [operation, setOperation] = useState<Operation | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [conflictCount, setConflictCount] = useState(0);
  const inFlight = useRef(false);
  const mounted = useRef(false);
  const selectionRef = useRef<SelectedBackup | null>(null);
  const restoringFile = useRef<SelectedBackup | null>(null);
  const schedules = useStore((s) => s.schedules);
  const activeSchedule = useActiveSchedule();
  const clearActiveCourses = useStore((s) => s.clearActiveCourses);
  const grades = useStore((s) => s.grades);
  const resetToSample = useStore((s) => s.resetToSample);

  const { colorScheme } = usePrismTheme();
  const bodySize = useScaledFont(13.5);
  const hintSize = useScaledFont(12);
  const blockBg = usePrismNestedFill("block");

  const busy = Boolean(operation);
  const isWeb = Platform.OS === "web";
  const textStyle = {
    fontSize: bodySize,
    lineHeight: Math.round(bodySize * 1.45),
    color: colorScheme.onSurface,
  };
  const detailStyle = {
    fontSize: hintSize,
    lineHeight: Math.round(hintSize * 1.45),
    color: colorScheme.onSurfaceVariant,
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (selectionRef.current !== restoringFile.current) selectionRef.current?.dispose?.();
      selectionRef.current = null;
    };
  }, []);

  const showFeedback = (text: string, error = false) => {
    if (mounted.current) setFeedback({ text, error });
  };

  const updateSelection = (next: SelectedBackup | null) => {
    selectionRef.current?.dispose?.();
    selectionRef.current = mounted.current ? next : null;
    if (mounted.current) setSelection(next);
    else next?.dispose?.();
  };

  const run = async (kind: Operation, action: () => Promise<void>) => {
    if (inFlight.current || !mounted.current) return;
    inFlight.current = true;
    setOperation(kind);
    setFeedback(null);
    try {
      await action();
    } catch (error) {
      showFeedback(error instanceof Error ? error.message : "操作未完成，请重试。", true);
    } finally {
      inFlight.current = false;
      if (mounted.current) setOperation(null);
    }
  };

  const exportBackup = (format: "zip" | "json") => void run(format, async () => {
    const { collectBackupSnapshot } = await import("@/services/backupStorage");
    const { backup, images } = await collectBackupSnapshot(format === "zip");
    const archive = format === "zip" ? await prepareBackupArchive(backup, images, readLocalBackupImage) : null;
    if (!mounted.current) return;
    if (archive?.omitted && !await confirmPartialExport(archive.omitted)) {
      showFeedback("已取消导出。");
      return;
    }
    if (!mounted.current) return;
    const saved = await saveBackupFile(backup, archive?.encode() ?? encodeBackupJson(backup), format);
    const names = {
      saved: "已保存 " + saved.name,
      download: "已发起下载 " + saved.name,
      shared: "已完成系统文件操作 · " + saved.name,
      cancelled: "已取消导出。",
    };
    const omissions = archive?.omitted;
    showFeedback(names[saved.status] + (omissions && saved.status !== "cancelled" ? " · 有 " + omissions + " 张图片未打包" : ""));
  });

  const selectBackup = () => void run("pick", async () => {
    let next: SelectedBackup | null = null;
    try {
      next = await pickBackupFile();
      if (!next) {
        showFeedback("已取消选择。");
        return;
      }
      if (!mounted.current) {
        next.dispose?.();
        return;
      }
      const { previewBackupMerge } = await import("@/services/backupStorage");
      const conflicts = await previewBackupMerge(next.backup);
      updateSelection(next);
      if (mounted.current) {
        setMode("merge");
        setConflictCount(conflicts.length);
      }
    } catch (error) {
      next?.dispose?.();
      updateSelection(null);
      throw error;
    }
  });

  const restore = (file: SelectedBackup, restoreMode: ImportMode) => void run("restore", async () => {
    if (selectionRef.current !== file) return;
    const { restoreBackup } = await import("@/services/backupStorage");
    if (!mounted.current) return;
    restoringFile.current = file;
    try {
      const { conflicts } = await restoreBackup(file.backup, restoreMode, file.loadArchive);
      updateSelection(null);
      prismAlert(
        restoreMode === "merge" ? "备份已导入" : "备份已恢复",
        conflicts.length ? conflicts.length + " 处差异保留了本机数据。" : file.name,
      );
    } catch (error) {
      if (!mounted.current) {
        prismAlert("恢复未完成", error instanceof Error ? error.message : undefined);
      } else {
        throw error;
      }
    } finally {
      restoringFile.current = null;
      if (!mounted.current) file.dispose?.();
    }
  });

  const confirmRestore = () => {
    if (!selection) return;
    if (mode === "merge") {
      restore(selection, mode);
      return;
    }
    prismAlert(
      "覆盖恢复这些数据？",
      "将使用备份中的版本替换本机的" + backupModuleNames(selection.backup).join("、") + "。建议先导出当前备份。",
      [
        { text: "取消", style: "cancel" },
        { text: "确认覆盖", style: "destructive", onPress: () => restore(selection, "replace") },
      ],
    );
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
            showFeedback(`已清空「${activeSchedule.name}」的课程。`);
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
            showFeedback("已重置为示例数据。");
          },
        },
      ],
    );
  };

  const summary = selection ? backupSummary(selection.backup) : null;

  return (
    <View style={styles.root}>
      <PrismListGroup
        header="本地备份与恢复"
        atTop
        footer="备份包含课表、成绩、聊天、农场、星空和偏好。API 密钥、联网用量及待执行的聊天操作保留在本机。"
      >
        <View style={styles.groupBlock}>
          {!isWeb ? (
            <>
              <Text style={detailStyle}>
                ZIP 包含可读的本机背景和聊天图片，远程图片保留原链接。
                {Platform.OS === "ios" ? " 在系统菜单选择「存储到文件」。" : ""}
              </Text>
              <PrismButton
                label="导出备份包"
                icon="download-outline"
                loading={operation === "zip"}
                disabled={busy}
                fullWidth
                onPress={() => exportBackup("zip")}
              />
            </>
          ) : null}
          <PrismButton
            label={isWeb ? "导出 JSON 备份" : "仅导出数据（JSON）"}
            variant={isWeb ? "filled" : "text"}
            loading={operation === "json"}
            disabled={busy}
            fullWidth
            size={isWeb ? "md" : "section"}
            onPress={() => exportBackup("json")}
          />
          <PrismButton
            label={selection ? "重新选择备份" : "选择备份文件"}
            icon="folder-open-outline"
            variant="tonal"
            loading={operation === "pick"}
            disabled={busy}
            fullWidth
            onPress={selectBackup}
          />

          {feedback ? (
            <Text
              accessibilityLiveRegion="polite"
              style={[textStyle, { fontWeight: "600", color: feedback.error ? colorScheme.error : colorScheme.onSurface }]}
            >
              {feedback.text}
            </Text>
          ) : null}

          {selection && summary ? (
            <View style={styles.previewSection}>
              <View style={[styles.previewBox, { backgroundColor: blockBg }]}>
                <Text style={[textStyle, { fontWeight: "700" }]}>{selection.name}</Text>
                <Text style={detailStyle}>
                  {new Date(selection.backup.createdAt).toLocaleString()} · {(selection.bytes / 1_000_000).toFixed(2)} MB
                </Text>
                <Text style={detailStyle}>
                  {summary.schedules} 份课表 · {summary.courses} 条课程 · {summary.grades} 条成绩 · {summary.messages} 条聊天
                  {summary.farm ? " · 含农场进度" : ""}
                  {selection.imageCount ? " · " + selection.imageCount + " 张图片" : ""}
                </Text>
                <Text style={detailStyle}>{backupModuleNames(selection.backup).join("、")}</Text>
                {isWeb && selection.imageCount > 0 ? (
                  <Text style={detailStyle}>网页版仅恢复包内的数据，图片可在手机端恢复。</Text>
                ) : null}
              </View>
              <BackupRestoreOptions mode={mode} onChange={setMode} disabled={busy} />
              {mode === "merge" && conflictCount > 0 ? (
                <Text style={detailStyle}>预计有 {conflictCount} 处差异保留本机值。</Text>
              ) : null}
              <PrismButton
                label={mode === "replace" ? "覆盖恢复" : "合并导入"}
                variant={mode === "replace" ? "destructive" : "filled"}
                disabled={busy}
                loading={operation === "restore"}
                fullWidth
                onPress={confirmRestore}
              />
              <PrismButton
                label="取消导入"
                variant="text"
                size="section"
                disabled={busy}
                fullWidth
                onPress={() => {
                  updateSelection(null);
                  showFeedback("已取消导入。");
                }}
              />
            </View>
          ) : null}
        </View>
      </PrismListGroup>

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
    gap: 4,
    padding: 14,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
  },
});
