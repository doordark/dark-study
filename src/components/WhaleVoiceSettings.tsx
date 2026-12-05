import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import {
  PrismButton,
  PrismChip,
  PrismListGroup,
  PrismRow,
  PrismSheet,
  PrismSwitch,
  PrismTextField,
} from "@/components/prism";
import { playSfx, type SfxId } from "@/services/soundEffects";
import {
  EDGE_CUTE_VOICES,
  listBreezeBlueVoices,
  SILICON_PRESET_VOICES,
  type BreezeVoiceItem,
} from "@/services/whaleTtsProviders";
import { previewWhaleVoice, stopWhaleVoice, type VoiceEngineResult } from "@/services/whaleVoice";
import { clearVoiceCache, getVoiceCacheSize } from "@/services/whaleVoiceCache";
import {
  deleteTtsApiKey,
  getTtsApiKey,
  setTtsApiKey,
  type TtsCredentialProvider,
} from "@/services/whaleVoiceCredentials";
import { useWhaleVoice, type WhaleVoiceEngine } from "@/store/useWhaleVoice";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";

type ConfigSheetProvider = "breezeblue" | "siliconflow" | "edge";

const ENGINE_OPTIONS: readonly {
  key: WhaleVoiceEngine;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  configurable?: boolean;
}[] = [
  { key: "auto", title: "智能混合（推荐）", icon: "sparkles-outline" },
  { key: "breezeblue", title: "BreezeBlue「大肥鱼」", icon: "cloud-outline", configurable: true },
  { key: "siliconflow", title: "硅基流动 CosyVoice2", icon: "radio-outline", configurable: true },
  { key: "edge", title: "免 Key Edge 少女音", icon: "mic-outline", configurable: true },
  { key: "cute_sfx", title: "纯离线软萌拟声", icon: "musical-notes-outline" },
  { key: "system", title: "系统自带朗读", icon: "phone-portrait-outline" },
];

const ENGINE_LABELS: Record<VoiceEngineResult, string> = {
  breezeblue: "BreezeBlue 大肥鱼云端音色",
  siliconflow: "硅基流动 CosyVoice2",
  edge: "免 Key Edge 少女音",
  cute_sfx: "内置软萌鲸鱼拟声",
  system: "系统自带朗读",
  silent: "静音",
  cancelled: "已停止",
};

const SHEET_TITLES: Record<ConfigSheetProvider, string> = {
  breezeblue: "BreezeBlue「大肥鱼」",
  siliconflow: "硅基流动 CosyVoice2",
  edge: "免 Key Edge 少女音",
};

const CUTE_SAMPLES: readonly { id: SfxId; label: string }[] = [
  { id: "whale_cute_happy", label: "开心" },
  { id: "whale_cute_tsun", label: "傲娇奶凶" },
  { id: "whale_cute_excited", label: "元气转圈" },
  { id: "whale_cute_sleepy", label: "困倦呼呼" },
  { id: "whale_cute_comfort", label: "温柔贴贴" },
];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function IconBadge({
  icon,
  active = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  active?: boolean;
}) {
  const { colorScheme, isDark } = usePrismTheme();
  return (
    <View
      style={[
        styles.iconBadge,
        {
          backgroundColor: active
            ? colorScheme.primary
            : rgba(colorScheme.primary, isDark ? 0.2 : 0.12),
        },
      ]}
    >
      <Ionicons
        name={icon}
        size={18}
        color={active ? colorScheme.onPrimary : colorScheme.primary}
      />
    </View>
  );
}

function SectionGroup({
  header,
  atTop = false,
  separatorInset = 66,
  children,
}: {
  header: string;
  atTop?: boolean;
  separatorInset?: number;
  children: ReactNode;
}) {
  return (
    <View style={styles.groupWrap}>
      <PrismListGroup header={header} atTop={atTop} separatorInset={separatorInset}>
        {children}
      </PrismListGroup>
    </View>
  );
}

