import { PageHeader } from "@/components/PageHeader";
import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useEffect, type ReactNode } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Backdrop } from "@/components/Backdrop";
import {
  getDockBottomClearance,
  PrismButton,
  PrismCard,
  PrismListGroup,
  PrismRow,
  PrismSwitch,
} from "@/components/prism";
import { useForegroundClock } from "@/hooks/useForegroundClock";
import {
  currentVersion,
  formatBytes,
  isAndroid,
  openInstallPermissionSettings,
} from "@/services/updater";
import { useSettings } from "@/store/useSettings";
import { useActiveSchedule, useStore } from "@/store/useStore";
import { useUpdateTask, watchNativeUpdate } from "@/store/useUpdateTask";
import { rgba } from "@/theme/hct";
import { usePrismGlassMode, usePrismNestedFill } from "@/components/prism/PrismLiquidGlass";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import {
  AppCorner,
  getListInsets,
} from "@/theme/prismTokens";
import {
  countDistinctCourses,
  countPeriodSlots,
  formatDateLabel,
  getDateInfo,
  getSemesterStatus,
  semesterEndForWeeks,
} from "@/utils/time";

const WEEKDAY_CHARS = ["", "一", "二", "三", "四", "五", "六", "日"];
const formatDotDate = (iso: string) => iso.replace(/-/g, ".");

export function useCardEnter(_delayMs = 0) {
  return undefined;
}

export function DateRow({
  label,
  hint,
  value,
  onPress,
}: {
  label: string;
  hint: string;
  value: string;
  onPress: () => void;
}) {
  return (
    <PrismRow
      title={label}
      subtitle={hint}
      value={value}
      chevron
      onPress={onPress}
    />
  );
}

export function ToggleRow({
  label,
  hint,
  value,
  onValueChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
}) {
  return (
    <PrismRow
      title={label}
      subtitle={hint}
      trailing={
        <PrismSwitch
          accessibilityLabel={label}
          value={value}
          onValueChange={onValueChange}
        />
      }
    />
  );
}

export function PrimaryBtn({
  label,
  onPress,
  loading = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
}) {
  return (
    <PrismButton
      label={label}
      onPress={onPress}
      loading={loading}
      disabled={disabled}
      fullWidth
      style={{ marginTop: 12 }}
    />
  );
}

export function SettingsCategoryFallback({
  label = "正在加载设置…",
}: {
  label?: string;
}) {
  const { colorScheme } = usePrismTheme();
  const labelSize = useScaledFont(13);

  return (
    <PrismCard radius={AppCorner.listGroup} padding={28}>
      <View style={styles.fallbackBox}>
        <ActivityIndicator size="small" color={colorScheme.primary} />
        <Text
          style={{
            marginTop: 10,
            fontSize: labelSize,
            color: colorScheme.onSurfaceVariant,
          }}
        >
          {label}
        </Text>
      </View>
    </PrismCard>
  );
}

