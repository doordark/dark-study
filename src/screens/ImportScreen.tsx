import { PageHeader } from "@/components/PageHeader";
import { useSheetPresence } from "@/components/prism/PrismSheet";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Backdrop } from "@/components/Backdrop";
import { Collapse } from "@/components/Collapse";
import { PasteImportModal } from "@/components/PasteImportModal";
import {
  prismAlert,
  PrismButton,
  PrismCard,
  PrismTextField,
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
import { schoolPortalEntry } from "@/utils/eduPage";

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

  const cardTitleSize = useScaledFont(16);
  const inputSize = useScaledFont(13.5);

  const [pasteOpen, setPasteOpen] = useState(false);
  const pasteSheet = useSheetPresence(pasteOpen);
  const [schoolUrl, setSchoolUrl] = useState("");
  const [linkText, setLinkText] = useState("");
  const [linkOpen, setLinkOpen] = useState(false);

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

  const openSchoolPortal = () => {
    const entry = schoolPortalEntry(schoolUrl);
    if (!entry) {
      prismAlert("教务网址无效", "请从学校官网的教务处或服务大厅复制学生教务入口网址。");
      return;
    }
    const { url, httpFallback } = entry;
    if (Platform.OS === "web" && !url.startsWith("http://") && !httpFallback) {
      void Linking.openURL(url).catch(() => prismAlert("打开失败", "请在浏览器地址栏中打开学校教务网址。"));
      return;
    }
    router.push({
      pathname: "./edu-import",
      params: { url, ...(httpFallback ? { httpFallback } : {}) },
    });
  };

  return (
    <View style={styles.root}>
      <Backdrop>
        <PageHeader
          title="课表导入"
          onBack={() => router.canGoBack() ? router.back() : router.replace("/")}
        />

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
          <View>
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
          </View>

          <View
            style={{ marginTop: PrismSpacing.infoSectionSpacing }}
          >
            <PrismCard radius={AppCorner.listGroup} padding={16}>
              <View style={styles.sectionHead}>
                <View style={[styles.iconBox, { backgroundColor: rgba(colorScheme.primary, isDark ? 0.22 : 0.14) }]}>
                  <Ionicons name="school-outline" size={18} color={colorScheme.primary} />
                </View>
                <Text style={{ marginLeft: 10, fontSize: cardTitleSize, fontWeight: "700", color: colorScheme.onSurface }}>
                  学校教务导入
                </Text>
              </View>
              <Text style={{ marginTop: 12, fontSize: inputSize, color: colorScheme.onSurfaceVariant }}>
                从学校官网复制学生教务入口，正方、强智、青果等系统都从这里进入。
              </Text>
              <PrismTextField
                value={schoolUrl}
                onChangeText={setSchoolUrl}
                accessibilityLabel="学校教务网址"
                placeholder="粘贴学校教务网址"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                returnKeyType="go"
                onSubmitEditing={openSchoolPortal}
                style={{ marginTop: 14 }}
              />
              <PrismButton
                fullWidth
                label={Platform.OS === "web" ? "在浏览器打开教务" : "打开学校教务"}
                icon="open-outline"
                disabled={!schoolUrl.trim()}
                onPress={openSchoolPortal}
                style={{ marginTop: 12 }}
              />
              <Text style={{ marginTop: 10, fontSize: inputSize, color: colorScheme.onSurfaceVariant }}>
                {Platform.OS === "web"
                  ? "登录后打开个人课表，将导出的文件或课表截图带回这里导入。"
                  : "登录后打开个人课表，切到全学期，点「读取当前课表」。网页打不开时，也可导入教务导出的文件或截图。"}
              </Text>
            </PrismCard>
          </View>

          <View style={{ marginTop: PrismSpacing.infoSectionSpacing }}>
            <PrismButton
              fullWidth
              label="公开链接、ICS 或分享数据"
              icon={linkOpen ? "chevron-up" : "link-outline"}
              variant="tonal"
              onPress={() => setLinkOpen((open) => !open)}
            />
            <Collapse open={linkOpen}>
              <View>
                <PrismTextField
                  value={linkText}
                  onChangeText={setLinkText}
                  accessibilityLabel="公开链接或分享数据"
                  placeholder="粘贴公开课表、ICS 链接或 WakeUp 分享数据"
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="go"
                  onSubmitEditing={handleDirectLinkImport}
                  trailing={linkText ? (
                    <Pressable
                      onPress={() => setLinkText("")}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="清空导入内容"
                      style={styles.clearBtn}
                    >
                      <Ionicons name="close-circle" size={17} color={colorScheme.onSurfaceVariant} />
                    </Pressable>
                  ) : null}
                  style={{ marginTop: 14 }}
                />
                <PrismButton
                  fullWidth
                  label="读取导入内容"
                  icon="cloud-download-outline"
                  disabled={!linkText.trim()}
                  onPress={handleDirectLinkImport}
                  style={{ marginTop: 10 }}
                />
              </View>
            </Collapse>
          </View>
        </ScrollView>
      </Backdrop>

      {pasteSheet.present ? (
        <PasteImportModal
          visible={pasteOpen}
          onExited={pasteSheet.onExited}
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
  clearBtn: {
    paddingRight: 10,
    justifyContent: "center",
  },
});
