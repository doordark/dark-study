import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";

import {
  prismAlert,
  PrismButton,
  PrismListGroup,
  PrismRow,
  PrismSheet,
  PrismSwitch,
  PrismTextField,
} from "@/components/prism";
import {
  AI_PROVIDER_PRESETS,
  getAiProviderPreset,
  normalizeBaseUrl,
  resolveAiRuntimeConfig,
  type AiProviderId,
} from "@/constants/aiProviders";
import { getAiCredentialSlot } from "@/services/aiCredentials";
import { testDeepSeekConnection } from "@/services/deepseek";
import { useSettings } from "@/store/useSettings";
import { useWhalePersona } from "@/store/useWhalePersona";
import { rgba } from "@/theme/hct";
import { beginOverlayRouteHandoff } from "@/theme/navigationMotion";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import { getWhaleAgentConfig } from "@/utils/whalePersona";

import { useCardEnter } from "./SettingsShared";

function IconBadge({ icon }: { icon: keyof typeof Ionicons.glyphMap }) {
  const { colorScheme, isDark } = usePrismTheme();
  return (
    <View
      style={[
        styles.iconBadge,
        { backgroundColor: rgba(colorScheme.primary, isDark ? 0.2 : 0.12) },
      ]}
    >
      <Ionicons name={icon} size={19} color={colorScheme.primary} />
    </View>
  );
}

