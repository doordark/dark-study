import { BackupRestoreOptions } from "@/components/BackupRestoreOptions";
import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import { PrismButton, PrismCard, PrismChip, PrismListGroup, PrismRow, PrismSwitch, PrismTextField } from "@/components/prism";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { getWebdavPassword } from "@/services/webdavCredentials";
import {
  DEFAULT_WEBDAV_REMOTE_PATH,
  WEBDAV_PRESETS,
  getWebdavPreset,
  normalizeWebdavRemotePath,
  pullBackupFromWebdav,
  pushBackupToWebdav,
  restoreWebdavBackup,
  testWebdavConnection,
  type BackupSummary,
} from "@/services/webdavSync";
import { useWebdavSettings } from "@/store/useWebdavSettings";
import type { Backup } from "@/utils/backup";

type NoticeTone = "neutral" | "success" | "error";

interface ActionNotice {
  tone: NoticeTone;
  text: string;
}

function formatSyncTime(timestamp: number | null): string {
  if (!timestamp || !Number.isFinite(timestamp)) return "尚未同步";
  try {
    return new Date(timestamp).toLocaleString();
  } catch {
    return "已同步";
  }
}

export function WebdavSyncCard() {
  const { colorScheme } = usePrismTheme();
  const noteSize = useScaledFont(13);
  const preset = useWebdavSettings((s) => s.preset);
  const serverUrl = useWebdavSettings((s) => s.serverUrl);
  const username = useWebdavSettings((s) => s.username);
  const remotePath = useWebdavSettings((s) => s.remotePath);
  const autoSyncOnLaunch = useWebdavSettings((s) => s.autoSyncOnLaunch);
  const lastSyncAt = useWebdavSettings((s) => s.lastSyncAt);
  const lastSyncMessage = useWebdavSettings((s) => s.lastSyncMessage);
  const hasPassword = useWebdavSettings((s) => s.hasPassword);

  const setPreset = useWebdavSettings((s) => s.setPreset);
  const setServerUrl = useWebdavSettings((s) => s.setServerUrl);
  const setUsername = useWebdavSettings((s) => s.setUsername);
  const setRemotePath = useWebdavSettings((s) => s.setRemotePath);
  const setAutoSyncOnLaunch = useWebdavSettings((s) => s.setAutoSyncOnLaunch);
  const setLastSync = useWebdavSettings((s) => s.setLastSync);
  const refreshPasswordStatus = useWebdavSettings(
    (s) => s.refreshPasswordStatus,
  );
  const savePassword = useWebdavSettings((s) => s.savePassword);
  const clearPassword = useWebdavSettings((s) => s.clearPassword);

  const [passwordDraft, setPasswordDraft] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const [pulled, setPulled] = useState<{
    backup: Backup;
    summary: BackupSummary;
  } | null>(null);
  const [restoreMode, setRestoreMode] = useState<"merge" | "replace">("merge");

  const activePreset = getWebdavPreset(preset);
  const busy = busyAction !== null;

  useEffect(() => {
    void refreshPasswordStatus().catch(() => {});
  }, [refreshPasswordStatus]);

  const resolveActivePassword = async (): Promise<string> => {
    const typed = passwordDraft.trim();
    if (typed) {
      await savePassword(typed);
      setPasswordDraft("");
      return typed;
    }
    return getWebdavPassword();
  };

  const buildCurrentConfig = () => {
    const resolvedRemotePath = remotePath.trim() || DEFAULT_WEBDAV_REMOTE_PATH;
    return {
      serverUrl: serverUrl.trim(),
      username: username.trim(),
      remotePath: resolvedRemotePath,
    };
  };

  const runAction = async (
    label: string,
    action: () => Promise<void>,
  ): Promise<void> => {
    if (busy) return;
    setBusyAction(label);
    setNotice(null);
    try {
      await action();
    } catch (error) {
      const text =
        error instanceof Error ? error.message : "WebDAV 操作未完成，请重试";
      setNotice({ tone: "error", text });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSavePassword = () =>
    void runAction("保存密码", async () => {
      const trimmed = passwordDraft.trim();
      if (!trimmed) {
        setNotice({ tone: "error", text: "请先输入应用密码后再保存" });
        return;
      }
      await savePassword(trimmed);
      setPasswordDraft("");
      setNotice({
        tone: "success",
        text: "应用密码已保存至本机系统安全存储。",
      });
    });

  const handleClearPassword = () =>
    void runAction("清除密码", async () => {
      await clearPassword();
      setPasswordDraft("");
      setNotice({ tone: "neutral", text: "已清除本地保存的 WebDAV 密码。" });
    });

  const handleTestConnection = () =>
    void runAction("测试连接", async () => {
      const password = await resolveActivePassword();
      const config = buildCurrentConfig();
      const result = await testWebdavConnection(config, password);
      setNotice({
        tone: result.ok ? "success" : "error",
        text: result.message,
      });
    });

  const handlePushBackup = () =>
    void runAction("上传备份", async () => {
      const password = await resolveActivePassword();
      const config = buildCurrentConfig();
      const normalizedPath = normalizeWebdavRemotePath(config.remotePath);
      if (normalizedPath !== remotePath) {
        setRemotePath(normalizedPath);
      }
      const result = await pushBackupToWebdav(
        { ...config, remotePath: normalizedPath },
        password,
      );
      const summaryText = `已上传到云端（${result.summary.schedules} 份课表 · ${result.summary.courses} 条课程 · ${result.summary.grades} 条成绩）`;
      setLastSync({
        lastSyncAt: Date.now(),
        lastSyncMessage: summaryText,
      });
      setNotice({ tone: "success", text: summaryText });
    });

  const handlePullPreview = () =>
    void runAction("拉取云端备份", async () => {
      const password = await resolveActivePassword();
      const config = buildCurrentConfig();
      const normalizedPath = normalizeWebdavRemotePath(config.remotePath);
      if (normalizedPath !== remotePath) {
        setRemotePath(normalizedPath);
      }
      const result = await pullBackupFromWebdav(
        { ...config, remotePath: normalizedPath },
        password,
      );
      setPulled(result);
      setRestoreMode("merge");
      setNotice({
        tone: "success",
        text: "云端备份校验通过，请确认下方恢复方式。",
      });
    });

  const handleConfirmRestore = () => {
    if (!pulled) return;
    const targetBackup = pulled.backup;
    const selectedMode = restoreMode;
    void runAction("恢复云端备份", async () => {
      await restoreWebdavBackup(targetBackup, selectedMode);
      setPulled(null);
      const text =
        selectedMode === "replace"
          ? "已从云端备份覆盖恢复数据。"
          : "已从云端备份合并导入数据。";
      setLastSync({
        lastSyncAt: Date.now(),
        lastSyncMessage: text,
      });
      setNotice({ tone: "success", text });
    });
  };

  const liveMessage = notice?.text || lastSyncMessage;
  const liveTone: NoticeTone = notice?.tone ?? "neutral";

  const noteStyle = { fontSize: noteSize, lineHeight: Math.round(noteSize * 1.45), color: colorScheme.onSurfaceVariant };
  const statusColor = liveTone === "success" ? colorScheme.success
    : liveTone === "error" ? colorScheme.error : colorScheme.onSurfaceVariant;
  const showSyncWarning = autoSyncOnLaunch && (!serverUrl.trim() ||
    (username.trim().length > 0 && !hasPassword && !passwordDraft.trim()));

  return (
    <PrismListGroup header="WebDAV 云端同步">
      <View style={{ padding: 16, gap: 14 }}>
        <Text style={noteStyle}>直连个人网盘或自建 NAS，跨设备传输与恢复完整备份。</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {WEBDAV_PRESETS.map((item) => (
            <PrismChip
              key={item.id}
              label={item.label}
              selected={preset === item.id}
              disabled={busy}
              accessibilityRole="radio"
              onPress={() => { setPreset(item.id); setNotice(null); }}
            />
          ))}
        </View>
        <Text style={noteStyle}>{activePreset.hint}</Text>
        <PrismTextField
          label="服务器地址"
          accessibilityLabel="WebDAV 服务器地址"
          editable={!busy}
          value={serverUrl}
          onChangeText={(value) => { setServerUrl(value); setNotice(null); }}
          placeholder={activePreset.placeholderUrl}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <PrismTextField
          label="用户名"
          accessibilityLabel="WebDAV 用户名"
          editable={!busy}
          value={username}
          onChangeText={(value) => { setUsername(value); setNotice(null); }}
          placeholder={activePreset.usernamePlaceholder}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <PrismTextField
          label="应用密码"
          trailingLabel="仅存本机系统安全存储"
          accessibilityLabel="WebDAV 应用密码"
          editable={!busy}
          value={passwordDraft}
          onChangeText={(value) => { setPasswordDraft(value); setNotice(null); }}
          placeholder={hasPassword ? "已保存密码，留空沿用" : activePreset.passwordHint}
          autoCapitalize="none"
          autoCorrect={false}
          passwordToggle
        />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <PrismButton label="保存密码" size="section" variant="tonal" style={{ flex: 1 }}
            disabled={busy || !passwordDraft.trim()} onPress={handleSavePassword} />
          <PrismButton label="清除密码" size="section" variant="destructive" style={{ flex: 1 }}
            disabled={busy || (!hasPassword && !passwordDraft.trim())} onPress={handleClearPassword} />
        </View>
        <PrismTextField
          label="远程备份路径"
          trailingLabel={remotePath.trim() !== DEFAULT_WEBDAV_REMOTE_PATH ? "恢复默认路径" : undefined}
          onTrailingLabelPress={busy ? undefined : () => setRemotePath(DEFAULT_WEBDAV_REMOTE_PATH)}
          editable={!busy}
          value={remotePath}
          onChangeText={(value) => { setRemotePath(value); setNotice(null); }}
          placeholder={DEFAULT_WEBDAV_REMOTE_PATH}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <PrismCard>
          <PrismRow
            title="启动时自动同步"
            subtitle="打开应用时静默检查云端备份。若有更新则安全合并，保留本机更新的课表、成绩与进度。若云端为空，则上传首次备份。"
            trailing={
              <PrismSwitch
                accessibilityLabel="启动时自动同步"
                disabled={busy}
                value={autoSyncOnLaunch}
                onValueChange={(next) => {
                  setAutoSyncOnLaunch(next);
                  setNotice({ tone: "neutral", text: next ? "已开启启动时自动同步（下次打开应用时生效）。" : "已关闭启动时自动同步。" });
                }}
              />
            }
          />
          {showSyncWarning ? (
            <Text style={[noteStyle, { color: colorScheme.warning, paddingHorizontal: 16, paddingBottom: 12 }]}>
              请填写服务器地址并保存应用密码后，启动自动同步才会执行。
            </Text>
          ) : null}
        </PrismCard>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <PrismButton label="测试连接" variant="tonal" size="bar" style={{ flex: 1 }}
            disabled={busy} onPress={handleTestConnection} />
          <PrismButton label="上传到云端" size="bar" style={{ flex: 1 }}
            disabled={busy} onPress={handlePushBackup} />
        </View>
        <PrismButton label="从云端拉取并预览" variant="tonal" size="bar" fullWidth
          disabled={busy} onPress={handlePullPreview} />

        {pulled ? (
          <PrismCard padding={12} contentStyle={{ gap: 8 }}>
            <Text style={[noteStyle, { color: colorScheme.onSurface, fontWeight: "600" }]}>
              云端备份校验通过 · {new Date(pulled.backup.createdAt).toLocaleString()}
            </Text>
            <Text style={noteStyle}>
              {pulled.summary.schedules} 份课表 · {pulled.summary.courses} 条课程 · {pulled.summary.grades} 条成绩 · {pulled.summary.messages} 条聊天
              {pulled.summary.farm ? ` · 含农场进度（${pulled.summary.coins} dark币）` : ""}
            </Text>
            <BackupRestoreOptions mode={restoreMode} onChange={setRestoreMode} disabled={busy} />

            <PrismButton
              label={restoreMode === "replace" ? "确认覆盖为云端数据" : "确认合并云端数据"}
              variant={restoreMode === "replace" ? "destructive" : "filled"}
              fullWidth disabled={busy} onPress={handleConfirmRestore}
            />
            <PrismButton label="取消恢复" variant="text" size="section" fullWidth
              disabled={busy} onPress={() => setPulled(null)} />
          </PrismCard>
        ) : null}

        {busy ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <ActivityIndicator color={colorScheme.primary} />
            <Text style={noteStyle}>正在{busyAction}…</Text>
          </View>
        ) : null}
        <Text style={noteStyle}>上次同步：{formatSyncTime(lastSyncAt)}</Text>
        {liveMessage ? (
          <Text accessibilityLiveRegion="polite" style={[noteStyle, { color: statusColor }]}>{liveMessage}</Text>
        ) : null}
      </View>
    </PrismListGroup>
  );
}
