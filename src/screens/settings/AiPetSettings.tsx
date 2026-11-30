import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated from "react-native-reanimated";

import {
  PrismButton,
  PrismCard,
  PrismListGroup,
  PrismRow,
  PrismSheet,
} from "@/components/prism";
import {
  AI_PROVIDER_PRESETS,
  getAiProviderPreset,
  normalizeBaseUrl,
  resolveAiRuntimeConfig,
  type AiProviderId,
} from "@/constants/aiProviders";
import { testDeepSeekConnection } from "@/services/deepseek";
import { useSettings } from "@/store/useSettings";
import { useWhaleMemory } from "@/store/useWhaleMemory";
import { useWhalePersona } from "@/store/useWhalePersona";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";

import { useCardEnter } from "./SettingsShared";

export function AiPetSettings() {
  const enter0 = useCardEnter(0);
  const enter1 = useCardEnter(60);
  const enter2 = useCardEnter(110);

  const { colorScheme } = usePrismTheme();
  const blockBg = resolveSurfaceColor(colorScheme, "block");
  const titleSize = useScaledFont(15);
  const bodySize = useScaledFont(13);
  const hintSize = useScaledFont(12);
  const inputSize = useScaledFont(14);
  const sheetTitleSize = useScaledFont(22);

  const personaName = useWhalePersona((s) => s.persona.name);
  const whaleActive = useWhaleMemory((s) => s.active);
  const apiKey = useSettings((s) => s.apiKey);
  const setApiKey = useSettings((s) => s.setApiKey);
  const aiProvider = useSettings((s) => s.aiProvider);
  const aiBaseUrl = useSettings((s) => s.aiBaseUrl);
  const aiTextModel = useSettings((s) => s.aiTextModel);
  const aiVisionModel = useSettings((s) => s.aiVisionModel);
  const setAiProvider = useSettings((s) => s.setAiProvider);
  const setAiBaseUrl = useSettings((s) => s.setAiBaseUrl);
  const setAiTextModel = useSettings((s) => s.setAiTextModel);
  const setAiVisionModel = useSettings((s) => s.setAiVisionModel);
  const whalePhrase = useSettings((s) => s.whalePhrase);
  const setWhalePhrase = useSettings((s) => s.setWhalePhrase);

  const activePreset = getAiProviderPreset(aiProvider);
  const runtimeConfig = resolveAiRuntimeConfig({
    aiProvider,
    aiBaseUrl,
    aiTextModel,
    aiVisionModel,
  });

  const [draft, setDraft] = useState<string | null>(null);
  const editing = draft ?? apiKey;
  const [keyOpen, setKeyOpen] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const testAbortRef = useRef<AbortController | null>(null);
  const testGenRef = useRef(0);
  const [phraseDraft, setPhraseDraft] = useState<string | null>(null);
  const [phraseSaved, setPhraseSaved] = useState(false);

  const [advancedOpen, setAdvancedOpen] = useState(
    () =>
      aiProvider === "custom" ||
      Boolean(aiBaseUrl || aiTextModel || aiVisionModel),
  );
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
  const hasCustomOverrides = Boolean(
    currentBaseUrlInput.trim() ||
      currentTextModelInput.trim() ||
      currentVisionModelInput.trim(),
  );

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
    if (nextId === aiProvider) {
      if (nextId === "custom") setAdvancedOpen(true);
      return;
    }
    cancelTest();
    setTestResult(null);
    setEndpointNotice(null);
    setAiProvider(nextId);
    setAiBaseUrl("");
    setAiTextModel("");
    setAiVisionModel("");
    setBaseUrlDraft(null);
    setTextModelDraft(null);
    setVisionModelDraft(null);
    if (nextId === "custom") setAdvancedOpen(true);
  };

  const resetProviderDefaults = () => {
    cancelTest();
    setTestResult(null);
    setAiBaseUrl("");
    setAiTextModel("");
    setAiVisionModel("");
    setBaseUrlDraft(null);
    setTextModelDraft(null);
    setVisionModelDraft(null);
    setEndpointNotice({
      ok: true,
      text: `已恢复「${activePreset.label}」默认接口与模型`,
    });
  };

  const saveEndpointConfig = () => {
    const rawUrl = currentBaseUrlInput.trim();
    if (rawUrl && !normalizeBaseUrl(rawUrl)) {
      setEndpointNotice({
        ok: false,
        text: "接口地址无效，请输入以 http:// 或 https:// 开头的完整地址",
      });
      return;
    }
    setAiBaseUrl(rawUrl);
    setAiTextModel(currentTextModelInput);
    setAiVisionModel(currentVisionModelInput);
    setBaseUrlDraft(null);
    setTextModelDraft(null);
    setVisionModelDraft(null);
    setEndpointNotice({
      ok: true,
      text: "已保存接口与模型配置",
    });
  };

  const canTestConnection =
    !testing &&
    Boolean(runtimeConfig.baseUrl) &&
    (!activePreset.requiresApiKey || Boolean(editing.trim()));

  const runTest = async () => {
    cancelTest();
    const gen = testGenRef.current;
    const controller = new AbortController();
    testAbortRef.current = controller;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testDeepSeekConnection(editing, controller.signal);
      if (testGenRef.current !== gen) return;
      setTestResult({
        ok: true,
        text: `连接成功（${res.latencyMs}ms${res.modelCount ? ` · 可用模型 ${res.modelCount} 个` : ""}）`,
      });
    } catch (error) {
      if (testGenRef.current !== gen) return;
      setTestResult({
        ok: false,
        text:
          error instanceof Error ? error.message : "连接失败，请检查密钥与网络",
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

  const currentPhraseInput = phraseDraft ?? whalePhrase;
  const keyStatusSummary = !activePreset.requiresApiKey
    ? apiKey
      ? "免密钥直连 · 已填可选密钥"
      : "免密钥本地直连（可测试连通性）"
    : apiKey
      ? "已配置密钥（可测试连通性）"
      : "点击配置 API Key";

  const inputThemeStyle = {
    backgroundColor: blockBg,
    color: colorScheme.onSurface,
    fontSize: inputSize,
  };

  return (
    <View style={styles.root}>
      <Animated.View entering={enter0}>
        <PrismListGroup header="AI 服务与连接" atTop separatorInset={66}>
          <PrismRow
            title="AI 连接"
            subtitle={`${activePreset.label} · ${keyStatusSummary}`}
            chevron
            leading={
              <View
                style={[
                  styles.iconBadge,
                  { backgroundColor: rgba(colorScheme.primary, 0.14) },
                ]}
              >
                <Ionicons
                  name="key-outline"
                  size={20}
                  color={colorScheme.primary}
                />
              </View>
            }
            onPress={() => {
              cancelTest();
              setDraft(apiKey);
              setSaved(false);
              setReveal(false);
              setTestResult(null);
              setKeyOpen(true);
            }}
          />

          <View style={styles.groupBlock}>
            <Text
              style={{
                marginBottom: 8,
                fontSize: hintSize,
                fontWeight: "600",
                color: colorScheme.onSurfaceVariant,
              }}
            >
              服务商预设
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.presetScroll}
            >
              {AI_PROVIDER_PRESETS.map((preset) => {
                const selected = aiProvider === preset.id;
                return (
                  <PrismCard
                    key={preset.id}
                    radius={AppCorner.sm}
                    padding={8}
                    isSelected={selected}
                    fillsSelection
                    fill={selected ? undefined : blockBg}
                    haptic
                    onPress={() => selectProvider(preset.id)}
                    contentStyle={{ paddingHorizontal: 6 }}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                  >
                    <Text
                      style={{
                        fontSize: hintSize,
                        fontWeight: "600",
                        color: selected
                          ? colorScheme.onPrimary
                          : colorScheme.onSurface,
                      }}
                    >
                      {preset.label}
                    </Text>
                  </PrismCard>
                );
              })}
            </ScrollView>

            <Text
              style={{
                marginTop: 8,
                fontSize: hintSize,
                lineHeight: Math.round(hintSize * 1.45),
                color: colorScheme.onSurfaceVariant,
              }}
            >
              {activePreset.hint}
              {!activePreset.supportsDeepSeekServerTools
                ? " · 联网搜索自动走通用通道"
                : ""}
            </Text>

            <View style={styles.advancedHeader}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setAdvancedOpen((v) => !v)}
                style={styles.advancedToggle}
              >
                <Text
                  style={{
                    fontSize: bodySize,
                    fontWeight: "600",
                    color: colorScheme.onSurface,
                  }}
                >
                  接口与模型配置
                </Text>
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: hintSize,
                    color: colorScheme.onSurfaceVariant,
                    flexShrink: 1,
                  }}
                >
                  {runtimeConfig.textModel || "待填写"}
                </Text>
                <Ionicons
                  name={advancedOpen ? "chevron-up" : "chevron-down"}
                  size={15}
                  color={colorScheme.onSurfaceVariant}
                />
              </Pressable>

              {hasCustomOverrides ? (
                <PrismButton
                  label="恢复默认"
                  variant="text"
                  size="compact"
                  onPress={resetProviderDefaults}
                />
              ) : null}
            </View>

            {advancedOpen ? (
              <View style={styles.advancedForm}>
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
                  <TextInput
                    accessibilityLabel="AI Base URL"
                    value={currentBaseUrlInput}
                    onChangeText={(v) => {
                      setBaseUrlDraft(v);
                      setEndpointNotice(null);
                    }}
                    placeholder={
                      activePreset.baseUrl ||
                      "https://your-gateway.example.com/v1"
                    }
                    placeholderTextColor={colorScheme.onSurfaceVariant}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={[styles.inputBox, inputThemeStyle]}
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
                    文本模型（Text Model）
                  </Text>
                  <TextInput
                    accessibilityLabel="文本模型"
                    value={currentTextModelInput}
                    onChangeText={(v) => {
                      setTextModelDraft(v);
                      setEndpointNotice(null);
                    }}
                    placeholder={
                      activePreset.defaultTextModel ||
                      "如 deepseek-flash / gemini-3.8-flash / qwen3.8-flash"
                    }
                    placeholderTextColor={colorScheme.onSurfaceVariant}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={[styles.inputBox, inputThemeStyle]}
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
                    视觉模型（Vision Model）
                  </Text>
                  <TextInput
                    accessibilityLabel="视觉模型"
                    value={currentVisionModelInput}
                    onChangeText={(v) => {
                      setVisionModelDraft(v);
                      setEndpointNotice(null);
                    }}
                    placeholder={
                      activePreset.defaultVisionModel || "留空则复用文本模型"
                    }
                    placeholderTextColor={colorScheme.onSurfaceVariant}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={[styles.inputBox, inputThemeStyle]}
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
                      label="保存接口与模型"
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
                      color: endpointNotice.ok
                        ? colorScheme.success
                        : colorScheme.error,
                    }}
                  >
                    {endpointNotice.text}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>
        </PrismListGroup>
      </Animated.View>

      <PrismSheet
        visible={keyOpen}
        onClose={closeKeyModal}
        title="连接你的 AI"
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.sheetScroll}
        >
          <View
            style={[
              styles.sheetHeroIcon,
              { backgroundColor: rgba(colorScheme.primary, 0.14) },
            ]}
          >
            <Ionicons
              name="sparkles-outline"
              size={24}
              color={colorScheme.primary}
            />
          </View>
          <Text
            style={{
              marginTop: 12,
              fontSize: sheetTitleSize,
              fontWeight: "700",
              color: colorScheme.onSurface,
            }}
          >
            {activePreset.label}
          </Text>
          <Text
            style={{
              marginTop: 4,
              fontSize: bodySize,
              lineHeight: Math.round(bodySize * 1.45),
              color: colorScheme.onSurfaceVariant,
            }}
          >
            当前接口：{runtimeConfig.baseUrl || "未设置接口地址"}
          </Text>

          <Text
            style={{
              marginTop: 18,
              marginBottom: 8,
              fontSize: hintSize,
              fontWeight: "600",
              color: colorScheme.onSurfaceVariant,
            }}
          >
            {activePreset.label} API Key
            {activePreset.requiresApiKey ? "" : "（可选）"}
          </Text>
          <View
            style={[
              styles.keyInputWrap,
              { backgroundColor: resolveSurfaceColor(colorScheme, "block") },
            ]}
          >
            <TextInput
              accessibilityLabel={`${activePreset.label} API Key`}
              value={editing}
              onChangeText={(v) => {
                cancelTest();
                setDraft(v);
                setSaved(false);
                setTestResult(null);
              }}
              placeholder={
                !activePreset.requiresApiKey
                  ? "本地服务可留空"
                  : activePreset.id === "gemini"
                    ? "输入或粘贴 AIza…（Google AI Studio Key）"
                    : activePreset.id === "openrouter"
                      ? "输入或粘贴 sk-or-…"
                      : "输入或粘贴 sk-…"
              }
              placeholderTextColor={colorScheme.onSurfaceVariant}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry={!reveal}
              style={[
                styles.keyInput,
                { color: colorScheme.onSurface, fontSize: inputSize },
              ]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={reveal ? "隐藏密钥" : "显示密钥"}
              onPress={() => setReveal(!reveal)}
              style={styles.eyeBtn}
            >
              <Ionicons
                name={reveal ? "eye-off-outline" : "eye-outline"}
                size={20}
                color={colorScheme.onSurfaceVariant}
              />
            </Pressable>
          </View>

          <Text
            style={{
              marginTop: 10,
              fontSize: hintSize,
              lineHeight: Math.round(hintSize * 1.45),
              color: colorScheme.onSurfaceVariant,
            }}
          >
            密钥仅保存在本机系统安全存储中，调用时发送至所选服务商。可点击下方「测试连接」零消耗验证连通性。
          </Text>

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

          <View style={[styles.actionRow, { marginTop: 18 }]}>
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
                label="保存配置"
                fullWidth
                onPress={() => {
                  setApiKey(editing);
                  setDraft(editing.trim());
                  setSaved(true);
                  setReveal(false);
                }}
              />
            </View>
          </View>

          <Text
            accessibilityLiveRegion="polite"
            style={{
              marginTop: 12,
              textAlign: "center",
              fontSize: hintSize,
              color: colorScheme.onSurfaceVariant,
            }}
          >
            {saved
              ? editing.trim()
                ? "已保存，下次请求使用新密钥"
                : "已清除密钥"
              : "关闭窗口会放弃未保存的修改"}
          </Text>
        </ScrollView>
      </PrismSheet>

      <Animated.View entering={enter1}>
        <PrismListGroup header="Agent 与记忆" separatorInset={66}>
          <PrismRow
            title={`${personaName} · Agent 人设与记忆`}
            subtitle="配置社区大肥鱼提示词、DeepSeek 官方联网搜索、思考深度、成绩感知、临时指令与记忆"
            chevron
            leading={
              <View
                style={[
                  styles.iconBadge,
                  { backgroundColor: rgba(colorScheme.primary, 0.14) },
                ]}
              >
                <Ionicons
                  name="options"
                  size={20}
                  color={colorScheme.primary}
                />
              </View>
            }
            onPress={() => router.push("/whale-settings")}
          />
        </PrismListGroup>
      </Animated.View>

      {whaleActive ? (
        <Animated.View entering={enter2}>
          <PrismListGroup header="召唤口令">
            <View style={styles.groupBlock}>
              <Text
                style={{
                  fontSize: titleSize,
                  fontWeight: "600",
                  color: colorScheme.onSurface,
                }}
              >
                快捷召唤词
              </Text>
              <Text
                style={{
                  marginTop: 4,
                  fontSize: hintSize,
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                在助手对话中发送该口令可快速唤出 {personaName}（2～12 个字）
              </Text>
              <View style={styles.phraseRow}>
                <TextInput
                  accessibilityLabel="召唤口令"
                  value={currentPhraseInput}
                  onChangeText={(v) => {
                    setPhraseDraft(v);
                    setPhraseSaved(false);
                  }}
                  maxLength={12}
                  placeholder="2～12 个字"
                  placeholderTextColor={colorScheme.onSurfaceVariant}
                  style={[
                    styles.inputBox,
                    styles.flexItem,
                    inputThemeStyle,
                  ]}
                />
                <PrismButton
                  label="保存"
                  size="section"
                  onPress={() => {
                    const cleaned = currentPhraseInput
                      .replace(/[\s「」"“”'']/g, "")
                      .slice(0, 12);
                    if (cleaned.length < 2) {
                      Alert.alert("口令太短", "请至少输入 2 个有效字符。");
                      return;
                    }
                    setWhalePhrase(cleaned);
                    setPhraseDraft(null);
                    setPhraseSaved(true);
                  }}
                />
              </View>
              {phraseSaved ? (
                <Text
                  style={{
                    marginTop: 8,
                    fontSize: hintSize,
                    fontWeight: "600",
                    color: colorScheme.success,
                  }}
                >
                  已更新召唤口令为「{whalePhrase}」
                </Text>
              ) : null}
            </View>
          </PrismListGroup>
        </Animated.View>
      ) : null}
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
  groupBlock: {
    padding: 16,
  },
  presetScroll: {
    gap: 8,
  },
  advancedHeader: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  advancedToggle: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 4,
  },
  advancedForm: {
    marginTop: 10,
    gap: 10,
  },
  fieldGroup: {
    gap: 5,
  },
  inputBox: {
    minHeight: 42,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
  },
  flexItem: {
    flex: 1,
  },
  sheetScroll: {
    paddingHorizontal: 20,
    paddingBottom: 24,
    paddingTop: 6,
  },
  sheetHeroIcon: {
    width: 48,
    height: 48,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  keyInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
  },
  keyInput: {
    flex: 1,
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  eyeBtn: {
    width: 46,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
  },
  testBanner: {
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
  },
  phraseRow: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
});