export function AiPetSettings() {
  const enter0 = useCardEnter(0);
  const enter1 = useCardEnter(40);

  const { colorScheme } = usePrismTheme();
  const bodySize = useScaledFont(13);
  const hintSize = useScaledFont(12);

  const apiKey = useSettings((s) => s.apiKey);
  const setApiKey = useSettings((s) => s.setApiKey);
  const apiKeyHydrated = useSettings((s) => s.apiKeyHydrated);
  const legacyAiKeyAvailable = useSettings((s) => s.legacyAiKeyAvailable);
  const recoverLegacyAiApiKey = useSettings((s) => s.recoverLegacyAiApiKey);
  const aiProvider = useSettings((s) => s.aiProvider);
  const aiBaseUrl = useSettings((s) => s.aiBaseUrl);
  const aiTextModel = useSettings((s) => s.aiTextModel);
  const aiVisionModel = useSettings((s) => s.aiVisionModel);
  const setAiProvider = useSettings((s) => s.setAiProvider);
  const setAiBaseUrl = useSettings((s) => s.setAiBaseUrl);
  const setAiTextModel = useSettings((s) => s.setAiTextModel);
  const setAiVisionModel = useSettings((s) => s.setAiVisionModel);

  const persona = useWhalePersona((s) => s.persona);
  const updateAgent = useWhalePersona((s) => s.updateAgent);
  const agent = getWhaleAgentConfig(persona);

  const activePreset = getAiProviderPreset(aiProvider);
  const runtimeConfig = resolveAiRuntimeConfig({
    aiProvider,
    aiBaseUrl,
    aiTextModel,
    aiVisionModel,
  });

  const credentialSlot = getAiCredentialSlot({ aiProvider, aiBaseUrl });
  const [draft, setDraft] = useState<{ slot: string; value: string } | null>(null);
  const editing = draft?.slot === credentialSlot ? draft.value : apiKey;

  const [providerOpen, setProviderOpen] = useState(false);
  const [keyOpen, setKeyOpen] = useState(false);
  const [endpointOpen, setEndpointOpen] = useState(false);

  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const testAbortRef = useRef<AbortController | null>(null);
  const testGenRef = useRef(0);

  const [baseUrlDraft, setBaseUrlDraft] = useState<string | null>(null);
  const [textModelDraft, setTextModelDraft] = useState<string | null>(null);
  const [visionModelDraft, setVisionModelDraft] = useState<string | null>(null);
  const [endpointNotice, setEndpointNotice] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const currentBaseUrlInput = baseUrlDraft ?? aiBaseUrl;
  const currentTextModelInput = textModelDraft ?? aiTextModel;
  const currentVisionModelInput = visionModelDraft ?? aiVisionModel;

  const cancelTest = () => {
    testGenRef.current += 1;
    testAbortRef.current?.abort();
    testAbortRef.current = null;
    setTesting(false);
  };

  useEffect(
    () => () => {
      testAbortRef.current?.abort();
    },
    [],
  );

  const selectProvider = (nextId: AiProviderId) => {
    const willOpenEndpoint =
      nextId === "custom" && (nextId !== aiProvider || !aiBaseUrl.trim());
    if (willOpenEndpoint) beginOverlayRouteHandoff();
    setProviderOpen(false);
    if (nextId === aiProvider) {
      if (nextId === "custom" && !aiBaseUrl.trim()) {
        setEndpointNotice(null);
        setEndpointOpen(true);
      }
      return;
    }
    cancelTest();
    setTestResult(null);
    setEndpointNotice(null);
    setDraft(null);
    setSaveNotice(null);
    setAiProvider(nextId);
    setBaseUrlDraft(null);
    setTextModelDraft(null);
    setVisionModelDraft(null);
    if (nextId === "custom") {
      setEndpointOpen(true);
    }
  };

  const resetProviderDefaults = () => {
    cancelTest();
    setTestResult(null);
    setDraft(null);
    setSaveNotice(null);
    setAiBaseUrl("");
    setAiTextModel("");
    setAiVisionModel("");
    setBaseUrlDraft(null);
    setTextModelDraft(null);
    setVisionModelDraft(null);
    setEndpointNotice({
      ok: true,
      text: `已恢复「${activePreset.label}」默认配置`,
    });
  };

  const saveEndpointConfig = () => {
    const rawUrl = currentBaseUrlInput.trim();
    if (rawUrl && !normalizeBaseUrl(rawUrl)) {
      setEndpointNotice({
        ok: false,
        text: "请输入以 http:// 或 https:// 开头的完整地址",
      });
      return;
    }
    cancelTest();
    setTestResult(null);
    setDraft(null);
    setSaveNotice(null);
    setAiBaseUrl(rawUrl);
    setAiTextModel(currentTextModelInput);
    setAiVisionModel(currentVisionModelInput);
    setBaseUrlDraft(null);
    setTextModelDraft(null);
    setVisionModelDraft(null);
    setEndpointNotice({
      ok: true,
      text: "已保存接口与模型",
    });
  };

  const canTestConnection =
    apiKeyHydrated &&
    !testing &&
    Boolean(runtimeConfig.baseUrl) &&
    (!activePreset.requiresApiKey || Boolean(editing.trim()));

  const runTest = async () => {
    if (getAiCredentialSlot(useSettings.getState()) !== credentialSlot) return;
    cancelTest();
    const gen = testGenRef.current;
    const controller = new AbortController();
    testAbortRef.current = controller;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testDeepSeekConnection(editing, controller.signal, {
        aiProvider,
        aiBaseUrl,
        aiTextModel,
        aiVisionModel,
      });
      if (testGenRef.current !== gen) return;
      setTestResult({
        ok: true,
        text: `连接成功（${res.latencyMs}ms${res.modelCount ? ` · 可用模型 ${res.modelCount} 个` : ""}）`,
      });
    } catch (error) {
      if (testGenRef.current !== gen) return;
      setTestResult({
        ok: false,
        text: error instanceof Error ? error.message : "连接失败，请检查密钥与网络",
      });
    } finally {
      if (testGenRef.current === gen) {
        testAbortRef.current = null;
        setTesting(false);
      }
    }
  };

  const closeKeyModal = () => {
    cancelTest();
    setKeyOpen(false);
  };

  const saveKey = async () => {
    if (getAiCredentialSlot(useSettings.getState()) !== credentialSlot) return;
    cancelTest();
    const gen = testGenRef.current;
    const key = editing.trim();
    setSaveNotice("正在保存…");
    const saved = await setApiKey(key);
    if (testGenRef.current !== gen) return;
    if (saved) setDraft(null);
    setSaveNotice(
      saved
        ? key
          ? "已保存密钥"
          : "已清除密钥"
        : "写入安全存储失败，请重试",
    );
  };

  const confirmLegacyKey = () => {
    prismAlert(
      "使用旧版密钥",
      `旧版没有记录密钥所属的服务商。确认它属于「${activePreset.label}」当前接口后再迁移。\n${runtimeConfig.baseUrl}`,
      [
        { text: "取消", style: "cancel" },
        {
          text: "确认迁移",
          onPress: () => {
            const gen = testGenRef.current;
            void recoverLegacyAiApiKey(credentialSlot).then((restored) => {
              if (testGenRef.current !== gen) return;
              setSaveNotice(restored ? "旧版密钥已迁移到当前接口" : "迁移未完成，请重试");
            });
          },
        },
      ],
    );
  };

  const keyValueLabel = !apiKeyHydrated
    ? "读取中"
    : !activePreset.requiresApiKey
      ? apiKey
        ? "已配置"
        : "免密钥"
      : apiKey
        ? "已配置"
        : "未配置";

  return (
    <View style={styles.root}>
      <Animated.View entering={enter0}>
        <PrismListGroup header="AI 服务" atTop separatorInset={66}>
          <PrismRow
            leading={<IconBadge icon="sparkles-outline" />}
            title="服务商"
            value={activePreset.label}
            chevron
            onPress={() => setProviderOpen(true)}
          />
          <PrismRow
            leading={<IconBadge icon="key-outline" />}
            title="API 密钥"
            value={keyValueLabel}
            chevron
            onPress={() => {
              cancelTest();
              setDraft(null);
              setSaveNotice(null);
              setTestResult(null);
              setKeyOpen(true);
            }}
          />
        </PrismListGroup>
      </Animated.View>

      <Animated.View entering={enter1}>
        <PrismListGroup header="模型与能力" separatorInset={66}>
          <PrismRow
            leading={<IconBadge icon="options-outline" />}
            title="接口与模型"
            value={runtimeConfig.textModel || "未设置"}
            chevron
            onPress={() => {
              setEndpointNotice(null);
              setEndpointOpen(true);
            }}
          />
          <PrismRow
            leading={<IconBadge icon="globe-outline" />}
            title="联网搜索"
            trailing={
              <PrismSwitch
                accessibilityLabel="开启联网搜索"
                value={agent.webSearchEnabled}
                onValueChange={(webSearchEnabled) =>
                  updateAgent({ webSearchEnabled })
                }
              />
            }
          />
        </PrismListGroup>
      </Animated.View>

      {/* 服务商选择弹窗 */}
      <PrismSheet
        visible={providerOpen}
        onClose={() => setProviderOpen(false)}
        title="选择服务商"
      >
        <ScrollView contentContainerStyle={styles.sheetListScroll}>
          <PrismListGroup>
            {AI_PROVIDER_PRESETS.map((preset) => (
              <PrismRow
                key={preset.id}
                title={preset.label}
                value={!preset.requiresApiKey ? "免密钥" : undefined}
                selected={aiProvider === preset.id}
                accessibilityRole="radio"
                onPress={() => selectProvider(preset.id)}
              />
            ))}
          </PrismListGroup>
        </ScrollView>
      </PrismSheet>

      {/* API 密钥弹窗 */}
      <PrismSheet
        visible={keyOpen}
        onClose={closeKeyModal}
        title="API 密钥"
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.sheetScroll}
        >
          <View style={styles.fieldGroup}>
            <Text
              style={{
                fontSize: hintSize,
                fontWeight: "600",
                color: colorScheme.onSurfaceVariant,
              }}
            >
              {activePreset.label} API Key{activePreset.requiresApiKey ? "" : "（可选）"}
            </Text>
            <PrismTextField
              key={credentialSlot}
              editable={apiKeyHydrated}
              accessibilityLabel={`${activePreset.label} API Key`}
              value={editing}
              onChangeText={(v) => {
                cancelTest();
                setDraft({ slot: credentialSlot, value: v });
                setSaveNotice(null);
                setTestResult(null);
              }}
              placeholder={
                !activePreset.requiresApiKey
                  ? "本地服务可留空"
                  : activePreset.id === "gemini"
                    ? "输入 AIza…"
                    : activePreset.id === "openrouter"
                      ? "输入 sk-or-…"
                      : "输入 sk-…"
              }
              autoCapitalize="none"
              autoCorrect={false}
              passwordToggle
            />
          </View>

          {testResult ? (
            <View
              style={[
                styles.testBanner,
                {
                  backgroundColor: testResult.ok
                    ? colorScheme.successContainer
                    : colorScheme.errorContainer,
                },
              ]}
            >
              <Text
                accessibilityLiveRegion="polite"
                style={{
                  fontSize: bodySize,
                  fontWeight: "600",
                  color: testResult.ok
                    ? colorScheme.onSuccessContainer
                    : colorScheme.onErrorContainer,
                }}
              >
                {testResult.text}
              </Text>
            </View>
          ) : null}

          <View style={[styles.actionRow, { marginTop: 16 }]}>
            <View style={styles.flexItem}>
              <PrismButton
                label={testing ? "测试中…" : "测试连接"}
                variant="tonal"
                disabled={!canTestConnection}
                loading={testing}
                fullWidth
                onPress={() => void runTest()}
              />
            </View>
            <View style={styles.flexItem}>
              <PrismButton
                label="保存"
                fullWidth
                disabled={!apiKeyHydrated || !runtimeConfig.baseUrl}
                onPress={() => void saveKey()}
              />
            </View>
          </View>

          {saveNotice ? (
            <Text
              accessibilityLiveRegion="polite"
              style={{
                marginTop: 10,
                textAlign: "center",
                fontSize: hintSize,
                color: colorScheme.onSurfaceVariant,
              }}
            >
              {saveNotice}
            </Text>
          ) : null}

          {apiKeyHydrated && legacyAiKeyAvailable && !editing.trim() && runtimeConfig.baseUrl ? (
            <View style={{ marginTop: 10 }}>
              <PrismButton
                label="使用旧版密钥"
                variant="tonal"
                fullWidth
                onPress={confirmLegacyKey}
              />
            </View>
          ) : null}
        </ScrollView>
      </PrismSheet>

      {/* 接口与模型弹窗 */}
      <PrismSheet
        visible={endpointOpen}
        onClose={() => setEndpointOpen(false)}
        title="接口与模型"
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.sheetScroll}
        >
          <View style={styles.formStack}>
            <View style={styles.fieldGroup}>
              <Text
                style={{
                  fontSize: hintSize,
                  fontWeight: "600",
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                Base URL
              </Text>
              <PrismTextField
                accessibilityLabel="AI Base URL"
                value={currentBaseUrlInput}
                onChangeText={(v) => {
                  setBaseUrlDraft(v);
                  setEndpointNotice(null);
                }}
                placeholder={activePreset.baseUrl || "https://your-gateway.example.com/v1"}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text
                style={{
                  fontSize: hintSize,
                  fontWeight: "600",
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                文本模型
              </Text>
              <PrismTextField
                accessibilityLabel="文本模型"
                value={currentTextModelInput}
                onChangeText={(v) => {
                  setTextModelDraft(v);
                  setEndpointNotice(null);
                }}
                placeholder={activePreset.defaultTextModel || "输入文本模型 ID"}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text
                style={{
                  fontSize: hintSize,
                  fontWeight: "600",
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                视觉模型
              </Text>
              <PrismTextField
                accessibilityLabel="视觉模型"
                value={currentVisionModelInput}
                onChangeText={(v) => {
                  setVisionModelDraft(v);
                  setEndpointNotice(null);
                }}
                placeholder={activePreset.defaultVisionModel || "留空则复用文本模型"}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>

            <View style={styles.actionRow}>
              <View style={styles.flexItem}>
                <PrismButton
                  label="恢复默认"
                  variant="tonal"
                  size="section"
                  fullWidth
                  onPress={resetProviderDefaults}
                />
              </View>
              <View style={styles.flexItem}>
                <PrismButton
                  label="保存"
                  size="section"
                  fullWidth
                  onPress={saveEndpointConfig}
                />
              </View>
            </View>

            {endpointNotice ? (
              <Text
                style={{
                  fontSize: hintSize,
                  fontWeight: "600",
                  textAlign: "center",
                  color: endpointNotice.ok
                    ? colorScheme.success
                    : colorScheme.error,
                }}
              >
                {endpointNotice.text}
              </Text>
            ) : null}
          </View>
        </ScrollView>
      </PrismSheet>
    </View>
  );
}

export default AiPetSettings;

const styles = StyleSheet.create({
  root: {
    gap: 14,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  formStack: {
    gap: 12,
  },
  fieldGroup: {
    gap: 6,
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
  },
  flexItem: {
    flex: 1,
  },
  sheetListScroll: {
    paddingBottom: 24,
  },
  sheetScroll: {
    paddingBottom: 24,
    paddingTop: 4,
  },
  testBanner: {
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
  },
});
