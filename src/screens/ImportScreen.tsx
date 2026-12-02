import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Backdrop } from "@/components/Backdrop";
import { PasteImportModal } from "@/components/PasteImportModal";
import {
  prismAlert,
  PrismButton,
  PrismCard,
  PrismListGroup,
  PrismRow,
  PrismSheet,
  usePrismNestedFill,
} from "@/components/prism";
import {
  runDirectLinkImportTask,
  runTextImportTask,
  startMediaImport,
  type ImportFrom,
} from "@/services/importRunner";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner, PrismSpacing, getListInsets } from "@/theme/prismTokens";
import { EDU_EXTRACT_SNIPPET } from "@/utils/eduAdapters";

/** 统一课表识别方式行：相册识图 / 拍照识别 / 文档导入 / 粘贴文本 */
function MethodRow({ onPick }: { onPick: (from: ImportFrom) => void }) {
  const { colorScheme } = usePrismTheme();
  const labelSize = useScaledFont(11);
  const items = [
    { key: "image" as const, icon: "image" as const, label: "相册识图" },
    { key: "camera" as const, icon: "camera" as const, label: "拍照识别" },
    { key: "text" as const, icon: "document-text" as const, label: "文档导入" },
    {
      key: "paste" as const,
      icon: "clipboard-outline" as const,
      label: "粘贴文本",
    },
  ];
  return (
    <View style={styles.methodRow}>
      {items.map((it) => (
        <PrismCard
          key={it.key}
          radius={AppCorner.md}
          padding={10}
          haptic
          onPress={() => onPick(it.key)}
          accessibilityRole="button"
          accessibilityLabel={it.label}
          style={styles.methodCard}
          contentStyle={styles.methodCardContent}
        >
          <Ionicons name={it.icon} size={18} color={colorScheme.primary} />
          <Text
            numberOfLines={1}
            style={{
              marginTop: 5,
              fontSize: labelSize,
              fontWeight: "600",
              color: colorScheme.onSurface,
            }}
          >
            {it.label}
          </Text>
        </PrismCard>
      ))}
    </View>
  );
}