function ApiKeyEditor({
  provider,
  label,
  placeholder,
  saved,
  onSavedChange,
}: {
  provider: TtsCredentialProvider;
  label: string;
  placeholder: string;
  saved: boolean;
  onSavedChange: (hasKey: boolean) => void;
}) {
  const { colorScheme } = usePrismTheme();
  const labelSize = useScaledFont(12.5);
  const hintSize = useScaledFont(11.5);
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSave = async () => {
    if (!draft.trim() || busy) return;
    setBusy(true);
    setNotice("");
    try {
      await setTtsApiKey(provider, draft);
      setDraft("");
      onSavedChange(true);
      setNotice("已加密保存在本机");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "保存失败");
    } finally {
      setBusy(false);
    }
  };

  const handleClear = async () => {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      await deleteTtsApiKey(provider);
      onSavedChange(false);
      setNotice("已清除密钥");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.fieldBlock}>
      <View style={styles.fieldLabelRow}>
        <Text style={[styles.fieldLabel, { fontSize: labelSize, color: colorScheme.onSurface }]}>
          {label}
        </Text>
        <Text
          style={[
            styles.fieldStatus,
            {
              fontSize: hintSize,
              color: saved ? colorScheme.success : colorScheme.onSurfaceVariant,
            },
          ]}
        >
          {saved ? "已配置" : "未配置"}
        </Text>
      </View>
      <PrismTextField
        accessibilityLabel={label}
        value={draft}
        onChangeText={setDraft}
        placeholder={saved ? "已加密保存，如需更换请粘贴新 Key" : placeholder}
        passwordToggle
        autoCapitalize="none"
        autoCorrect={false}
      />
      <View style={styles.actionRow}>
        <PrismButton
          label="保存密钥"
          size="section"
          variant="filled"
          disabled={!draft.trim() || busy}
          style={styles.flexOne}
          onPress={() => void handleSave()}
        />
        {saved ? (
          <PrismButton
            label="清除"
            size="section"
            variant="destructive"
            disabled={busy}
            onPress={() => void handleClear()}
          />
        ) : null}
      </View>
      {notice ? (
        <Text style={{ marginTop: 6, fontSize: hintSize, color: colorScheme.onSurfaceVariant }}>
          {notice}
        </Text>
      ) : null}
    </View>
  );
}

