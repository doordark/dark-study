import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Backdrop } from "@/components/Backdrop";
import { PasteImportModal } from "@/components/PasteImportModal";
import {
  PrismButton,
  PrismCard,
  PrismListGroup,
  PrismRow,
  PrismSheet,
} from "@/components/prism";
import {
  runTextImportTask,
  startMediaImport,
  type ImportFrom,
} from "@/services/importRunner";
import type { TaskKind } from "@/store/useImportTask";
import { useStore } from "@/store/useStore";
import { rgba } from "@/theme/hct";
import {
  SurfaceScope,
  usePrismTheme,
  useScaledFont,
} from "@/theme/PrismThemeProvider";
import {
  AppCorner,
  PrismSpacing,
  getListInsets,
  resolveSurfaceColor,
} from "@/theme/prismTokens";
import { EDU_EXTRACT_SNIPPET } from "@/utils/eduAdapters";
import { GRADE_SEMESTERS, semesterLabel } from "@/utils/grades";

/** 统一导入方式行：相册识图 / 拍照识别 / 文档导入 / 粘贴文本，三个模块一致 */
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

  const largeTitleSize = useScaledFont(26);
  const subtitleSize = useScaledFont(12.5);
  const infoSize = useScaledFont(11.5);
  const cardTitleSize = useScaledFont(16);
  const cardDescSize = useScaledFont(11.5);
  const metaLabelSize = useScaledFont(11);
  const segmentTextSize = useScaledFont(11.5);

  const params = useLocalSearchParams<{ focus?: string }>();
  const focusTarget =
    params.focus === "periods" ||
    params.focus === "schedule" ||
    params.focus === "grades"
      ? params.focus
      : undefined;

  const gradeYears = useStore((s) => s.gradeYears);
  const activeGradeYearId = useStore((s) => s.activeGradeYearId);
  const activeGradeSemester = useStore((s) => s.activeGradeSemester);
  const setActiveGradeYear = useStore((s) => s.setActiveGradeYear);
  const setActiveGradeSemester = useStore((s) => s.setActiveGradeSemester);

  const [pasteKind, setPasteKind] = useState<TaskKind | null>(null);
  const [eduGuideOpen, setEduGuideOpen] = useState(false);
  const [snippetCopied, setSnippetCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [periodsY, setPeriodsY] = useState<number | null>(null);
  const [gradesY, setGradesY] = useState<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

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
      Alert.alert(
        "提示",
        "可长按下方脚本框全选复制，在电脑浏览器打开教务页面后粘贴到控制台运行",
      );
    }
  };

  useEffect(() => {
    if (focusTarget === "periods" && periodsY != null) {
      scrollRef.current?.scrollTo({
        y: Math.max(0, periodsY - 24),
        animated: true,
      });
    } else if (focusTarget === "grades" && gradesY != null) {
      scrollRef.current?.scrollTo({
        y: Math.max(0, gradesY - 24),
        animated: true,
      });
    }
  }, [focusTarget, periodsY, gradesY]);

  const currentYearName =
    gradeYears.find((y) => y.id === activeGradeYearId)?.name ??
    gradeYears[0]?.name ??
    "默认学年";

  const handlePick = (kind: TaskKind, from: ImportFrom) => {
    if (from === "paste") {
      setPasteKind(kind);
      return;
    }
    void startMediaImport(
      kind,
      from,
      kind === "grades"
        ? {
            yearId: activeGradeYearId,
            yearName: currentYearName,
            semester: activeGradeSemester,
          }
        : undefined,
    );
  };

  const blockSurface = resolveSurfaceColor(colorScheme, "block");

  return (
    <View style={styles.root}>
      <Backdrop>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={{
            paddingHorizontal: listInsets.margin,
            paddingTop: 10,
            paddingBottom: Math.max(insets.bottom, 24) + 16,
          }}
          showsVerticalScrollIndicator={false}
        >
          {/* 顶部导航操作栏 */}
          <Animated.View entering={FadeInDown.springify()} style={styles.headerBlock}>
            <View style={styles.topBar}>
              <PrismButton
                icon="chevron-back"
                variant="tonal"
                size="bar"
                accessibilityLabel="返回"
                onPress={() =>
                  router.canGoBack() ? router.back() : router.replace("/")
                }
              />
              <PrismButton
                label="直导指南"
                icon="school-outline"
                variant="tonal"
                size="section"
                accessibilityLabel="打开教务直导指南"
                onPress={() => setEduGuideOpen(true)}
              />
            </View>

            <Text
              style={{
                marginTop: 14,
                fontSize: largeTitleSize,
                fontWeight: "800",
                color: colorScheme.onSurface,
              }}
            >
              AI 智能导入
            </Text>
            <Text
              style={{
                marginTop: 4,
                fontSize: subtitleSize,
                lineHeight: Math.round(subtitleSize * 1.45),
                color: colorScheme.onSurfaceVariant,
              }}
            >
              上传课表 / 作息表 / 成绩单图片、表格或粘贴文字，确认修正后再入库
            </Text>

            <PrismCard
              radius={AppCorner.md}
              padding={12}
              style={{ marginTop: 12 }}
              contentStyle={styles.infoBannerContent}
            >
              <Ionicons
                name="information-circle"
                size={16}
                color={colorScheme.primary}
                style={{ marginTop: 1 }}
              />
              <Text
                style={{
                  flex: 1,
                  fontSize: infoSize,
                  lineHeight: Math.round(infoSize * 1.48),
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                全部模块均支持「相册（多选）/ 拍照 / 文档（pdf、xls、xlsx、csv、ics、html、json、txt）/ 粘贴文本（WakeUp、新正方、强智直导）」。联网且有 API Key 优先走 AI，断网或无 Key 自动切换本地离线识别
              </Text>
            </PrismCard>
          </Animated.View>

          {/* 课程表识别 */}
          <Animated.View entering={FadeInDown.delay(60).springify()}>
            <PrismCard
              radius={AppCorner.listGroup}
              padding={16}
              style={
                focusTarget === "schedule"
                  ? { borderWidth: 1.5, borderColor: colorScheme.primary }
                  : undefined
              }
            >
              <View style={styles.sectionHead}>
                <View
                  style={[
                    styles.iconBox,
                    { backgroundColor: rgba(colorScheme.primary, isDark ? 0.22 : 0.14) },
                  ]}
                >
                  <Ionicons name="images" size={18} color={colorScheme.primary} />
                </View>
                <View style={styles.sectionHeadText}>
                  <Text
                    style={{
                      fontSize: cardTitleSize,
                      fontWeight: "700",
                      color: colorScheme.onSurface,
                    }}
                  >
                    课程表识别
                  </Text>
                  <Text
                    style={{
                      marginTop: 2,
                      fontSize: cardDescSize,
                      lineHeight: Math.round(cardDescSize * 1.42),
                      color: colorScheme.onSurfaceVariant,
                    }}
                  >
                    支持教务截图、PDF / XLS / XLSX / ICS 日历、WakeUp 与正方·强智直导（默认保留当前作息）
                  </Text>
                </View>
              </View>

              <MethodRow onPick={(from) => handlePick("schedule", from)} />
            </PrismCard>
          </Animated.View>

          {/* 作息表识别 */}
          <Animated.View
            entering={FadeInDown.delay(120).springify()}
            onLayout={(e) => setPeriodsY(e.nativeEvent.layout.y)}
            style={{ marginTop: PrismSpacing.infoSectionSpacing }}
          >
            <PrismCard
              radius={AppCorner.listGroup}
              padding={16}
              style={
                focusTarget === "periods"
                  ? { borderWidth: 1.5, borderColor: colorScheme.tertiary }
                  : undefined
              }
            >
              <View style={styles.sectionHead}>
                <View
                  style={[
                    styles.iconBox,
                    { backgroundColor: rgba(colorScheme.tertiary, isDark ? 0.22 : 0.14) },
                  ]}
                >
                  <Ionicons name="time" size={18} color={colorScheme.tertiary} />
                </View>
                <View style={styles.sectionHeadText}>
                  <View style={styles.titlePillRow}>
                    <Text
                      style={{
                        fontSize: cardTitleSize,
                        fontWeight: "700",
                        color: colorScheme.onSurface,
                      }}
                    >
                      作息表识别
                    </Text>
                    {focusTarget === "periods" ? (
                      <View
                        style={[
                          styles.recommendPill,
                          { backgroundColor: colorScheme.tertiaryContainer },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 10,
                            fontWeight: "700",
                            color: colorScheme.onTertiaryContainer,
                          }}
                        >
                          推荐入口
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text
                    style={{
                      marginTop: 2,
                      fontSize: cardDescSize,
                      lineHeight: Math.round(cardDescSize * 1.42),
                      color: colorScheme.onSurfaceVariant,
                    }}
                  >
                    识别节次与起止时间，支持离线解析与预览逐行修正、删除误识别项
                  </Text>
                </View>
              </View>

              <MethodRow onPick={(from) => handlePick("periods", from)} />
            </PrismCard>
          </Animated.View>

          {/* 成绩识别 */}
          <Animated.View
            entering={FadeInDown.delay(180).springify()}
            onLayout={(e) => setGradesY(e.nativeEvent.layout.y)}
            style={{ marginTop: PrismSpacing.infoSectionSpacing }}
          >
            <PrismCard
              radius={AppCorner.listGroup}
              padding={16}
              style={
                focusTarget === "grades"
                  ? { borderWidth: 1.5, borderColor: colorScheme.primary }
                  : undefined
              }
            >
              <View style={styles.sectionHead}>
                <View
                  style={[
                    styles.iconBox,
                    { backgroundColor: rgba(colorScheme.primary, isDark ? 0.22 : 0.14) },
                  ]}
                >
                  <Ionicons name="scan" size={18} color={colorScheme.primary} />
                </View>
                <View style={styles.sectionHeadText}>
                  <Text
                    style={{
                      fontSize: cardTitleSize,
                      fontWeight: "700",
                      color: colorScheme.onSurface,
                    }}
                  >
                    成绩识别
                  </Text>
                  <Text
                    style={{
                      marginTop: 2,
                      fontSize: cardDescSize,
                      lineHeight: Math.round(cardDescSize * 1.42),
                      color: colorScheme.onSurfaceVariant,
                    }}
                  >
                    教务截图 / PDF 成绩单 / XLS·XLSX 表格 / 教务 JSON，自动匹配类型与防重
                  </Text>
                </View>
              </View>

              {/* 显式展示与快速切换成绩归属学年/默认学期 */}
              <PrismCard
                radius={AppCorner.md}
                padding={10}
                style={{ marginTop: 12 }}
                contentStyle={{ gap: 8 }}
              >
                <View style={styles.selectorRow}>
                  <Text
                    style={{
                      fontSize: metaLabelSize,
                      fontWeight: "600",
                      color: colorScheme.onSurfaceVariant,
                      marginRight: 8,
                    }}
                  >
                    归入学年
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 6 }}
                    style={{ flex: 1 }}
                  >
                    {gradeYears.map((y) => {
                      const on = y.id === activeGradeYearId;
                      return (
                        <PrismButton
                          key={y.id}
                          label={y.name}
                          size="compact"
                          variant={on ? "filled" : "tonal"}
                          onPress={() => setActiveGradeYear(y.id)}
                        />
                      );
                    })}
                  </ScrollView>
                </View>

                <View style={styles.selectorRow}>
                  <Text
                    style={{
                      fontSize: metaLabelSize,
                      fontWeight: "600",
                      color: colorScheme.onSurfaceVariant,
                      marginRight: 8,
                    }}
                  >
                    默认学期
                  </Text>
                  <View
                    style={[
                      styles.segmentContainer,
                      { backgroundColor: blockSurface },
                    ]}
                  >
                    <SurfaceScope level="block">
                      {GRADE_SEMESTERS.map((s) => {
                        const on = s.kind === activeGradeSemester;
                        return (
                          <PrismCard
                            key={s.kind}
                            radius={AppCorner.sm}
                            isSelected={on}
                            fillsSelection
                            haptic
                            onPress={() => setActiveGradeSemester(s.kind)}
                            style={styles.segmentItem}
                            contentStyle={styles.segmentItemContent}
                          >
                            <Text
                              numberOfLines={1}
                              style={{
                                fontSize: segmentTextSize,
                                fontWeight: "600",
                                color: on
                                  ? colorScheme.onPrimary
                                  : colorScheme.onSurfaceVariant,
                              }}
                            >
                              {s.label}
                            </Text>
                          </PrismCard>
                        );
                      })}
                    </SurfaceScope>
                  </View>
                </View>
              </PrismCard>

              <MethodRow onPick={(from) => handlePick("grades", from)} />
            </PrismCard>
          </Animated.View>

          {/* 教务系统 / WakeUp 快速直导说明（分组行入口 -> PrismSheet） */}
          <Animated.View
            entering={FadeInDown.delay(240).springify()}
            style={{ marginTop: PrismSpacing.infoSectionSpacing }}
          >
            <PrismListGroup
              header="教务直导与脚本"
              footer="纯只读脚本：仅读取当前页表格，不联网、不读取账号密码"
            >
              <PrismRow
                leading={
                  <View
                    style={[
                      styles.rowIconBox,
                      { backgroundColor: rgba(colorScheme.success, isDark ? 0.22 : 0.14) },
                    ]}
                  >
                    <Ionicons
                      name="school-outline"
                      size={17}
                      color={colorScheme.success}
                    />
                  </View>
                }
                title="教务系统 / WakeUp 快速直导说明"
                subtitle="支持 .pdf / .xls / .xlsx / .ics / WakeUp / 新正方 / 强智"
                chevron
                onPress={() => setEduGuideOpen(true)}
              />
            </PrismListGroup>
          </Animated.View>
        </ScrollView>
      </Backdrop>

      <PrismSheet
        visible={eduGuideOpen}
        onClose={() => setEduGuideOpen(false)}
        title="教务系统 / WakeUp 直导指南"
      >
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingBottom: 16,
            gap: 12,
          }}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.tagWrap}>
            {[
              ".pdf 成绩单/课表",
              ".xls / .xlsx",
              ".ics 日历",
              "WakeUp 导出",
              "新正方 JSON",
              "强智 / 青果 HTML",
            ].map((tag) => (
              <View
                key={tag}
                style={[
                  styles.formatTag,
                  { backgroundColor: colorScheme.successContainer },
                ]}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "600",
                    color: colorScheme.onSuccessContainer,
                  }}
                >
                  {tag}
                </Text>
              </View>
            ))}
          </View>

          <PrismListGroup header="使用步骤" atTop>
            <PrismRow
              title="1. 文档导入"
              subtitle="教务导出的 .pdf / .xls（含伪装 HTML、XML 及旧版二进制）/ .xlsx / .ics 直接点「文档导入」"
            />
            <PrismRow
              title="2. 粘贴文本直导"
              subtitle="WakeUp 5 行分享数据、新正方接口 JSON 或强智课表 HTML 直接点「粘贴文本」离线直导"
            />
            <PrismRow
              title="3. 电脑端一键提取"
              subtitle="浏览器打开正方 / 强智 / 青果页面后，按 F12 粘贴运行下方只读脚本，将复制结果粘回 App 即可"
            />
          </PrismListGroup>

          <PrismCard radius={AppCorner.md} padding={12}>
            <Text
              selectable
              numberOfLines={4}
              style={{
                fontFamily: Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }),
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
                  ? "复制脚本"
                  : "复制 / 发电脑"
            }
            onPress={() => {
              void handleCopyEduSnippet();
            }}
          />
        </ScrollView>
      </PrismSheet>

      {pasteKind ? (
        <PasteImportModal
          visible
          kind={pasteKind}
          subtitle={
            pasteKind === "grades"
              ? `将归入「${currentYearName} · ${semesterLabel(activeGradeSemester)}」（文本内若含学期会自动识别）`
              : undefined
          }
          onClose={() => setPasteKind(null)}
          onSubmit={(text) => {
            const target = pasteKind;
            setPasteKind(null);
            void runTextImportTask(target, text, {
              sourceLabel: "粘贴文本",
              ...(target === "grades"
                ? {
                    yearId: activeGradeYearId,
                    yearName: currentYearName,
                    semester: activeGradeSemester,
                  }
                : {}),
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
  headerBlock: {
    marginBottom: 18,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  infoBannerContent: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 13,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  rowIconBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  sectionHeadText: {
    marginLeft: 10,
    flex: 1,
  },
  titlePillRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  recommendPill: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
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
  selectorRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  segmentContainer: {
    flex: 1,
    flexDirection: "row",
    borderRadius: AppCorner.md,
    padding: 3,
    gap: 3,
  },
  segmentItem: {
    flex: 1,
  },
  segmentItemContent: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 6,
  },
  tagWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  formatTag: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
});