export function ImportScreen() {
  const { isDark, colorScheme } = usePrismTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const listInsets = getListInsets(width);

  const subTitleSize = useScaledFont(22);
  const cardTitleSize = useScaledFont(16);
  const inputSize = useScaledFont(13.5);
  const insetFill = usePrismNestedFill("inset");

  const [pasteOpen, setPasteOpen] = useState(false);
  const [linkText, setLinkText] = useState("");
  const [eduGuideOpen, setEduGuideOpen] = useState(false);
  const [snippetCopied, setSnippetCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handlePick = (from: ImportFrom) => {
    if (from === "paste") {
      setPasteOpen(true);
      return;
    }
    void startMediaImport("schedule", from);
  };

  const handleDirectLinkImport = () => {
    void runDirectLinkImportTask(linkText);
  };

  const handleCopyEduSnippet = async () => {
    try {
      if (
        Platform.OS === "web" &&
        typeof navigator !== "undefined" &&
        navigator.clipboard?.writeText
      ) {
        await navigator.clipboard.writeText(EDU_EXTRACT_SNIPPET);
        setSnippetCopied(true);
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(() => setSnippetCopied(false), 2000);
        return;
      }
      const res = await Share.share({
        title: "Dark Study 教务只读提取脚本",
        message: EDU_EXTRACT_SNIPPET,
      });
      if (res.action !== Share.dismissedAction) {
        setSnippetCopied(true);
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(() => setSnippetCopied(false), 2000);
      }
    } catch {
      prismAlert(
        "提示",
        "可长按下方脚本框全选复制，在电脑浏览器打开教务页面后粘贴到控制台运行",
      );
    }
  };

  return (
    <View style={styles.root}>
      <Backdrop>
        {/* 对齐设置二级页的固定头部 */}
        <View
          style={[
            styles.subHeader,
            { paddingHorizontal: listInsets.margin },
          ]}
        >
          <PrismButton
            variant="glass"
            size="bar"
            icon="chevron-back"
            accessibilityLabel="返回"
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace("/")
            }
          />
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={{
              flex: 1,
              fontSize: subTitleSize,
              fontWeight: "700",
              color: colorScheme.onSurface,
            }}
          >
            课表导入
          </Text>
        </View>

        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: listInsets.margin,
            paddingTop: 6,
            paddingBottom: Math.max(insets.bottom, 24) + 16,
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* 模块一：课表识别 */}
          <Animated.View entering={FadeInDown.springify()}>
            <PrismCard radius={AppCorner.listGroup} padding={16}>
              <View style={styles.sectionHead}>
                <View
                  style={[
                    styles.iconBox,
                    {
                      backgroundColor: rgba(
                        colorScheme.primary,
                        isDark ? 0.22 : 0.14,
                      ),
                    },
                  ]}
                >
                  <Ionicons
                    name="images"
                    size={18}
                    color={colorScheme.primary}
                  />
                </View>
                <Text
                  style={{
                    marginLeft: 10,
                    flex: 1,
                    fontSize: cardTitleSize,
                    fontWeight: "700",
                    color: colorScheme.onSurface,
                  }}
                >
                  课表识别
                </Text>
              </View>

              <MethodRow onPick={handlePick} />
            </PrismCard>
          </Animated.View>

          {/* 模块二：教务直接导入 */}
          <Animated.View
            entering={FadeInDown.delay(60).springify()}
            style={{ marginTop: PrismSpacing.infoSectionSpacing }}
          >
            <PrismCard radius={AppCorner.listGroup} padding={16}>
              <View style={styles.sectionHead}>
                <View
                  style={[
                    styles.iconBox,
                    {
                      backgroundColor: rgba(
                        colorScheme.primary,
                        isDark ? 0.22 : 0.14,
                      ),
                    },
                  ]}
                >
                  <Ionicons
                    name="link-outline"
                    size={18}
                    color={colorScheme.primary}
                  />
                </View>
                <Text
                  style={{
                    marginLeft: 10,
                    flex: 1,
                    fontSize: cardTitleSize,
                    fontWeight: "700",
                    color: colorScheme.onSurface,
                  }}
                >
                  教务直接导入
                </Text>
                <Pressable
                  onPress={() => setEduGuideOpen(true)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="如何获取导入链接"
                  style={[
                    styles.helpBtn,
                    {
                      backgroundColor: rgba(
                        colorScheme.onSurface,
                        isDark ? 0.08 : 0.05,
                      ),
                    },
                  ]}
                >
                  <Ionicons
                    name="help-circle-outline"
                    size={19}
                    color={colorScheme.onSurfaceVariant}
                  />
                </Pressable>
              </View>

              <View
                style={[
                  styles.linkInputBox,
                  { backgroundColor: insetFill },
                ]}
              >
                <TextInput
                  value={linkText}
                  onChangeText={setLinkText}
                  placeholder="粘贴教务课表链接、.ics 订阅链接或分享口令"
                  placeholderTextColor={colorScheme.onSurfaceVariant}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  returnKeyType="go"
                  onSubmitEditing={handleDirectLinkImport}
                  style={[
                    styles.linkInput,
                    { fontSize: inputSize, color: colorScheme.onSurface },
                  ]}
                />
                {linkText ? (
                  <Pressable
                    onPress={() => setLinkText("")}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="清空链接"
                  >
                    <Ionicons
                      name="close-circle"
                      size={17}
                      color={colorScheme.onSurfaceVariant}
                    />
                  </Pressable>
                ) : null}
              </View>

              <PrismButton
                label="直接导入"
                icon="cloud-download-outline"
                variant="filled"
                size="md"
                fullWidth
                disabled={!linkText.trim()}
                onPress={handleDirectLinkImport}
                style={{ marginTop: 12 }}
              />
            </PrismCard>
          </Animated.View>
        </ScrollView>
      </Backdrop>

      <PrismSheet
        visible={eduGuideOpen}
        onClose={() => setEduGuideOpen(false)}
        title="如何获取导入链接"
      >
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingBottom: 16,
            gap: 12,
          }}
          showsVerticalScrollIndicator={false}
        >
          <PrismListGroup header="支持的链接与内容" atTop>
            <PrismRow
              title="1. .ics 日历订阅链接"
              subtitle="在教务系统、校园服务号或第三方课表工具中获取「日历订阅 / ICS 导出」链接，复制后直接粘贴导入"
            />
            <PrismRow
              title="2. 教务公开课表链接"
              subtitle="无需登录即可直接访问的课表页链接或教务接口 JSON/HTML 直链，粘贴后 App 自动拉取解析"
            />
            <PrismRow
              title="3. WakeUp 分享数据"
              subtitle="可直接粘贴 WakeUp 导出文本或分享口令，自动离线识别课程与作息时间"
            />
            <PrismRow
              title="4. 需要登录的教务系统"
              subtitle="在电脑浏览器打开教务课表页后按 F12 打开控制台，运行下方只读脚本并复制结果粘回上方输入框"
            />
          </PrismListGroup>

          <PrismCard radius={AppCorner.md} padding={12}>
            <Text
              selectable
              numberOfLines={4}
              style={{
                fontFamily: Platform.select({
                  ios: "Menlo",
                  android: "monospace",
                  default: "monospace",
                }),
                fontSize: 11,
                lineHeight: 16,
                color: colorScheme.onSurfaceVariant,
              }}
            >
              {EDU_EXTRACT_SNIPPET}
            </Text>
          </PrismCard>

          <PrismButton
            fullWidth
            size="md"
            variant="filled"
            icon={snippetCopied ? "checkmark" : "copy-outline"}
            label={
              snippetCopied
                ? "已复制"
                : Platform.OS === "web"
                  ? "复制只读脚本"
                  : "复制 / 发电脑"
            }
            onPress={() => {
              void handleCopyEduSnippet();
            }}
          />
        </ScrollView>
      </PrismSheet>

      {pasteOpen ? (
        <PasteImportModal
          visible
          kind="schedule"
          onClose={() => setPasteOpen(false)}
          onSubmit={(text) => {
            setPasteOpen(false);
            void runTextImportTask("schedule", text, {
              sourceLabel: "粘贴文本",
            });
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  subHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingTop: 8,
    paddingBottom: 10,
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  helpBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  methodRow: {
    marginTop: 14,
    flexDirection: "row",
    gap: 8,
  },
  methodCard: {
    flex: 1,
  },
  methodCardContent: {
    alignItems: "center",
    justifyContent: "center",
  },
  linkInputBox: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  linkInput: {
    flex: 1,
    paddingVertical: 2,
  },
});
