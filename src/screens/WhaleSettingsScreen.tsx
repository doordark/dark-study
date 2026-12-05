import { PageHeader } from "@/components/PageHeader";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PrismSegmentedControl } from "@/components/prism/PrismSegmentedControl";
import { GlassSamplingScope } from "@/components/prism/GlassTargetContext";
import { usePrismNestedFill } from "@/components/prism/PrismLiquidGlass";
import { Backdrop } from "@/components/Backdrop";
import { Collapse } from "@/components/Collapse";
import { PersonaSlider } from "@/components/PersonaSlider";
import { DesktopPetSettings } from "@/components/DesktopPetSettings";
import { WhaleVoiceSettings } from "@/components/WhaleVoiceSettings";
import { successHaptic } from "@/utils/haptics";
import {
  PrismButton,
  PrismCard,
  PrismSwitch,
  PrismTextField,
  PrismDialog,
} from "@/components/prism";
import { buildWhaleAgentPromptPreview } from "@/services/whaleAgent";
import { consolidateWhaleMemory } from "@/services/whaleReflection";
import { useSettings } from "@/store/useSettings";
import { useWhalePersona } from "@/store/useWhalePersona";
import { useWhaleMemory } from "@/store/useWhaleMemory";
import { useWhalePet } from "@/store/useWhalePet";
import { rgba } from "@/theme/hct";
import {
  SurfaceScope,
  usePrismTheme,
  useScaledFont,
} from "@/theme/PrismThemeProvider";
import {
  AppCorner,
  getListInsets,
} from "@/theme/prismTokens";
import {
  COMMUNITY_WHALE_TEMPLATES,
  DEFAULT_WHALE_PERSONA,
  getWhaleAgentConfig,
  getWhaleStylePreview,
  normalizeWhalePersona,
  WHALE_DESCRIPTION_MAX,
  WHALE_QUICK_DIRECTIVE_MAX,
  WHALE_TRAITS,
  type WhalePersona,
  type WhaleThinkingMode,
} from "@/utils/whalePersona";
import { MAX_WHALE_FACTS, inferFactCategory, type WhaleFactCategory } from "@/utils/whaleMemory";
import { decayWhaleEmotion, describeWhaleEmotion, resolveBondStage } from "@/utils/whaleEmotion";

const CATEGORY_LABELS: Record<WhaleFactCategory, string> = {
  identity: "身份称呼",
  preference: "偏好喜好",
  goal: "目标学习",
  relationship: "关系约定",
  habit: "习惯作息",
  boundary: "交流边界",
};

const REFLECTION_LABELS = {
  insight: "相处洞察",
  inside_joke: "共同默契",
  milestone: "重要节点",
} as const;

const QUICK_DIRECTIVE_CHIPS = [
  {
    label: "查资料求严谨",
    text: "查资料、榜单或技术问题时务必先联网核实，重点列清来源依据和数据，先给结论再吐槽。",
  },
  {
    label: "嘴硬吐槽拉满",
    text: "今天多一点社区大肥鱼的嘴硬护短和干饭梗，吐槽利索点，但干活依然靠谱。",
  },
  {
    label: "今天求温柔哄哄",
    text: "我今天有点累，先温柔接住我的情绪、多夸夸我，收起吐槽。",
  },
  {
    label: "学习高效模式",
    text: "正在专注复习，回答尽量精炼抓重点、分点给干货，少闲聊。",
  },
] as const;

const THINKING_OPTIONS: readonly {
  key: WhaleThinkingMode;
  label: string;
}[] = [
  { key: "auto", label: "智能按需" },
  { key: "enabled", label: "始终深思" },
  { key: "disabled", label: "极速直出" },
];

function Card({ children }: { children: ReactNode }) {
  return (
    <PrismCard
      radius={AppCorner.listGroup}
      padding={16}
      style={{ marginBottom: 16 }}
    >
      {children}
    </PrismCard>
  );
}

function Field({
  label,
  value,
  onChange,
  maxLength,
  multiline = false,
  minHeight = 140,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  maxLength: number;
  multiline?: boolean;
  minHeight?: number;
  placeholder?: string;
}) {
  const { colorScheme } = usePrismTheme();
  const labelSize = useScaledFont(12);
  return (
    <View style={{ marginTop: 16 }}>
      <Text
        style={{
          fontSize: labelSize,
          fontWeight: "600",
          color: colorScheme.onSurfaceVariant,
        }}
      >
        {label}
      </Text>
      <PrismTextField
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        maxLength={maxLength}
        multiline={multiline}
        textAlignVertical={multiline ? "top" : "center"}
        placeholder={placeholder}
        inputStyle={multiline ? { minHeight } : undefined}
      />
      {multiline ? (
        <Text
          style={{
            marginTop: 4,
            textAlign: "right",
            fontSize: 10,
            color: colorScheme.onSurfaceVariant,
          }}
        >
          {value.length}/{maxLength}
        </Text>
      ) : null}
    </View>
  );
}