export function WhaleVoiceSettings() {
  const { colorScheme } = usePrismTheme();
  const labelSize = useScaledFont(12.5);
  const hintSize = useScaledFont(11.5);

  const voiceOn = useWhaleVoice((s) => s.on);
  const toggleVoice = useWhaleVoice((s) => s.toggle);
  const config = useWhaleVoice((s) => s.config);
  const setConfig = useWhaleVoice((s) => s.setConfig);

  const [configSheet, setConfigSheet] = useState<ConfigSheetProvider | null>(null);
  const [retainedSheet, setRetainedSheet] = useState<ConfigSheetProvider | null>(null);
  if (configSheet !== null && configSheet !== retainedSheet) setRetainedSheet(configSheet);
  const activeConfigSheet = configSheet ?? retainedSheet;
  const [hasBreezeKey, setHasBreezeKey] = useState(false);
  const [hasSiliconKey, setHasSiliconKey] = useState(false);
  const [breezeVoices, setBreezeVoices] = useState<BreezeVoiceItem[]>([]);
  const [loadingVoices, setLoadingVoices] = useState(false);
  const [voicesHint, setVoicesHint] = useState("");
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewStatus, setPreviewStatus] = useState("");
  const [cacheBytes, setCacheBytes] = useState(0);

  const refreshCache = async () => {
    try {
      setCacheBytes(await getVoiceCacheSize());
    } catch {
      setCacheBytes(0);
    }
  };

  useEffect(() => {
    let alive = true;
    void useWhaleVoice.getState().hydrate();
    void Promise.all([
      getTtsApiKey("breezeblue"),
      getTtsApiKey("siliconflow"),
      getVoiceCacheSize().catch(() => 0),
    ]).then(([b, s, size]) => {
      if (!alive) return;
      setHasBreezeKey(Boolean(b));
      setHasSiliconKey(Boolean(s));
      setCacheBytes(size);
    });
    return () => {
      alive = false;
    };
  }, []);

  const handleFetchBreezeVoices = async () => {
    if (loadingVoices) return;
    setLoadingVoices(true);
    setVoicesHint("");
    try {
      const key = await getTtsApiKey("breezeblue");
      if (!key) {
        setVoicesHint("请先保存 BreezeBlue API Key");
        return;
      }
      const list = await listBreezeBlueVoices(key, "大肥鱼");
      setBreezeVoices(list);
      setVoicesHint(
        list.length
          ? `已获取 ${list.length} 个候选音色`
          : "未检索到音色，可直接粘贴 Voice ID",
      );
    } catch (err) {
      setVoicesHint(err instanceof Error ? err.message : "拉取音色失败");
    } finally {
      setLoadingVoices(false);
    }
  };

  const handlePreview = async () => {
    if (previewBusy) return;
    setPreviewBusy(true);
    setPreviewStatus("正在试听…");
    try {
      const res = await previewWhaleVoice();
      const label = ENGINE_LABELS[res.engine];
      const cacheTag = res.cached ? "（本地缓存）" : "";
      const errNote = res.error ? ` · ${res.error}` : "";
      setPreviewStatus(`${label}${cacheTag}${errNote}`);
      await refreshCache();
    } finally {
      setPreviewBusy(false);
    }
  };

  const handleClearCache = async () => {
    await clearVoiceCache();
    await refreshCache();
    setPreviewStatus("已清空本地缓存");
  };

  const currentEdgeShortLabel =
    EDGE_CUTE_VOICES.find((v) => v.id === config.edgeVoice)?.label.split("·")[0]?.trim() ?? "晓伊";

  const getOptionStatus = (key: WhaleVoiceEngine): string | undefined => {
    if (key === "breezeblue") {
      return hasBreezeKey ? (config.breezeVoiceName || "已配置") : "未配置";
    }
    if (key === "siliconflow") {
      return hasSiliconKey ? "已配置" : "未配置";
    }
    if (key === "edge") {
      return currentEdgeShortLabel;
    }
    return undefined;
  };

  return (
    <>
      <SectionGroup header="语音开关" atTop>
        <PrismRow
          leading={<IconBadge icon="volume-high-outline" />}
          title="大肥鱼鱼语"
          trailing={
            <PrismSwitch
              accessibilityLabel="大肥鱼鱼语开关"
              value={voiceOn}
              onValueChange={toggleVoice}
            />
          }
        />
      </SectionGroup>

      <SectionGroup header="声线方案">
        {ENGINE_OPTIONS.map((opt) => {
          const active = config.engine === opt.key;
          return (
            <PrismRow
              key={opt.key}
              leading={<IconBadge icon={opt.icon} active={active} />}
              title={opt.title}
              value={getOptionStatus(opt.key)}
              selected={active}
              selectionVariant="highlight"
              chevron={Boolean(opt.configurable)}
              accessibilityRole="radio"
              onPress={() => {
                setConfig({ engine: opt.key });
                if (opt.configurable) {
                  setConfigSheet(opt.key as ConfigSheetProvider);
                }
              }}
            />
          );
        })}
      </SectionGroup>

      <SectionGroup header="试听与缓存">
        <View style={styles.previewBlock}>
          <View style={styles.previewActions}>
            <PrismButton
              label="试听声线"
              icon="volume-high"
              size="section"
              style={styles.flexOne}
              loading={previewBusy}
              onPress={() => void handlePreview()}
            />
            <PrismButton
              label="停止"
              size="section"
              variant="tonal"
              onPress={() => {
                stopWhaleVoice();
                setPreviewBusy(false);
                setPreviewStatus("已停止播放");
              }}
            />
          </View>
          {previewStatus ? (
            <Text
              accessibilityLiveRegion="polite"
              style={{ marginTop: 8, fontSize: hintSize, color: colorScheme.primary }}
            >
              {previewStatus}
            </Text>
          ) : null}

          <Text
            style={{
              marginTop: 14,
              marginBottom: 8,
              fontSize: labelSize,
              fontWeight: "600",
              color: colorScheme.onSurfaceVariant,
            }}
          >
            软萌拟声
          </Text>
          <View style={styles.chipsWrap}>
            {CUTE_SAMPLES.map((item) => (
              <PrismButton
                key={item.id}
                label={`♪ ${item.label}`}
                size="compact"
                variant="tonal"
                onPress={() => playSfx(item.id, { ignoreCooldown: true, bypassToggle: true, volume: 0.8 })}
              />
            ))}
          </View>
        </View>

        <PrismRow
          leading={<IconBadge icon="swap-horizontal-outline" />}
          title="云端不可用时回退系统朗读"
          trailing={
            <PrismSwitch
              accessibilityLabel="云端不可用时回退系统朗读"
              value={config.fallbackToSystem}
              onValueChange={(v) => setConfig({ fallbackToSystem: v })}
            />
          }
        />

        <PrismRow
          leading={<IconBadge icon="trash-outline" />}
          title="本地语音缓存"
          value={formatBytes(cacheBytes)}
          trailing={
            <PrismButton
              label="清空"
              size="compact"
              variant="destructive"
              onPress={() => void handleClearCache()}
            />
          }
        />
      </SectionGroup>

      <PrismSheet
        visible={configSheet !== null}
        onClose={() => setConfigSheet(null)}
        onExited={() => setRetainedSheet(null)}
        title={activeConfigSheet ? SHEET_TITLES[activeConfigSheet] : undefined}
      >
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetScroll}>
          {activeConfigSheet === "breezeblue" ? (
            <>
              <ApiKeyEditor
                provider="breezeblue"
                label="API Key (xi-api-key)"
                placeholder="brz_xxxxxxxx"
                saved={hasBreezeKey}
                onSavedChange={setHasBreezeKey}
              />

              <View style={styles.fieldBlock}>
                <View style={styles.fieldLabelRow}>
                  <Text style={[styles.fieldLabel, { fontSize: labelSize, color: colorScheme.onSurface }]}>
                    音色 ID{config.breezeVoiceName ? ` · ${config.breezeVoiceName}` : ""}
                  </Text>
                  <PrismButton
                    label="搜大肥鱼音色"
                    size="compact"
                    variant="tonal"
                    loading={loadingVoices}
                    onPress={() => void handleFetchBreezeVoices()}
                  />
                </View>
                <PrismTextField
                  accessibilityLabel="BreezeBlue Voice ID"
                  value={config.breezeVoiceId}
                  onChangeText={(v) => setConfig({ breezeVoiceId: v, breezeVoiceName: "" })}
                  placeholder="粘贴 Voice ID 或点击右上角检索"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                {voicesHint ? (
                  <Text style={{ marginTop: 6, fontSize: hintSize, color: colorScheme.onSurfaceVariant }}>
                    {voicesHint}
                  </Text>
                ) : null}
                {breezeVoices.length > 0 ? (
                  <View style={styles.listSheetGroup}>
                    <PrismListGroup>
                      {breezeVoices.slice(0, 6).map((item) => (
                        <PrismRow
                          key={item.voiceId}
                          title={item.name}
                          selected={config.breezeVoiceId === item.voiceId}
                          accessibilityRole="radio"
                          onPress={() => setConfig({ breezeVoiceId: item.voiceId, breezeVoiceName: item.name })}
                        />
                      ))}
                    </PrismListGroup>
                  </View>
                ) : null}
              </View>
            </>
          ) : null}

          {activeConfigSheet === "siliconflow" ? (
            <>
              <ApiKeyEditor
                provider="siliconflow"
                label="硅基流动 API Key"
                placeholder="sk-xxxxxxxx"
                saved={hasSiliconKey}
                onSavedChange={setHasSiliconKey}
              />

              <View style={styles.fieldBlock}>
                <Text style={[styles.fieldLabel, { fontSize: labelSize, color: colorScheme.onSurface }]}>
                  音色选择
                </Text>
                <View style={[styles.chipsWrap, { marginTop: 8, marginBottom: 8 }]}>
                  {SILICON_PRESET_VOICES.map((v) => (
                    <PrismChip
                      key={v.id}
                      label={v.label}
                      size="sm"
                      selected={config.siliconVoice === v.id}
                      accessibilityRole="radio"
                      onPress={() => setConfig({ siliconVoice: v.id })}
                    />
                  ))}
                </View>
                <PrismTextField
                  accessibilityLabel="硅基流动音色名称或自定义 URI"
                  value={config.siliconVoice}
                  onChangeText={(v) => setConfig({ siliconVoice: v })}
                  placeholder="FunAudioLLM/CosyVoice2-0.5B:diana 或 speech:..."
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
            </>
          ) : null}

          {activeConfigSheet === "edge" ? (
            <PrismListGroup>
              {EDGE_CUTE_VOICES.map((item) => (
                <PrismRow
                  key={item.id}
                  title={item.label}
                  selected={config.edgeVoice === item.id}
                  accessibilityRole="radio"
                  onPress={() => {
                    setConfig({ edgeVoice: item.id });
                    setConfigSheet(null);
                  }}
                />
              ))}
            </PrismListGroup>
          ) : null}
        </ScrollView>
      </PrismSheet>
    </>
  );
}

const styles = StyleSheet.create({
  groupWrap: {
    marginBottom: 16,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  previewBlock: {
    padding: 16,
  },
  previewActions: {
    flexDirection: "row",
    gap: 8,
  },
  chipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  flexOne: {
    flex: 1,
  },
  sheetScroll: {
    paddingBottom: 20,
    gap: 14,
  },
  fieldBlock: {
    gap: 6,
  },
  fieldLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  fieldLabel: {
    fontWeight: "600",
  },
  fieldStatus: {
    fontWeight: "600",
  },
  actionRow: {
    marginTop: 4,
    flexDirection: "row",
    gap: 8,
  },
  listSheetGroup: {
    marginTop: 8,
  },
});