/** 「检查更新」卡片：GitHub Releases 发现新版本 → 下载 APK → 调起安装器覆盖安装 */
export function UpdateCard() {
  const { colorScheme } = usePrismTheme();
  const phase = useUpdateTask((s) => s.phase);
  const info = useUpdateTask((s) => s.info);
  const progress = useUpdateTask((s) => s.progress);
  const message = useUpdateTask((s) => s.message);
  const check = useUpdateTask((s) => s.check);
  const download = useUpdateTask((s) => s.download);
  const cancelDownload = useUpdateTask((s) => s.cancelDownload);
  const discard = useUpdateTask((s) => s.discard);
  const install = useUpdateTask((s) => s.install);
  useEffect(watchNativeUpdate, []);

  const version = currentVersion();
  const bodySize = useScaledFont(13);
  const hintSize = useScaledFont(12);
  const titleSize = useScaledFont(16);
  const blockBg = usePrismNestedFill("block");
  const insetBg = usePrismNestedFill("inset");

  if (!isAndroid()) {
    return (
      <View style={styles.sectionGap}>
        <PrismListGroup header="应用更新">
          <PrismRow
            leading={
              <View
                style={[
                  styles.iconBadge,
                  { backgroundColor: rgba(colorScheme.primary, 0.14) },
                ]}
              >
                <Ionicons
                  name="cloud-download-outline"
                  size={18}
                  color={colorScheme.primary}
                />
              </View>
            }
            title="检查更新"
            subtitle={`当前版本 v${version} · 应用内更新仅支持 Android`}
          />
        </PrismListGroup>
      </View>
    );
  }

  return (
    <View style={styles.sectionGap}>
      <PrismListGroup header="应用更新">
        <View style={styles.updateCardInner}>
          <View style={styles.updateHeader}>
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: rgba(colorScheme.primary, 0.14) },
              ]}
            >
              <Ionicons
                name="cloud-download-outline"
                size={18}
                color={colorScheme.primary}
              />
            </View>
            <View style={styles.updateTitleCol}>
              <Text
                style={{
                  fontSize: titleSize,
                  fontWeight: "600",
                  color: colorScheme.onSurface,
                }}
              >
                检查更新
              </Text>
              <Text
                style={{
                  marginTop: 2,
                  fontSize: hintSize,
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                当前版本 v{version}
              </Text>
            </View>
          </View>

          {phase === "idle" ? (
            <View style={styles.updateBody}>
              <Text
                style={{
                  fontSize: hintSize,
                  lineHeight: Math.round(hintSize * 1.4),
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                自动择优选择最快线路检查与下载，覆盖安装后课程与设置数据自动保留
              </Text>
              <PrismButton label="检查更新" onPress={check} fullWidth />
            </View>
          ) : null}

          {phase === "checking" ? (
            <View style={[styles.statusBanner, { backgroundColor: blockBg }]}>
              <ActivityIndicator size="small" color={colorScheme.primary} />
              <Text
                style={{
                  marginLeft: 10,
                  fontSize: bodySize,
                  color: colorScheme.onSurface,
                }}
              >
                正在检查新版本…
              </Text>
            </View>
          ) : null}

          {phase === "upToDate" ? (
            <View
              style={[
                styles.statusBanner,
                { backgroundColor: colorScheme.successContainer },
              ]}
            >
              <Ionicons
                name="checkmark-circle"
                size={18}
                color={colorScheme.success}
              />
              <Text
                style={{
                  marginLeft: 8,
                  flex: 1,
                  fontSize: bodySize,
                  fontWeight: "600",
                  color: colorScheme.onSuccessContainer,
                }}
              >
                已是最新版本QwQ v{info?.version ?? version}
              </Text>
              <PrismButton
                label="再查一次"
                variant="text"
                size="compact"
                onPress={check}
              />
            </View>
          ) : null}

          {phase === "available" && info ? (
            <View style={styles.updateBody}>
              <View
                style={[styles.releaseBox, { backgroundColor: blockBg }]}
              >
                <View style={styles.releaseRow}>
                  <Ionicons
                    name="arrow-up-circle"
                    size={17}
                    color={colorScheme.primary}
                  />
                  <Text
                    style={{
                      marginLeft: 6,
                      flex: 1,
                      fontSize: bodySize,
                      fontWeight: "700",
                      color: colorScheme.onSurface,
                    }}
                  >
                    发现新版本 v{info.version}
                    {info.apkSize ? ` · ${formatBytes(info.apkSize)}` : ""}
                  </Text>
                </View>
                {info.publishedAt ? (
                  <Text
                    style={{
                      marginTop: 4,
                      fontSize: hintSize,
                      color: colorScheme.onSurfaceVariant,
                    }}
                  >
                    发布于 {formatDateLabel(info.publishedAt.slice(0, 10))}
                  </Text>
                ) : null}
                {info.notes ? (
                  <View
                    style={[
                      styles.notesBox,
                      {
                        backgroundColor: insetBg,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: hintSize,
                        lineHeight: Math.round(hintSize * 1.45),
                        color: colorScheme.onSurfaceVariant,
                      }}
                    >
                      {info.notes}
                    </Text>
                  </View>
                ) : null}
              </View>
              {message ? (
                <Text
                  style={{
                    fontSize: hintSize,
                    color: colorScheme.warning,
                  }}
                >
                  {message}
                </Text>
              ) : null}
              <PrismButton
                label={progress > 0
                  ? `继续下载（${Math.round(progress * 100)}%）`
                  : `下载更新${info.apkSize ? `（${formatBytes(info.apkSize)}）` : ""}`}
                onPress={download}
                fullWidth
              />
              <View style={styles.updateSecondaryRow}>
                <PrismButton
                  label="重新检查"
                  variant="text"
                  size="compact"
                  onPress={check}
                />
                {progress > 0 ? (
                  <PrismButton
                    label="放弃当前进度"
                    variant="text"
                    size="compact"
                    tintColor={colorScheme.onSurfaceVariant}
                    onPress={() => {
                      void discard();
                    }}
                  />
                ) : null}
              </View>
            </View>
          ) : null}

          {phase === "downloading" ? (
            <View style={styles.updateBody}>
              <View
                style={[
                  styles.progressTrack,
                  { backgroundColor: rgba(colorScheme.primary, 0.16) },
                ]}
              >
                <View
                  style={[
                    styles.progressFill,
                    {
                      backgroundColor: colorScheme.primary,
                      width: `${Math.max(2, Math.round(progress * 100))}%`,
                    },
                  ]}
                />
              </View>
              <View style={styles.downloadMetaRow}>
                <Text
                  style={{
                    fontSize: hintSize,
                    color: colorScheme.onSurfaceVariant,
                  }}
                >
                  下载中 {Math.round(progress * 100)}%
                </Text>
                <PrismButton
                  label="取消"
                  variant="destructive"
                  size="compact"
                  onPress={cancelDownload}
                />
              </View>
            </View>
          ) : null}

          {phase === "verifying" || phase === "installing" ? (
            <View style={[styles.statusBanner, { backgroundColor: blockBg }]}>
              <ActivityIndicator size="small" color={colorScheme.primary} />
              <Text
                accessibilityLiveRegion="polite"
                style={{ marginLeft: 10, flex: 1, fontSize: bodySize, color: colorScheme.onSurface }}
              >
                {phase === "verifying" ? "正在校验安装包…" : "正在准备安装…"}
              </Text>
              {phase === "verifying" ? (
                <PrismButton label="取消" variant="destructive" size="compact" onPress={cancelDownload} />
              ) : null}
            </View>
          ) : null}

          {phase === "downloaded" ? (
            <View style={styles.updateBody}>
              <View
                style={[
                  styles.statusBanner,
                  { backgroundColor: colorScheme.successContainer },
                ]}
              >
                <Ionicons
                  name="checkmark-circle"
                  size={18}
                  color={colorScheme.success}
                />
                <Text
                  style={{
                    marginLeft: 8,
                    flex: 1,
                    fontSize: bodySize,
                    fontWeight: "600",
                    color: colorScheme.onSuccessContainer,
                  }}
                >
                  安装包准备就绪！{info?.version ? `（v${info.version}）` : ""}
                </Text>
              </View>
              <PrismButton label="立即安装" onPress={install} fullWidth />
              <View style={styles.updateSecondaryRow}>
                <PrismButton
                  label="重新检查"
                  variant="text"
                  size="compact"
                  onPress={check}
                />
                <PrismButton
                  label="清除安装包"
                  variant="text"
                  size="compact"
                  tintColor={colorScheme.onSurfaceVariant}
                  onPress={() => {
                    void discard();
                  }}
                />
              </View>
              <Text
                style={{
                  fontSize: hintSize,
                  lineHeight: Math.round(hintSize * 1.4),
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                覆盖安装不会丢失数据；如无反应，请先在
                <Text
                  style={{ color: colorScheme.primary, fontWeight: "600" }}
                  onPress={() => {
                    openInstallPermissionSettings().catch(() => {});
                  }}
                >
                  系统设置
                </Text>
                中允许本应用「安装未知应用」
              </Text>
            </View>
          ) : null}

          {phase === "error" ? (
            <View style={styles.updateBody}>
              <View
                style={[
                  styles.statusBanner,
                  { backgroundColor: colorScheme.errorContainer },
                ]}
              >
                <Text
                  style={{
                    fontSize: bodySize,
                    color: colorScheme.onErrorContainer,
                  }}
                >
                  {message || "检查更新失败，请检查网络后重试QAQ"}
                </Text>
              </View>
              <PrismButton label="重试" onPress={check} fullWidth />
            </View>
          ) : null}
        </View>
      </PrismListGroup>
    </View>
  );
}

function OverviewStat({
  label,
  value,
  unit,
}: {
  label: string;
  value: string;
  unit: string;
}) {
  const { colorScheme } = usePrismTheme();
  const valueSize = useScaledFont(18);
  const unitSize = useScaledFont(11);
  const labelSize = useScaledFont(11);

  return (
    <View style={styles.statCol}>
      <Text
        style={{
          fontSize: valueSize,
          fontWeight: "800",
          color: colorScheme.onSurface,
        }}
      >
        {value}
        <Text
          style={{
            fontSize: unitSize,
            fontWeight: "600",
            color: colorScheme.onSurfaceVariant,
          }}
        >
          {unit}
        </Text>
      </Text>
      <Text
        style={{
          marginTop: 2,
          fontSize: labelSize,
          color: colorScheme.onSurfaceVariant,
        }}
      >
        {label}
      </Text>
    </View>
  );
}

/** 顶部概览：统一使用 getSemesterStatus 与去重门数/真实节数 */
export function SettingsOverview() {
  const { colorScheme, minimalMode } = usePrismTheme();
  const blockBg = usePrismNestedFill("block");
  const useGlass = usePrismGlassMode() !== "none" || Boolean(minimalMode);
  const schedule = useActiveSchedule();
  const grades = useStore((s) => s.grades);
  const now = useForegroundClock();
  const info = getDateInfo(schedule.startDate, now);
  const status = getSemesterStatus(schedule, now);
  const distinctCourseCount = countDistinctCourses(schedule.courses);
  const todayList =
    status.phase === "active"
      ? schedule.courses.filter(
          (course) =>
            course.weekday === info.weekday &&
            course.weeks.includes(status.clampedWeek),
        )
      : [];
  const todayPeriods = countPeriodSlots(todayList);
  const progress =
    status.phase === "before"
      ? 0
      : status.phase === "after"
        ? 1
        : Math.min(1, status.clampedWeek / status.totalWeeks);

  const endDateIso =
    schedule.endDate || semesterEndForWeeks(schedule.startDate, status.totalWeeks);
  const dateRangeLabel = `${formatDotDate(schedule.startDate)} – ${formatDotDate(endDateIso)}`;
  const todayWithWeekday = `${info.dateLabel} 周${WEEKDAY_CHARS[info.weekday] ?? ""}`;

  const rightTitle =
    status.phase === "before"
      ? `未开学 · 共 ${status.totalWeeks} 周`
      : status.phase === "after"
        ? `已放假 · 共 ${status.totalWeeks} 周`
        : `第 ${status.clampedWeek} / ${status.totalWeeks} 周`;

  const nameSize = useScaledFont(22);
  const subSize = useScaledFont(12);
  const weekSize = useScaledFont(17);

  return (
    <View>
      <PrismCard radius={AppCorner.listGroup} padding={18}>
        <View style={styles.overviewTopRow}>
          <View style={styles.overviewLeft}>
            <Text
              numberOfLines={2}
              style={{
                fontSize: nameSize,
                fontWeight: "800",
                color: colorScheme.onSurface,
              }}
            >
              {schedule.name}
            </Text>
            <Text
              style={{
                marginTop: 5,
                fontSize: subSize,
                color: colorScheme.onSurfaceVariant,
              }}
            >
              {dateRangeLabel}
            </Text>
            {status.phase === "before" ? (
              <Text
                style={{
                  marginTop: 2,
                  fontSize: subSize,
                  color: colorScheme.primary,
                  fontWeight: "600",
                }}
              >
                距开学还有 {status.daysUntilStart} 天
              </Text>
            ) : null}
          </View>
          <View style={styles.overviewRight}>
            <Text
              style={{
                fontSize: weekSize,
                fontWeight: "800",
                color: colorScheme.onSurface,
              }}
            >
              {rightTitle}
            </Text>
            <Text
              style={{
                marginTop: 5,
                fontSize: subSize,
                color: colorScheme.onSurfaceVariant,
              }}
            >
              {todayWithWeekday}
            </Text>
          </View>
        </View>

        <View style={styles.overviewProgressRow}>
          <View
            style={[
              styles.progressTrack,
              styles.progressFlex,
              { backgroundColor: rgba(colorScheme.primary, 0.14) },
            ]}
          >
            <View
              style={[
                styles.progressFill,
                {
                  backgroundColor: colorScheme.primary,
                  width: `${progress * 100}%`,
                },
              ]}
            />
          </View>
          <Text
            style={{
              marginLeft: 10,
              fontSize: subSize,
              fontWeight: "600",
              color: colorScheme.onSurfaceVariant,
            }}
          >
            {Math.round(progress * 100)}%
          </Text>
        </View>

        <View
          style={[
            styles.statsStrip,
            {
              backgroundColor: useGlass
                ? rgba(colorScheme.primary, 0.08)
                : blockBg,
              borderRadius: AppCorner.md,
            },
          ]}
        >
          <OverviewStat
            label="课程"
            value={String(distinctCourseCount)}
            unit=" 门"
          />
          <View
            style={[styles.statDivider, { backgroundColor: colorScheme.divider }]}
          />
          <OverviewStat
            label="今日"
            value={String(todayPeriods)}
            unit=" 节"
          />
          <View
            style={[styles.statDivider, { backgroundColor: colorScheme.divider }]}
          />
          <OverviewStat
            label="成绩"
            value={String(grades.length)}
            unit=" 条"
          />
        </View>
      </PrismCard>
    </View>
  );
}

export function SettingsPage({
  title,
  children,
  onBack,
  showBack,
  bottomClearance,
  omitBackdrop = false,
}: {
  title: string;
  children: ReactNode;
  onBack?: () => void;
  showBack?: boolean;
  bottomClearance?: number;
  omitBackdrop?: boolean;
}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const floatingNavBar = useSettings((s) => s.floatingNavBar);
  const listInsets = getListInsets(width);
  const resolvedClearance =
    bottomClearance ?? getDockBottomClearance(floatingNavBar, insets.bottom);
  const hasBack = showBack ?? Boolean(onBack);

  const ScreenBackground = omitBackdrop ? View : Backdrop;

  return (
    <ScreenBackground style={{ flex: 1 }}>
      <PageHeader title={title} large={!hasBack} onBack={hasBack ? onBack : undefined} />

      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: listInsets.margin,
          paddingTop: 6,
          paddingBottom: resolvedClearance,
        }}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  sectionGap: {
    marginTop: 14,
  },
  fallbackBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  updateCardInner: {
    padding: 16,
  },
  updateHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },
  updateTitleCol: {
    flex: 1,
  },
  updateBody: {
    gap: 12,
  },
  statusBanner: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
  },
  releaseBox: {
    padding: 14,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
  },
  releaseRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  notesBox: {
    marginTop: 8,
    padding: 10,
    borderRadius: 12,
    borderCurve: "continuous",
  },
  progressTrack: {
    height: 6,
    borderRadius: AppCorner.full,
    overflow: "hidden",
  },
  progressFlex: {
    flex: 1,
  },
  progressFill: {
    height: "100%",
    borderRadius: AppCorner.full,
  },
  downloadMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  updateSecondaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
  },
  overviewTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  overviewLeft: {
    flex: 1,
  },
  overviewRight: {
    alignItems: "flex-end",
  },
  overviewProgressRow: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
  },
  statsStrip: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
  },
  statCol: {
    flex: 1,
    alignItems: "center",
  },
  statDivider: {
    width: StyleSheet.hairlineWidth,
    height: 26,
  },
});