function PersonaAgentEditor({ persona }: { persona: WhalePersona }) {
  const { isDark, colorScheme } = usePrismTheme();
  const titleSize = useScaledFont(15);
  const subSize = useScaledFont(11.5);

  const [draft, setDraft] = useState(() => normalizeWhalePersona(persona));
  const [saved, setSaved] = useState(false);
  const [showSliders, setShowSliders] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [loadedTemplateName, setLoadedTemplateName] = useState<string | null>(null);
  const [lastTemplateName, setLastTemplateName] = useState<string | null>(null);
  if (loadedTemplateName && loadedTemplateName !== lastTemplateName) {
    setLastTemplateName(loadedTemplateName);
  }

  const save = useWhalePersona((s) => s.save);
  const updateAgent = useWhalePersona((s) => s.updateAgent);

  const liveAgent = getWhaleAgentConfig(persona);
  const [quickDraft, setQuickDraft] = useState(liveAgent.quickDirective);
  const [quickSaved, setQuickSaved] = useState(false);

  const update = (patch: Partial<WhalePersona>) => {
    setDraft((p) => ({ ...p, ...patch }));
    setSaved(false);
  };

  const dirty =
    JSON.stringify({
      name: normalizeWhalePersona(draft).name,
      userName: normalizeWhalePersona(draft).userName,
      description: normalizeWhalePersona(draft).description,
      traits: normalizeWhalePersona(draft).traits,
    }) !==
    JSON.stringify({
      name: normalizeWhalePersona(persona).name,
      userName: normalizeWhalePersona(persona).userName,
      description: normalizeWhalePersona(persona).description,
      traits: normalizeWhalePersona(persona).traits,
    });

  const applyQuickDirective = (nextText: string, enabled = true) => {
    setQuickDraft(nextText);
    updateAgent({ quickDirective: nextText, quickDirectiveEnabled: enabled });
    setQuickSaved(true);
  };

  const handleSavePersona = () => {
    const latestAgent = getWhaleAgentConfig(useWhalePersona.getState().persona);
    const merged = normalizeWhalePersona({ ...draft, agent: latestAgent });
    save(merged);
    setDraft(merged);
    setSaved(true);
  };


  return (
    <>
      {/* 1. 临时指令便签：随时临时调整修改，不动核心人设 */}
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Ionicons name="flash" size={15} color={colorScheme.primary} />
              <Text style={{ fontSize: titleSize, fontWeight: "700", color: colorScheme.onSurface }}>
                临时指令便签
              </Text>
            </View>
            <Text style={{ marginTop: 4, fontSize: subSize, lineHeight: 16, color: colorScheme.onSurfaceVariant }}>
              想临时改口风或加任务要求直接写这里，立即注入 Agent，不破坏下方主体人设。
            </Text>
          </View>
          <PrismSwitch
            accessibilityLabel="启用临时补充指令"
            value={liveAgent.quickDirectiveEnabled}
            onValueChange={(v) => updateAgent({ quickDirectiveEnabled: v })}
          />
        </View>

        <View style={{ marginTop: 12, flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {QUICK_DIRECTIVE_CHIPS.map((chip) => (
            <PrismButton
              key={chip.label}
              label={`+ ${chip.label}`}
              variant="tonal"
              size="compact"
              tintColor={colorScheme.primary}
              onPress={() => applyQuickDirective(chip.text, true)}
            />
          ))}
        </View>

        <PrismTextField
          accessibilityLabel="临时补充指令"
          value={quickDraft}
          onChangeText={(t) => {
            setQuickDraft(t);
            setQuickSaved(false);
          }}
          maxLength={WHALE_QUICK_DIRECTIVE_MAX}
          multiline
          textAlignVertical="top"
          placeholder="例如：今天帮我查资料时尽量给时间线和原始结论，少废话但保留大肥鱼语气…"
          inputStyle={{ minHeight: 74 }}
          style={{ marginTop: 8 }}
        />

        <View style={{ marginTop: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ flex: 1, fontSize: 10.5, color: colorScheme.onSurfaceVariant }}>
            {quickSaved
              ? "已实时同步到 Agent"
              : quickDraft.trim() !== liveAgent.quickDirective
                ? "点击右侧立即生效"
                : liveAgent.quickDirective
                  ? liveAgent.quickDirectiveEnabled
                    ? "当前临时指令生效中"
                    : "已暂停（保留草稿）"
                  : "留空则按下方大肥鱼主设定运行"}
          </Text>
          {quickDraft.trim() ? (
            <PrismButton
              label="清空"
              variant="tonal"
              size="section"
              onPress={() => applyQuickDirective("", liveAgent.quickDirectiveEnabled)}
            />
          ) : null}
          <PrismButton
            label="立即生效"
            variant="filled"
            size="section"
            onPress={() => applyQuickDirective(quickDraft, true)}
          />
        </View>
      </Card>

      {/* 2. 核心身份 + 中国社区大肥鱼 Skill / SOUL 提示词 */}
      <Card>
        <Text style={{ fontSize: titleSize + 1, fontWeight: "700", color: colorScheme.onSurface }}>
          我的大肥鱼
        </Text>

        <View style={{ marginTop: 14 }}>
          <Text style={{ fontSize: 12, fontWeight: "600", color: colorScheme.onSurfaceVariant }}>
            人格预设模板
          </Text>
          <View style={{ marginTop: 8, flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {COMMUNITY_WHALE_TEMPLATES.map((tpl) => {
              const active = draft.description.trim() === tpl.description.trim();
              return (
                <PrismCard
                  key={tpl.id}
                  radius={AppCorner.md}
                  padding={10}
                  isSelected={active}
                  fillsSelection
                  haptic
                  accessibilityRole="button"
                  onPress={() => {
                    update({
                      description: tpl.description,
                      traits: { ...tpl.traits },
                    });
                    successHaptic();
                    setLoadedTemplateName(tpl.label);
                  }}
                  style={{ minWidth: "46%", flex: 1 }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
                    <Text
                      style={{
                        flex: 1,
                        fontSize: 12.5,
                        fontWeight: "700",
                        color: active ? colorScheme.onPrimary : colorScheme.onSurface,
                      }}
                    >
                      {tpl.label}
                    </Text>
                    {active ? (
                      <Ionicons name="checkmark-circle" size={16} color={colorScheme.onPrimary} />
                    ) : null}
                  </View>
                  <Text style={{ marginTop: 2, fontSize: 10, lineHeight: 15, color: active ? rgba(colorScheme.onPrimary, 0.85) : colorScheme.onSurfaceVariant }}>
                    {tpl.subtitle}
                  </Text>
                </PrismCard>
              );
            })}
          </View>
        </View>

        <Field
          label="她的名字"
          value={draft.name}
          onChange={(name) => update({ name })}
          maxLength={20}
        />
        <Field
          label="她怎么称呼你"
          value={draft.userName}
          onChange={(userName) => update({ userName })}
          maxLength={20}
        />

        <View style={{ marginTop: 16 }}>
          <Text style={{ fontSize: 12, fontWeight: "600", color: colorScheme.onSurfaceVariant }}>
            她的设定
          </Text>
        </View>
        <PrismTextField
          accessibilityLabel="她的设定"
          value={draft.description}
          onChangeText={(description) => update({ description })}
          maxLength={WHALE_DESCRIPTION_MAX}
          multiline
          textAlignVertical="top"
          placeholder="填写大肥鱼核心身份、世界观、玩梗分寸与 Agent 工作准则…"
          inputStyle={{ minHeight: 220 }}
          style={{ marginTop: 8 }}
        />
        <Text style={{ marginTop: 4, textAlign: "right", fontSize: 10, color: colorScheme.onSurfaceVariant }}>
          {draft.description.length}/{WHALE_DESCRIPTION_MAX}
        </Text>

        {/* 性格微调滑条（折叠收纳，避免淹没主提示词） */}
        <PrismCard
          radius={AppCorner.md}
          padding={12}
          onPress={() => setShowSliders((v) => !v)}
          accessibilityRole="button"
          style={{ marginTop: 12 }}
          contentStyle={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
        >
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={{ fontSize: 12.5, fontWeight: "700", color: colorScheme.onSurface }}>
              性格维度微调（5 项滑条与话风预览）
            </Text>
            <Text style={{ marginTop: 2, fontSize: 10.5, color: colorScheme.onSurfaceVariant }}>
              {WHALE_TRAITS.map((t) => `${t.label} ${draft.traits[t.key]}`).join(" · ")}
            </Text>
          </View>
          <Ionicons
            name={showSliders ? "chevron-up" : "chevron-down"}
            size={18}
            color={colorScheme.onSurfaceVariant}
          />
        </PrismCard>

        <Collapse open={showSliders}>
          <PrismCard
            radius={AppCorner.md}
            padding={12}
            fill={rgba(colorScheme.primary, isDark ? 0.1 : 0.07)}
            style={{ marginTop: 12 }}
          >
            {WHALE_TRAITS.map((trait) => (
              <PersonaSlider
                key={trait.key}
                label={trait.label}
                low={trait.low}
                high={trait.high}
                hint={trait.hint}
                value={draft.traits[trait.key]}
                onChange={(value) =>
                  update({ traits: { ...draft.traits, [trait.key]: value } })
                }
              />
            ))}
            <PrismCard radius={AppCorner.md} padding={12} style={{ marginTop: 12 }}>
              <Text style={{ fontSize: 11, fontWeight: "700", color: colorScheme.primary }}>
                话风参考预览
              </Text>
              {getWhaleStylePreview(draft).map((item) => (
                <View key={item.key} style={{ marginTop: 10 }}>
                  <Text style={{ fontSize: 11, fontWeight: "600", color: colorScheme.onSurfaceVariant }}>
                    {item.label} · {item.behavior}
                  </Text>
                  <Text style={{ marginTop: 2, fontSize: 11, lineHeight: 18, color: colorScheme.onSurfaceVariant }}>
                    你：{item.user}
                  </Text>
                  <Text style={{ fontSize: 12, lineHeight: 19, color: colorScheme.onSurface }}>
                    {draft.name.trim() || DEFAULT_WHALE_PERSONA.name}：{item.reply}
                  </Text>
                </View>
              ))}
            </PrismCard>
          </PrismCard>
        </Collapse>

        <PrismButton
          label="保存 Agent 人设"
          variant="filled"
          size="md"
          fullWidth
          onPress={handleSavePersona}
          style={{ marginTop: 16 }}
        />
        <Text
          accessibilityLiveRegion="polite"
          style={{
            marginTop: 8,
            textAlign: "center",
            fontSize: 11,
            color: colorScheme.onSurfaceVariant,
          }}
        >
          {saved
            ? "已保存 · 主聊天、桌宠与农场访客大肥鱼实时共用"
            : dirty
              ? "有未保存的人设改动，请点击上方按钮保存"
              : "人设保存在本机，与桌宠和农场彩蛋访客自动同步"}
        </Text>
        <PrismButton
          label="恢复社区默认大肥鱼人设"
          variant="text"
          size="section"
          fullWidth
          tintColor={colorScheme.onSurfaceVariant}
          onPress={() => setConfirmReset(true)}
          style={{ marginTop: 4 }}
        />
      </Card>

      <Confirm
        visible={confirmReset}
        title="恢复社区默认大肥鱼？"
        body="将名字、称呼、提示词和滑条恢复为社区默认「蓝色大肥鱼」Skill 设定。点击保存后生效，聊天和长期记忆都会保留。"
        confirm="恢复"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          update(normalizeWhalePersona(DEFAULT_WHALE_PERSONA));
          setConfirmReset(false);
        }}
      />

      <PrismDialog
        visible={loadedTemplateName !== null}
        onClose={() => setLoadedTemplateName(null)}
        title="灵魂载入成功~~~"
        message={lastTemplateName ? `已套用「${lastTemplateName}」` : undefined}
        actions={[
          {
            label: "好耶",
            role: "default",
            onPress: () => setLoadedTemplateName(null),
          },
        ]}
      />
    </>
  );
}

function AgentSkillsEditor() {
  const { isDark, colorScheme } = usePrismTheme();
  const titleSize = useScaledFont(15);

  const persona = useWhalePersona((s) => s.persona);
  const updateAgent = useWhalePersona((s) => s.updateAgent);
  const whaleShareGrades = useSettings((s) => s.whaleShareGrades);
  const setWhaleShareGrades = useSettings((s) => s.setWhaleShareGrades);

  const agent = getWhaleAgentConfig(persona);
  const [showPromptPreview, setShowPromptPreview] = useState(false);
  const [everShownPrompt, setEverShownPrompt] = useState(false);
  if (showPromptPreview && !everShownPrompt) setEverShownPrompt(true);

  const promptPreview = useMemo(
    () => (everShownPrompt ? buildWhaleAgentPromptPreview(persona) : ""),
    [persona, everShownPrompt],
  );

  const skillItems: readonly {
    key: keyof typeof agent.skills;
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
  }[] = [
    {
      key: "schedule",
      icon: "calendar-outline",
      title: "读取与操作课表",
    },
    {
      key: "wallpaper",
      icon: "color-palette-outline",
      title: "调整主题与背景",
    },
    {
      key: "image",
      icon: "image-outline",
      title: "生成图片",
    },
    {
      key: "pet",
      icon: "sparkles-outline",
      title: "桌宠操作",
    },
  ];

  return (
    <>
      {/* 1. 思考模式 */}
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Ionicons name="bulb-outline" size={16} color={colorScheme.tertiary} />
          <Text style={{ fontSize: titleSize, fontWeight: "700", color: colorScheme.onSurface }}>
            思考模式
          </Text>
        </View>
        <View style={{ marginTop: 12 }}>
          <PrismSegmentedControl
            options={THINKING_OPTIONS}
            value={agent.thinkingMode}
            onChange={(thinkingMode) => updateAgent({ thinkingMode })}
          />
        </View>
      </Card>

      {/* 2. 本地技能 */}
      <Card>
        <Text style={{ fontSize: titleSize, fontWeight: "700", color: colorScheme.onSurface }}>
          本地技能
        </Text>
        <View style={{ marginTop: 12, gap: 10 }}>
          {skillItems.map((item) => {
            const enabled =
              item.key === "schedule"
                ? agent.skills.schedule && whaleShareGrades
                : agent.skills[item.key];
            return (
              <PrismCard
                key={item.key}
                radius={AppCorner.md}
                padding={11}
                contentStyle={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
              >
                <View
                  style={{
                    marginRight: 12,
                    width: 36,
                    height: 36,
                    borderRadius: 12,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: rgba(colorScheme.primary, isDark ? 0.2 : 0.12),
                  }}
                >
                  <Ionicons name={item.icon} size={18} color={colorScheme.primary} />
                </View>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={{ fontSize: 13.5, fontWeight: "700", color: colorScheme.onSurface }}>
                    {item.title}
                  </Text>
                </View>
                <PrismSwitch
                  accessibilityLabel={item.title}
                  value={enabled}
                  onValueChange={(v) => {
                    updateAgent({ skills: { ...agent.skills, [item.key]: v } });
                    if (item.key === "schedule") {
                      setWhaleShareGrades(v);
                    }
                  }}
                />
              </PrismCard>
            );
          })}
        </View>
      </Card>

      {/* 3. 完整系统提示词只读预览 */}
      <Card>
        <Pressable
          accessibilityRole="button"
          onPress={() => setShowPromptPreview((v) => !v)}
          style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
        >
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={{ fontSize: 14, fontWeight: "700", color: colorScheme.onSurface }}>
              预览当前实际 Agent 系统提示词
            </Text>
            <Text style={{ marginTop: 2, fontSize: 10.5, color: colorScheme.onSurfaceVariant }}>
              查看人设、临时指令、滑条与技能协议拼装后的真实上下文
            </Text>
          </View>
          <Ionicons
            name={showPromptPreview ? "chevron-up" : "chevron-down"}
            size={18}
            color={colorScheme.onSurfaceVariant}
          />
        </Pressable>
        <Collapse open={showPromptPreview}>
          <PrismCard radius={AppCorner.md} padding={12} style={{ marginTop: 12 }}>
            <Text
              selectable
              style={{ fontSize: 11, lineHeight: 19, color: colorScheme.onSurfaceVariant }}
            >
              {promptPreview}
            </Text>
          </PrismCard>
        </Collapse>
      </Card>
    </>
  );
}

function Confirm({
  visible,
  title,
  body,
  confirm,
  destructive = false,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  body: string;
  confirm: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <PrismDialog
      visible={visible}
      onClose={onCancel}
      title={title}
      message={body}
      actions={[
        { label: "取消", role: "cancel", onPress: onCancel },
        {
          label: confirm,
          role: destructive ? "destructive" : "default",
          onPress: onConfirm,
        },
      ]}
    />
  );
}

function MemoryEditor() {
  const { colorScheme } = usePrismTheme();
  const titleSize = useScaledFont(15);
  const subSize = useScaledFont(11.5);

  const persona = useWhalePersona((s) => s.persona);
  const apiKey = useSettings((s) => s.apiKey);
  const careBond = useWhalePet((s) => s.care.bond);
  const facts = useWhaleMemory((s) => s.facts);
  const episodes = useWhaleMemory((s) => s.episodes);
  const openLoops = useWhaleMemory((s) => s.openLoops);
  const reflections = useWhaleMemory((s) => s.reflections);
  const emotionRaw = useWhaleMemory((s) => s.emotion);
  const bond = useWhaleMemory((s) => s.bond);
  const autoMemory = useWhaleMemory((s) => s.autoMemory);
  const autoReflect = useWhaleMemory((s) => s.autoReflect);
  const setAutoMemory = useWhaleMemory((s) => s.setAutoMemory);
  const setAutoReflect = useWhaleMemory((s) => s.setAutoReflect);
  const saveFact = useWhaleMemory((s) => s.saveFact);
  const removeFact = useWhaleMemory((s) => s.removeFact);
  const removeEpisode = useWhaleMemory((s) => s.removeEpisode);
  const removeOpenLoop = useWhaleMemory((s) => s.removeOpenLoop);
  const resolveOpenLoop = useWhaleMemory((s) => s.resolveOpenLoop);
  const removeReflection = useWhaleMemory((s) => s.removeReflection);
  const clearMemory = useWhaleMemory((s) => s.clearMemory);

  const [section, setSection] = useState<"facts" | "loops" | "reflections">("facts");
  const [editingId, setEditingId] = useState<string | undefined>();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [reflecting, setReflecting] = useState(false);
  const [reflectHint, setReflectHint] = useState("");
  const [openedAt] = useState(() => Date.now());

  const emotion = decayWhaleEmotion(emotionRaw, openedAt, persona);
  const emotionDesc = describeWhaleEmotion(emotion);
  const stage = resolveBondStage(bond, careBond, facts.length);
  const activeLoops = openLoops.filter((l) => !l.resolvedAt);
  const full = facts.length >= MAX_WHALE_FACTS;
  const visibleFacts = facts.filter((f) =>
    f.text.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const runReflectNow = async () => {
    if (reflecting) return;
    setReflecting(true);
    setReflectHint("");
    try {
      const res = await consolidateWhaleMemory(apiKey, { manual: true });
      setReflectHint(
        res.added || res.pruned || res.resolved
          ? `整理完成：沉淀 ${res.added} 条新洞察，合并清理 ${res.pruned} 条重复旧记忆，完结 ${res.resolved} 条牵挂。`
          : "已经很整齐啦，暂时没有需要新增的洞察或合并的条目。",
      );
    } catch (error) {
      setReflectHint(
        error instanceof Error ? error.message : "整理回忆失败，请稍后重试。",
      );
    } finally {
      setReflecting(false);
    }
  };

  const blockSurface = usePrismNestedFill("block");

  return (
    <>
      {/* 动态情绪温度 & 羁绊成长卡片 */}
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View>
            <Text style={{ fontSize: titleSize, fontWeight: "700", color: colorScheme.onSurface }}>
              她的心境与默契
            </Text>
            <Text style={{ marginTop: 2, fontSize: 11, color: colorScheme.onSurfaceVariant }}>
              陪伴 {bond.daysActive} 天 · {bond.chatTurns} 轮对话 · {bond.interactions} 次互动
            </Text>
          </View>
          <View
            style={{
              borderRadius: AppCorner.full,
              backgroundColor: colorScheme.primaryContainer,
              paddingHorizontal: 12,
              paddingVertical: 4,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "700", color: colorScheme.onPrimaryContainer }}>
              Lv.{stage.level} {stage.title}
            </Text>
          </View>
        </View>
        <View
          style={{
            marginTop: 12,
            height: 6,
            overflow: "hidden",
            borderRadius: AppCorner.full,
            backgroundColor: rgba(colorScheme.onSurface, 0.12),
          }}
        >
          <View
            style={{
              width: `${Math.max(6, Math.round(stage.progress * 100))}%`,
              height: "100%",
              backgroundColor: colorScheme.primary,
            }}
          />
        </View>
        <PrismCard radius={AppCorner.md} padding={12} style={{ marginTop: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: colorScheme.onSurface }}>
                此刻心境：{emotionDesc.label}
              </Text>
              <Text style={{ marginTop: 2, fontSize: 11, lineHeight: 16, color: colorScheme.onSurfaceVariant }}>
                {emotion.reason ? `因为「${emotion.reason}」· ` : ""}
                {emotionDesc.hint}
              </Text>
            </View>
            <View
              style={{
                width: 10,
                height: 10,
                borderRadius: 5,
                backgroundColor: emotionDesc.color,
              }}
            />
          </View>
          <View style={{ marginTop: 10, flexDirection: "row", gap: 8 }}>
            {[
              { label: "愉悦", val: Math.round((emotion.pleasure + 100) / 2), color: colorScheme.primary },
              { label: "活力", val: Math.round((emotion.arousal + 100) / 2), color: colorScheme.success },
              { label: "小傲娇", val: Math.round((emotion.dominance + 100) / 2), color: colorScheme.tertiary },
            ].map((m) => (
              <View key={m.label} style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <Text style={{ fontSize: 10, fontWeight: "600", color: colorScheme.onSurfaceVariant }}>
                    {m.label}
                  </Text>
                  <Text style={{ fontSize: 10, fontWeight: "700", color: m.color }}>
                    {m.val}
                  </Text>
                </View>
                <View
                  style={{
                    marginTop: 4,
                    height: 6,
                    overflow: "hidden",
                    borderRadius: AppCorner.full,
                    backgroundColor: rgba(colorScheme.onSurface, 0.12),
                  }}
                >
                  <View
                    style={{
                      width: `${Math.max(5, Math.min(100, m.val))}%`,
                      height: "100%",
                      backgroundColor: m.color,
                    }}
                  />
                </View>
              </View>
            ))}
          </View>
        </PrismCard>
      </Card>

      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={{ fontSize: titleSize, fontWeight: "700", color: colorScheme.onSurface }}>
              记忆小本本
            </Text>
            <Text style={{ marginTop: 4, fontSize: 11, color: colorScheme.onSurfaceVariant }}>
              {facts.length}/{MAX_WHALE_FACTS} 事实 · {activeLoops.length} 牵挂 · {episodes.length} 回忆 · {reflections.length} 洞察
            </Text>
          </View>
          <PrismSwitch
            accessibilityLabel="自动记住长期偏好"
            value={autoMemory}
            onValueChange={setAutoMemory}
          />
        </View>

        <PrismCard
          radius={AppCorner.md}
          padding={12}
          style={{ marginTop: 12 }}
          contentStyle={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
        >
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={{ fontSize: 12, fontWeight: "600", color: colorScheme.onSurface }}>
              自动反思与整理记忆
            </Text>
            <Text style={{ marginTop: 2, fontSize: 10, lineHeight: 15, color: colorScheme.onSurfaceVariant }}>
              每积累 14 轮对话静默整理一次重复事实、沉淀相处洞察与共同梗
            </Text>
          </View>
          <PrismSwitch
            accessibilityLabel="自动反思与整理记忆"
            value={autoReflect}
            onValueChange={setAutoReflect}
          />
        </PrismCard>

        <PrismButton
          label={
            reflecting
              ? "正在整理回忆与默契…"
              : apiKey
                ? "立即帮她整理一次回忆"
                : "填写 API Key 后可手动整理回忆"
          }
          variant="tonal"
          size="md"
          fullWidth
          loading={reflecting}
          disabled={reflecting || !apiKey}
          tintColor={colorScheme.primary}
          onPress={() => void runReflectNow()}
          style={{ marginTop: 12 }}
        />
        {reflectHint ? (
          <Text
            accessibilityLiveRegion="polite"
            style={{ marginTop: 8, fontSize: 11, lineHeight: 18, color: colorScheme.primary }}
          >
            {reflectHint}
          </Text>
        ) : null}

        {/* 记忆分层子标签 */}
        <View
          style={{
            marginTop: 16,
            flexDirection: "row",
            borderRadius: AppCorner.md,
            backgroundColor: blockSurface,
            padding: 4,
            gap: 4,
          }}
        >
          <SurfaceScope level="block">
            {(
              [
                { key: "facts", label: `核心事实 (${facts.length})` },
                { key: "loops", label: `牵挂回忆 (${activeLoops.length + episodes.length})` },
                { key: "reflections", label: `洞察默契 (${reflections.length})` },
              ] as const
            ).map((item) => {
              const active = section === item.key;
              return (
                <PrismCard
                  key={item.key}
                  radius={AppCorner.sm}
                  isSelected={active}
                  fillsSelection
                  haptic
                  accessibilityRole="tab"
                  onPress={() => setSection(item.key)}
                  style={{ flex: 1 }}
                  contentStyle={{ minHeight: 36, alignItems: "center", justifyContent: "center" }}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 11,
                      fontWeight: "700",
                      color: active ? colorScheme.onPrimary : colorScheme.onSurfaceVariant,
                    }}
                  >
                    {item.label}
                  </Text>
                </PrismCard>
              );
            })}
          </SurfaceScope>
        </View>

        {section === "facts" ? (
          <>
            <Text style={{ marginTop: 12, fontSize: subSize, lineHeight: 18, color: colorScheme.onSurfaceVariant }}>
              {autoMemory
                ? "自动按相关度、时间与重要度三维召回，并支持冲突自动更新；手动编辑的记忆永不被覆盖。"
                : "自动记忆已暂停，已有记忆仍会用于回答。"}
            </Text>
            <Field
              label={editingId ? "修改这条记忆" : "亲手告诉她一件事"}
              value={text}
              onChange={setText}
              maxLength={180}
              placeholder="例如：我喜欢被叫阿顾，不喜欢香菜。"
            />
            <View style={{ marginTop: 12, flexDirection: "row", alignItems: "center", gap: 10 }}>
              <PrismButton
                label={editingId ? "保存记忆" : "添加记忆"}
                variant="filled"
                size="md"
                disabled={!text.trim() || (full && !editingId)}
                onPress={() => {
                  saveFact(text, editingId);
                  setText("");
                  setEditingId(undefined);
                }}
                style={{ flex: 1 }}
              />
              {editingId ? (
                <PrismButton
                  label="取消"
                  variant="text"
                  size="md"
                  tintColor={colorScheme.onSurfaceVariant}
                  onPress={() => {
                    setEditingId(undefined);
                    setText("");
                  }}
                />
              ) : null}
            </View>
            {full ? (
              <Text style={{ marginTop: 8, fontSize: 11, color: colorScheme.warning }}>
                核心事实已满额，新增高重要度自动事实会自动替换最久未用的低权重条目。
              </Text>
            ) : null}
            <PrismTextField
              accessibilityLabel="搜索长期记忆"
              value={query}
              onChangeText={setQuery}
              placeholder="找一条记忆…"
              style={{ marginTop: 8 }}
            />
            {!visibleFacts.length ? (
              <Text style={{ paddingVertical: 24, textAlign: "center", fontSize: 12, color: colorScheme.onSurfaceVariant }}>
                {query ? "没找到匹配的记忆" : "还没有长期记忆，聊聊你喜欢什么吧。"}
              </Text>
            ) : null}
            {[...visibleFacts]
              .sort((a, b) => b.updatedAt - a.updatedAt)
              .map((f) => {
                const cat = f.category ?? inferFactCategory(f.key, f.text);
                return (
                  <PrismCard
                    key={f.id}
                    radius={AppCorner.md}
                    padding={12}
                    style={{ marginTop: 12 }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                      <View
                        style={{
                          borderRadius: AppCorner.xs + 2,
                          backgroundColor: colorScheme.primaryContainer,
                          paddingHorizontal: 8,
                          paddingVertical: 2,
                        }}
                      >
                        <Text style={{ fontSize: 10, fontWeight: "600", color: colorScheme.onPrimaryContainer }}>
                          {CATEGORY_LABELS[cat]}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 10, color: colorScheme.onSurfaceVariant }}>
                        {new Date(f.updatedAt).toLocaleDateString()}
                      </Text>
                    </View>
                    <Text
                      selectable
                      style={{ marginTop: 6, fontSize: 13, lineHeight: 21, color: colorScheme.onSurface }}
                    >
                      {f.text}
                    </Text>
                    <Text style={{ marginTop: 4, fontSize: 10, color: colorScheme.onSurfaceVariant }}>
                      {f.source === "manual" ? "你亲手写的 · 不会被自动覆盖" : "从聊天中记住"}
                    </Text>
                    {f.evidence ? (
                      <Text style={{ marginTop: 4, fontSize: 10, lineHeight: 16, color: colorScheme.onSurfaceVariant }}>
                        原话：「{f.evidence}」
                      </Text>
                    ) : null}
                    <View style={{ marginTop: 4, flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
                      <PrismButton
                        label="编辑"
                        variant="text"
                        size="compact"
                        accessibilityLabel={`编辑记忆：${f.text}`}
                        onPress={() => {
                          setEditingId(f.id);
                          setText(f.text);
                        }}
                      />
                      <PrismButton
                        label="删除"
                        variant="text"
                        size="compact"
                        tintColor={colorScheme.destructive}
                        accessibilityLabel={`删除记忆：${f.text}`}
                        onPress={() => setConfirm(f.id)}
                      />
                    </View>
                  </PrismCard>
                );
              })}
          </>
        ) : null}

        {section === "loops" ? (
          <View style={{ marginTop: 12 }}>
            <Text style={{ fontSize: 12, fontWeight: "700", color: colorScheme.onSurface }}>
              近期牵挂与约定
            </Text>
            {!activeLoops.length ? (
              <Text style={{ paddingVertical: 12, fontSize: 11, color: colorScheme.onSurfaceVariant }}>
                聊到考试、DDL、出行或约定，她会自动记在这里并在临近时主动关心你。
              </Text>
            ) : (
              activeLoops.map((loop) => (
                <PrismCard
                  key={loop.id}
                  radius={AppCorner.md}
                  padding={12}
                  style={{ marginTop: 8 }}
                >
                  <Text style={{ fontSize: 13, fontWeight: "500", color: colorScheme.onSurface }}>
                    {loop.topic}
                  </Text>
                  {loop.dueHint ? (
                    <Text style={{ marginTop: 4, fontSize: 10, color: colorScheme.primary }}>
                      时间线索：{loop.dueHint}
                    </Text>
                  ) : null}
                  <View style={{ marginTop: 6, flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
                    <PrismButton
                      label="标记已完成"
                      variant="text"
                      size="compact"
                      tintColor={colorScheme.success}
                      onPress={() => resolveOpenLoop(loop.id)}
                    />
                    <PrismButton
                      label="移除"
                      variant="text"
                      size="compact"
                      tintColor={colorScheme.destructive}
                      onPress={() => removeOpenLoop(loop.id)}
                    />
                  </View>
                </PrismCard>
              ))
            )}
            <Text style={{ marginTop: 16, fontSize: 12, fontWeight: "700", color: colorScheme.onSurface }}>
              重要情景回忆
            </Text>
            {!episodes.length ? (
              <Text style={{ paddingVertical: 12, fontSize: 11, color: colorScheme.onSurfaceVariant }}>
                聊到有情绪起伏或值得记住的事情时，她会悄悄记下那段回忆。
              </Text>
            ) : (
              [...episodes]
                .sort((a, b) => b.at - a.at)
                .map((ep) => (
                  <PrismCard
                    key={ep.id}
                    radius={AppCorner.md}
                    padding={12}
                    style={{ marginTop: 8 }}
                  >
                    <Text style={{ fontSize: 12.5, lineHeight: 19, color: colorScheme.onSurface }}>
                      {ep.summary}
                    </Text>
                    <View style={{ marginTop: 4, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                      <Text style={{ fontSize: 10, color: colorScheme.onSurfaceVariant }}>
                        {ep.emotion ? `当时情绪：${ep.emotion} · ` : ""}
                        {new Date(ep.at).toLocaleDateString()}
                      </Text>
                      <PrismButton
                        label="删除"
                        variant="text"
                        size="compact"
                        tintColor={colorScheme.destructive}
                        onPress={() => removeEpisode(ep.id)}
                      />
                    </View>
                  </PrismCard>
                ))
            )}
          </View>
        ) : null}

        {section === "reflections" ? (
          <View style={{ marginTop: 12 }}>
            {!reflections.length ? (
              <Text style={{ paddingVertical: 20, textAlign: "center", fontSize: 11.5, lineHeight: 19, color: colorScheme.onSurfaceVariant }}>
                相处一阵子后，她会把对你的理解、你们的共同梗和相处里程碑沉淀在这里，也可以点上方按钮手动整理。
              </Text>
            ) : (
              [...reflections]
                .sort((a, b) => b.updatedAt - a.updatedAt)
                .map((item) => (
                  <PrismCard
                    key={item.id}
                    radius={AppCorner.md}
                    padding={12}
                    style={{ marginTop: 8 }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                      <View
                        style={{
                          borderRadius: AppCorner.xs + 2,
                          backgroundColor: colorScheme.tertiaryContainer,
                          paddingHorizontal: 8,
                          paddingVertical: 2,
                        }}
                      >
                        <Text style={{ fontSize: 10, fontWeight: "600", color: colorScheme.onTertiaryContainer }}>
                          {REFLECTION_LABELS[item.kind]}
                        </Text>
                      </View>
                      <PrismButton
                        label="删除"
                        variant="text"
                        size="compact"
                        tintColor={colorScheme.destructive}
                        onPress={() => removeReflection(item.id)}
                      />
                    </View>
                    <Text style={{ marginTop: 6, fontSize: 12.5, lineHeight: 19, color: colorScheme.onSurface }}>
                      {item.text}
                    </Text>
                  </PrismCard>
                ))
            )}
          </View>
        ) : null}

        <PrismButton
          label="清空全部对话与记忆"
          variant="destructive"
          size="md"
          fullWidth
          onPress={() => setConfirm("all")}
          style={{ marginTop: 16 }}
        />
      </Card>
      <Confirm
        visible={confirm !== null}
        title={confirm === "all" ? "让她忘掉全部对话？" : "删除这条记忆？"}
        body={
          confirm === "all"
            ? "主聊天、归档、桌宠记录、长期事实、回忆、牵挂与反思都会删除，无法恢复。你保存的 Agent 人设会保留。"
            : "这条长期记忆会删除；自动记忆对应的来源消息也会移除，避免再次被旧对话找回。"
        }
        confirm="删除"
        destructive
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm === "all") clearMemory();
          else if (confirm) removeFact(confirm);
          setConfirm(null);
          setEditingId(undefined);
          setText("");
        }}
      />
    </>
  );
}

function CompanionSettingsPanel() {
  const { colorScheme } = usePrismTheme();
  const [sub, setSub] = useState<"voice" | "pet">("voice");
  const cardSurface = usePrismNestedFill("block");
  return (
    <>
      <View
        style={{
          marginBottom: 16,
          flexDirection: "row",
          borderRadius: AppCorner.md,
          backgroundColor: cardSurface,
          padding: 4,
          gap: 4,
        }}
      >
        <SurfaceScope level="card">
          {(
            [
              { key: "voice", label: "声音与音效" },
              { key: "pet", label: "屏幕桌宠" },
            ] as const
          ).map((item) => {
            const active = sub === item.key;
            return (
              <PrismCard
                key={item.key}
                radius={AppCorner.sm}
                isSelected={active}
                fillsSelection
                haptic
                accessibilityRole="tab"
                onPress={() => setSub(item.key)}
                style={{ flex: 1 }}
                contentStyle={{ minHeight: 40, alignItems: "center", justifyContent: "center" }}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "700",
                    color: active ? colorScheme.onPrimary : colorScheme.onSurfaceVariant,
                  }}
                >
                  {item.label}
                </Text>
              </PrismCard>
            );
          })}
        </SurfaceScope>
      </View>
      {sub === "voice" ? <WhaleVoiceSettings /> : <DesktopPetSettings />}
    </>
  );
}

type WhaleSettingsTab = "soul" | "skills" | "memory" | "companion";

export function WhaleSettingsScreen({
  initialTab = "soul",
}: {
  initialTab?: WhaleSettingsTab;
} = {}) {
  const { colorScheme } = usePrismTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const listInsets = getListInsets(width);

  const persona = useWhalePersona((s) => s.persona);
  const personaHydrated = useWhalePersona((s) => s.hydrated);
  const memoryHydrated = useWhaleMemory((s) => s.hydrated);
  const [tab, setTab] = useState<WhaleSettingsTab>(initialTab);
  const [visitedTabs, setVisitedTabs] = useState<ReadonlySet<WhaleSettingsTab>>(
    () => new Set<WhaleSettingsTab>(initialTab === "companion" ? [] : [initialTab]),
  );
  const selectTab = useCallback((nextTab: WhaleSettingsTab) => {
    Keyboard?.dismiss?.();
    setTab(nextTab);
    if (nextTab === "companion") return;
    setVisitedTabs((prev) =>
      prev.has(nextTab) ? prev : new Set([...prev, nextTab]),
    );
  }, []);

  const mountSoul = tab === "soul" || visitedTabs.has("soul");
  const mountSkills = tab === "skills" || visitedTabs.has("skills");
  const mountMemory = tab === "memory" || visitedTabs.has("memory");

  return (
    <View style={{ flex: 1 }}>
      <Backdrop>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ flex: 1 }}
        >
          <PageHeader
            title="关于大肥鱼"
            onBack={() => router.canGoBack() ? router.back() : router.replace("/")}
          />

          <PrismSegmentedControl
            style={{ marginHorizontal: listInsets.margin, marginBottom: 16 }}
            itemStyle={{ minHeight: 46 }}
            radius={AppCorner.full}
            shadow="dock"
            role="tab"
            value={tab}
            onChange={selectTab}
            options={[
              { key: "soul", label: "灵魂人设" },
              { key: "skills", label: "技能大脑" },
              { key: "memory", label: "记忆大脑" },
              { key: "companion", label: "声音桌宠" },
            ]}
          />

          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{
              paddingHorizontal: listInsets.margin,
              paddingBottom: Math.max(insets.bottom, 24) + 16,
            }}
          >
            {personaHydrated && memoryHydrated ? (
              <>
                {mountSoul ? (
                  <GlassSamplingScope paused={tab !== "soul"} hidden={tab !== "soul"}>
                    <View style={{ display: tab === "soul" ? "flex" : "none" }}>
                      <PersonaAgentEditor persona={persona} />
                    </View>
                  </GlassSamplingScope>
                ) : null}
                {mountSkills ? (
                  <GlassSamplingScope paused={tab !== "skills"} hidden={tab !== "skills"}>
                    <View style={{ display: tab === "skills" ? "flex" : "none" }}>
                      <AgentSkillsEditor />
                    </View>
                  </GlassSamplingScope>
                ) : null}
                {mountMemory ? (
                  <GlassSamplingScope paused={tab !== "memory"} hidden={tab !== "memory"}>
                    <View style={{ display: tab === "memory" ? "flex" : "none" }}>
                      <MemoryEditor />
                    </View>
                  </GlassSamplingScope>
                ) : null}
                {tab === "companion" ? <CompanionSettingsPanel /> : null}
              </>
            ) : (
              <Text style={{ paddingVertical: 24, textAlign: "center", color: colorScheme.onSurfaceVariant }}>
                正在翻开小本本…
              </Text>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </Backdrop>
    </View>
  );
}
