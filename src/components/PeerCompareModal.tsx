import { UNIFIED_SHEET_HEIGHT_RATIO } from "@/components/prism/PrismSheet";
import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Svg, { Rect } from "react-native-svg";

import {
  PrismButton,
  PrismCard,
  PrismChip,
  PrismSegmentedControl,
  PrismSheet,
  usePrismNestedFill,
} from "@/components/prism";
import { coursePalette, WEEKDAY_LABELS } from "@/constants/palette";
import { usePeerSchedules } from "@/store/usePeerSchedules";
import { rgba } from "@/theme/hct";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import type { Schedule } from "@/types";
import {
  selectHaptic,
  successHaptic,
  tapHaptic,
  warnHaptic,
} from "@/utils/haptics";
import { generateQrMatrix, type QrMatrix } from "@/utils/qrMatrix";
import {
  buildCompactQrSummary,
  computeCommonFreeSlots,
  encodeScheduleShareCode,
  slotCellKey,
  type CommonFreeSlotCell,
  type SharedPeerSchedule,
} from "@/utils/scheduleShare";

export interface PeerCompareModalProps {
  visible: boolean;
  onExited?: () => void;
  onClose: () => void;
  schedule: Schedule;
  currentWeek: number;
  isDark?: boolean;
}

type ModalTab = "radar" | "share";

interface QrRunRect {
  key: string;
  x: number;
  y: number;
  w: number;
}

const QR_QUIET_ZONE = 4;
const QR_DISPLAY_SIZE = 204;

function buildQrRunRects(matrix: QrMatrix): QrRunRect[] {
  const rects: QrRunRect[] = [];
  for (let r = 0; r < matrix.size; r++) {
    const row = matrix.modules[r];
    let c = 0;
    while (c < matrix.size) {
      if (!row[c]) {
        c++;
        continue;
      }
      const start = c;
      while (c < matrix.size && row[c]) c++;
      rects.push({
        key: `${r}-${start}`,
        x: QR_QUIET_ZONE + start,
        y: QR_QUIET_ZONE + r,
        w: c - start,
      });
    }
  }
  return rects;
}

function QrCodeSvg({ matrix }: { matrix: QrMatrix }) {
  const viewSize = matrix.size + QR_QUIET_ZONE * 2;
  const rects = useMemo(() => buildQrRunRects(matrix), [matrix]);

  return (
    <View style={styles.qrFrame}>
      <Svg
        width={QR_DISPLAY_SIZE}
        height={QR_DISPLAY_SIZE}
        viewBox={`0 0 ${viewSize} ${viewSize}`}
      >
        <Rect x={0} y={0} width={viewSize} height={viewSize} fill="#FFFFFF" />
        {rects.map((item) => (
          <Rect
            key={item.key}
            x={item.x}
            y={item.y}
            width={item.w + 0.03}
            height={1.04}
            fill="#0F172A"
          />
        ))}
      </Svg>
    </View>
  );
}

export function PeerCompareModal({
  visible,
  onExited,
  onClose,
  schedule,
  currentWeek,
}: PeerCompareModalProps) {
  return (
    <PrismSheet
      fillHeight
      visible={visible}
      onExited={onExited}
      onClose={onClose}
      title="好友课表 · 空课雷达"
      maxHeightRatio={UNIFIED_SHEET_HEIGHT_RATIO}
    >
      <PeerCompareModalBody schedule={schedule} currentWeek={currentWeek} />
    </PrismSheet>
  );
}

function PeerCompareModalBody({
  schedule,
  currentWeek,
}: Pick<PeerCompareModalProps, "schedule" | "currentWeek">) {
  const { isDark, colorScheme } = usePrismTheme();
  const blockSurface = usePrismNestedFill("block");
  const insetSurface = usePrismNestedFill("inset");

  const totalWeeks = Math.max(1, schedule.totalWeeks || 18);
  const peers = usePeerSchedules((s) => s.peers);
  const importPeerFromCode = usePeerSchedules((s) => s.importPeerFromCode);
  const removePeer = usePeerSchedules((s) => s.removePeer);
  const togglePeerActive = usePeerSchedules((s) => s.togglePeerActive);
  const renamePeer = usePeerSchedules((s) => s.renamePeer);

  const [tab, setTab] = useState<ModalTab>("radar");
  const [selectedWeek, setSelectedWeek] = useState(() =>
    Math.min(totalWeeks, Math.max(1, currentWeek || 1)),
  );
  const [includeWeekend, setIncludeWeekend] = useState(false);
  const [showImportForm, setShowImportForm] = useState(() => peers.length === 0);
  const [codeInput, setCodeInput] = useState("");
  const [nicknameInput, setNicknameInput] = useState("");
  const [importError, setImportError] = useState("");
  const [importSuccess, setImportSuccess] = useState("");
  const [editingPeerId, setEditingPeerId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [selectedCellKey, setSelectedCellKey] = useState<string | null>(null);
  const [myShareNickname, setMyShareNickname] = useState("");
  const [shareFeedback, setShareFeedback] = useState("");

  const radar = useMemo(
    () =>
      computeCommonFreeSlots(schedule, peers, selectedWeek, {
        includeWeekend,
      }),
    [schedule, peers, selectedWeek, includeWeekend],
  );

  const selectedCell: CommonFreeSlotCell | null = useMemo(() => {
    if (selectedCellKey && radar.cellMap[selectedCellKey]) {
      return radar.cellMap[selectedCellKey];
    }
    return null;
  }, [selectedCellKey, radar.cellMap]);

  const fullShareCode = useMemo(
    () =>
      encodeScheduleShareCode(schedule, myShareNickname.trim() || undefined),
    [schedule, myShareNickname],
  );

  const qrPayload = useMemo(
    () =>
      buildCompactQrSummary(
        schedule,
        selectedWeek,
        myShareNickname.trim() || undefined,
      ),
    [schedule, selectedWeek, myShareNickname],
  );

  const qrMatrix = useMemo(() => generateQrMatrix(qrPayload), [qrPayload]);
  const qrIsFullSemester = qrPayload === fullShareCode;

  const activePeers = useMemo(() => peers.filter((p) => p.active), [peers]);
  const hasStartDateMismatch = useMemo(
    () =>
      activePeers.some(
        (p) =>
          p.startDate && schedule.startDate && p.startDate !== schedule.startDate,
      ),
    [activePeers, schedule.startDate],
  );

  const handleImport = () => {
    setImportError("");
    setImportSuccess("");
    try {
      const added = importPeerFromCode(codeInput, nicknameInput);
      successHaptic();
      setCodeInput("");
      setNicknameInput("");
      setShowImportForm(false);
      setImportSuccess(
        `已导入「${added.nickname}」的课表（${added.courses.length} 条排课）`,
      );
    } catch (error) {
      warnHaptic();
      setImportError(
        error instanceof Error ? error.message : "口令解析失败，请检查后重试",
      );
    }
  };

  const handleStartRename = (peer: SharedPeerSchedule) => {
    tapHaptic();
    setEditingPeerId(peer.id);
    setEditingName(peer.nickname);
  };

  const handleCommitRename = () => {
    if (editingPeerId && editingName.trim()) {
      selectHaptic();
      renamePeer(editingPeerId, editingName);
    }
    setEditingPeerId(null);
    setEditingName("");
  };

  const handleShareCode = async () => {
    tapHaptic();
    setShareFeedback("");
    const nickLabel = myShareNickname.trim()
      ? `${myShareNickname.trim()}的`
      : "我的";
    const message = `这是${nickLabel} Dark Study 课表（${schedule.name}），复制整段到 Dark Study「空课对比」粘贴即可对比共同空课：\n${fullShareCode}`;
    try {
      await Share.share({
        title: `${schedule.name} 课表口令`,
        message,
      });
      setShareFeedback("已调起系统分享面板，可发送给微信 / QQ 好友");
    } catch {
      warnHaptic();
      setShareFeedback("未能打开系统分享，长按上方口令即可手动复制");
    }
  };

  const stepWeek = (delta: number) => {
    const next = Math.min(totalWeeks, Math.max(1, selectedWeek + delta));
    if (next !== selectedWeek) {
      selectHaptic();
      setSelectedWeek(next);
      setSelectedCellKey(null);
    }
  };

  const renderCellTone = (cell: CommonFreeSlotCell) => {
    const busyPeople = cell.totalPeople - cell.freeCount;
    if (cell.allFree) {
      return {
        bg: colorScheme.successContainer,
        border: rgba(colorScheme.success, 0.42),
        text: colorScheme.onSuccessContainer,
        shortLabel: "空",
      };
    }
    if (cell.totalPeople > 1 && busyPeople === 1) {
      return {
        bg: colorScheme.warningContainer,
        border: rgba(colorScheme.warning, 0.42),
        text: colorScheme.onWarningContainer,
        shortLabel: "1忙",
      };
    }
    return {
      bg: colorScheme.errorContainer,
      border: rgba(colorScheme.destructive, 0.4),
      text: colorScheme.onErrorContainer,
      shortLabel: busyPeople >= cell.totalPeople ? "全忙" : `${busyPeople}忙`,
    };
  };

  return (
    <View style={styles.root}>
      <Text
        numberOfLines={1}
        style={[styles.topSubtitle, { color: colorScheme.onSurfaceVariant }]}
      >
        {schedule.name} ·{" "}
        {activePeers.length > 0
          ? `共 ${radar.totalPeople} 人参与第 ${selectedWeek} 周比对`
          : "导入好友 DS1 口令，一键找出共同空课"}
      </Text>

      <PrismSegmentedControl
        role="tab"
        size="sm"
        value={tab}
        onChange={setTab}
        style={styles.tabSegment}
        options={[
          { key: "radar" as ModalTab, label: "多人空课雷达", icon: "people-outline" },
          { key: "share" as ModalTab, label: "分享我的课表", icon: "qr-code-outline" },
        ]}
      />

      {tab === "radar" ? (
        <ScrollView
          style={styles.scrollBody}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
          <PrismCard radius={AppCorner.listGroup} padding={14}>
            <View style={styles.cardHeaderRow}>
              <Text
                style={[styles.sectionTitle, { color: colorScheme.onSurface }]}
              >
                比对成员（点击切换参与）
              </Text>
              <PrismChip
                label={showImportForm ? "收起导入" : "导入好友口令"}
                icon={showImportForm ? "chevron-up" : "add"}
                size="sm"
                selected={showImportForm}
                onPress={() => {
                  tapHaptic();
                  setShowImportForm((v) => !v);
                  setImportError("");
                }}
              />
            </View>

            <View style={styles.peersWrap}>
              <View
                style={[
                  styles.selfChip,
                  {
                    backgroundColor: colorScheme.primaryContainer,
                    borderColor: rgba(colorScheme.primary, 0.45),
                  },
                ]}
              >
                <View
                  style={[
                    styles.peerDot,
                    { backgroundColor: colorScheme.primary },
                  ]}
                />
                <Text
                  style={[
                    styles.peerChipText,
                    { color: colorScheme.onPrimaryContainer },
                  ]}
                >
                  我（本人）
                </Text>
              </View>

              {peers.map((peer) => {
                const palette =
                  coursePalette[peer.color] ?? coursePalette.violet;
                return (
                  <View
                    key={peer.id}
                    style={[
                      styles.peerChipShell,
                      {
                        backgroundColor: peer.active
                          ? blockSurface
                          : insetSurface,
                        borderColor: peer.active
                          ? palette.solid
                          : colorScheme.outlineVariant,
                        opacity: peer.active ? 1 : 0.55,
                      },
                    ]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        selectHaptic();
                        togglePeerActive(peer.id);
                      }}
                      style={styles.peerTapArea}
                    >
                      <View
                        style={[
                          styles.peerDot,
                          { backgroundColor: palette.solid },
                        ]}
                      />
                      <Text
                        style={[
                          styles.peerChipText,
                          { color: colorScheme.onSurface },
                        ]}
                      >
                        {peer.nickname}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`重命名 ${peer.nickname}`}
                      onPress={() => handleStartRename(peer)}
                      style={styles.peerIconBtn}
                    >
                      <Ionicons
                        name="pencil-outline"
                        size={11}
                        color={colorScheme.onSurfaceVariant}
                      />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`删除 ${peer.nickname}`}
                      onPress={() => {
                        tapHaptic();
                        if (editingPeerId === peer.id) {
                          setEditingPeerId(null);
                        }
                        removePeer(peer.id);
                      }}
                      style={styles.peerIconBtn}
                    >
                      <Ionicons
                        name="close-circle"
                        size={14}
                        color={colorScheme.onSurfaceVariant}
                      />
                    </Pressable>
                  </View>
                );
              })}
            </View>

            {editingPeerId ? (
              <View style={styles.renameRow}>
                <TextInput
                  value={editingName}
                  onChangeText={setEditingName}
                  placeholder="输入新昵称…"
                  placeholderTextColor={colorScheme.onSurfaceVariant}
                  maxLength={24}
                  returnKeyType="done"
                  onSubmitEditing={handleCommitRename}
                  style={[
                    styles.renameInput,
                    {
                      backgroundColor: insetSurface,
                      color: colorScheme.onSurface,
                    },
                  ]}
                />
                <PrismButton
                  label="保存"
                  variant="filled"
                  size="compact"
                  onPress={handleCommitRename}
                />
                <PrismButton
                  label="取消"
                  variant="tonal"
                  size="compact"
                  onPress={() => setEditingPeerId(null)}
                />
              </View>
            ) : null}

            {showImportForm ? (
              <View style={styles.importForm}>
                <TextInput
                  value={nicknameInput}
                  onChangeText={setNicknameInput}
                  placeholder="好友昵称（可选，如：对象 / 室友A）"
                  placeholderTextColor={colorScheme.onSurfaceVariant}
                  maxLength={24}
                  style={[
                    styles.textInput,
                    {
                      backgroundColor: insetSurface,
                      color: colorScheme.onSurface,
                    },
                  ]}
                />
                <TextInput
                  value={codeInput}
                  onChangeText={(v) => {
                    setCodeInput(v);
                    if (importError) setImportError("");
                  }}
                  placeholder="粘贴好友发来的 DS1:... 课表口令（可直接粘贴整段微信/QQ消息）"
                  placeholderTextColor={colorScheme.onSurfaceVariant}
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                  style={[
                    styles.textInput,
                    styles.codeTextArea,
                    {
                      backgroundColor: insetSurface,
                      color: colorScheme.onSurface,
                    },
                  ]}
                />
                <PrismButton
                  label="解析口令并加入空课比对"
                  icon="sparkles-outline"
                  variant="filled"
                  size="section"
                  fullWidth
                  onPress={handleImport}
                />
              </View>
            ) : null}

            {importError ? (
              <Text
                style={[styles.feedbackText, { color: colorScheme.destructive }]}
              >
                {importError}
              </Text>
            ) : null}
            {importSuccess ? (
              <Text
                style={[styles.feedbackText, { color: colorScheme.success }]}
              >
                {importSuccess}
              </Text>
            ) : null}
            {hasStartDateMismatch ? (
              <Text
                style={[styles.mismatchHint, { color: colorScheme.warning }]}
              >
                提示：部分好友课表的开学日期与你的课表不同，当前按同一教学周序号（第{" "}
                {selectedWeek} 周）对齐。
              </Text>
            ) : null}
          </PrismCard>

          <View style={styles.weekBarRow}>
            <PrismCard
              radius={AppCorner.md}
              padding={8}
              style={styles.flexOne}
              contentStyle={styles.weekBarInner}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="上一周"
                disabled={selectedWeek <= 1}
                onPress={() => stepWeek(-1)}
                style={[
                  styles.weekStepBtn,
                  { backgroundColor: insetSurface },
                  selectedWeek <= 1 ? styles.dimmed : null,
                ]}
              >
                <Ionicons
                  name="chevron-back"
                  size={15}
                  color={colorScheme.onSurfaceVariant}
                />
              </Pressable>

              <View style={styles.weekCenterRow}>
                <Text
                  style={[styles.weekTitle, { color: colorScheme.onSurface }]}
                >
                  第 {selectedWeek} 周
                </Text>
                {selectedWeek !== currentWeek ? (
                  <PrismChip
                    label="回本周"
                    size="sm"
                    selected
                    onPress={() => {
                      selectHaptic();
                      setSelectedWeek(
                        Math.min(totalWeeks, Math.max(1, currentWeek || 1)),
                      );
                      setSelectedCellKey(null);
                    }}
                  />
                ) : null}
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="下一周"
                disabled={selectedWeek >= totalWeeks}
                onPress={() => stepWeek(1)}
                style={[
                  styles.weekStepBtn,
                  { backgroundColor: insetSurface },
                  selectedWeek >= totalWeeks ? styles.dimmed : null,
                ]}
              >
                <Ionicons
                  name="chevron-forward"
                  size={15}
                  color={colorScheme.onSurfaceVariant}
                />
              </Pressable>
            </PrismCard>

            <PrismChip
              label={includeWeekend ? "含周末" : "周一至五"}
              icon={includeWeekend ? "calendar" : "calendar-outline"}
              size="md"
              selected={includeWeekend}
              onPress={() => {
                selectHaptic();
                setIncludeWeekend((v) => !v);
              }}
            />
          </View>

          <PrismCard
            radius={AppCorner.listGroup}
            padding={14}
            fill={rgba(colorScheme.success, isDark ? 0.16 : 0.1)}
          >
            <View style={styles.cardHeaderRow}>
              <View style={styles.inlineIconRow}>
                <Ionicons
                  name="flash-outline"
                  size={15}
                  color={colorScheme.success}
                />
                <Text
                  style={[styles.recTitle, { color: colorScheme.success }]}
                >
                  本周全体共同空课推荐时段
                </Text>
              </View>
              <Text style={[styles.recCount, { color: colorScheme.success }]}>
                {radar.allFreeSlotCount}/{radar.totalSlotCount} 节全空
              </Text>
            </View>

            {radar.recommendedBlocks.length === 0 ? (
              <Text
                style={[
                  styles.recEmpty,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                第 {selectedWeek} 周暂无全员同时空课的时段，可切换周次或取消勾选部分好友查看。
              </Text>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.recScroll}
                contentContainerStyle={styles.recScrollContent}
              >
                {radar.recommendedBlocks.slice(0, 6).map((block) => {
                  const targetKey = slotCellKey(
                    block.weekday,
                    block.startPeriod,
                  );
                  return (
                    <Pressable
                      key={`${block.weekday}-${block.startPeriod}-${block.endPeriod}`}
                      accessibilityRole="button"
                      onPress={() => {
                        selectHaptic();
                        setSelectedCellKey(targetKey);
                      }}
                      style={[
                        styles.recBlockCard,
                        {
                          backgroundColor: blockSurface,
                          borderColor: rgba(colorScheme.success, 0.36),
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.recBlockTitle,
                          { color: colorScheme.onSurface },
                        ]}
                      >
                        {block.dayLabel} {block.startTime}–{block.endTime}
                      </Text>
                      <Text
                        style={[
                          styles.recBlockSub,
                          { color: colorScheme.success },
                        ]}
                      >
                        第{block.startPeriod}
                        {block.endPeriod !== block.startPeriod
                          ? `–${block.endPeriod}`
                          : ""}
                        节 · 连空 {block.periodCount} 节 · 全员有空
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </PrismCard>

          <PrismCard radius={AppCorner.listGroup} padding={14}>
            <View style={styles.matrixHeaderRow}>
              <Text
                style={[styles.sectionTitle, { color: colorScheme.onSurface }]}
              >
                空课热力矩阵
              </Text>
              <View style={styles.legendRow}>
                {[
                  {
                    label: "全员空",
                    bg: colorScheme.successContainer,
                    border: rgba(colorScheme.success, 0.42),
                  },
                  {
                    label: "部分忙",
                    bg: colorScheme.warningContainer,
                    border: rgba(colorScheme.warning, 0.42),
                  },
                  {
                    label: "多人忙",
                    bg: colorScheme.errorContainer,
                    border: rgba(colorScheme.destructive, 0.4),
                  },
                ].map((item) => (
                  <View key={item.label} style={styles.legendItem}>
                    <View
                      style={[
                        styles.legendBox,
                        { backgroundColor: item.bg, borderColor: item.border },
                      ]}
                    />
                    <Text
                      style={[
                        styles.legendText,
                        { color: colorScheme.onSurfaceVariant },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </View>
                ))}
              </View>
            </View>

            {radar.periods.length === 0 ? (
              <Text
                style={[
                  styles.emptyMatrixText,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                当前课表尚未配置作息节次
              </Text>
            ) : (
              <View style={styles.matrixGrid}>
                <View style={styles.matrixRow}>
                  <View style={styles.periodAxisCell}>
                    <Text
                      style={[
                        styles.matrixAxisHead,
                        { color: colorScheme.onSurfaceVariant },
                      ]}
                    >
                      节次
                    </Text>
                  </View>
                  {radar.weekdays.map((day) => (
                    <View key={day} style={styles.dayHeadCell}>
                      <Text
                        style={[
                          styles.dayHeadText,
                          { color: colorScheme.onSurfaceVariant },
                        ]}
                      >
                        {(WEEKDAY_LABELS[day - 1] ?? `周${day}`).replace("周", "")}
                      </Text>
                    </View>
                  ))}
                </View>

                {radar.periods.map((period) => (
                  <View key={period.index} style={styles.matrixRow}>
                    <View style={styles.periodAxisCell}>
                      <Text
                        style={[
                          styles.periodNum,
                          { color: colorScheme.onSurface },
                        ]}
                      >
                        {period.index}
                      </Text>
                      <Text
                        style={[
                          styles.periodTime,
                          { color: colorScheme.onSurfaceVariant },
                        ]}
                      >
                        {period.startTime}
                      </Text>
                    </View>

                    {radar.weekdays.map((day) => {
                      const key = slotCellKey(day, period.index);
                      const cell = radar.cellMap[key];
                      if (!cell) return <View key={key} style={styles.flexOne} />;
                      const tone = renderCellTone(cell);
                      const isSelected = selectedCellKey === key;

                      return (
                        <Pressable
                          key={key}
                          accessibilityRole="button"
                          accessibilityLabel={`${WEEKDAY_LABELS[day - 1]}第${period.index}节 ${tone.shortLabel}`}
                          onPress={() => {
                            selectHaptic();
                            setSelectedCellKey(key);
                          }}
                          style={[
                            styles.matrixCell,
                            {
                              backgroundColor: tone.bg,
                              borderWidth: isSelected ? 2 : 1,
                              borderColor: isSelected
                                ? colorScheme.primary
                                : tone.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.matrixCellText,
                              { color: tone.text },
                            ]}
                          >
                            {tone.shortLabel}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </View>
            )}

            <View
              style={[
                styles.detailBox,
                { backgroundColor: insetSurface },
              ]}
            >
              {!selectedCell ? (
                <Text
                  style={[
                    styles.detailPlaceholder,
                    { color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  轻点上方任意时段格子，查看该节「谁有课 / 谁有空」详情
                </Text>
              ) : (
                <View style={styles.detailBody}>
                  <View style={styles.cardHeaderRow}>
                    <Text
                      style={[
                        styles.detailTitle,
                        { color: colorScheme.onSurface },
                      ]}
                    >
                      {WEEKDAY_LABELS[selectedCell.weekday - 1]} · 第
                      {selectedCell.periodIndex}节（{selectedCell.startTime}–
                      {selectedCell.endTime}）
                    </Text>
                    <View
                      style={[
                        styles.detailBadge,
                        {
                          backgroundColor: selectedCell.allFree
                            ? colorScheme.successContainer
                            : colorScheme.warningContainer,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.detailBadgeText,
                          {
                            color: selectedCell.allFree
                              ? colorScheme.onSuccessContainer
                              : colorScheme.onWarningContainer,
                          },
                        ]}
                      >
                        {selectedCell.allFree
                          ? "全员有空"
                          : `${selectedCell.freeCount}/${selectedCell.totalPeople} 人有空`}
                      </Text>
                    </View>
                  </View>

                  {selectedCell.freePeople.length > 0 ? (
                    <View style={styles.freePeopleRow}>
                      <Text
                        style={[
                          styles.freePeopleLabel,
                          { color: colorScheme.success },
                        ]}
                      >
                        有空：
                      </Text>
                      {selectedCell.freePeople.map((name) => (
                        <View
                          key={name}
                          style={[
                            styles.freePersonPill,
                            { backgroundColor: colorScheme.successContainer },
                          ]}
                        >
                          <Text
                            style={[
                              styles.freePersonText,
                              { color: colorScheme.onSuccessContainer },
                            ]}
                          >
                            {name}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {selectedCell.busy.length > 0 ? (
                    <View style={styles.busyList}>
                      <Text
                        style={[
                          styles.busyLabel,
                          { color: colorScheme.destructive },
                        ]}
                      >
                        有课：
                      </Text>
                      {selectedCell.busy.map((entry, idx) => {
                        const p =
                          coursePalette[entry.color] ?? coursePalette.sky;
                        return (
                          <View
                            key={`${entry.personName}-${entry.courseName}-${idx}`}
                            style={[
                              styles.busyRow,
                              { backgroundColor: blockSurface },
                            ]}
                          >
                            <View
                              style={[
                                styles.peerDot,
                                { backgroundColor: p.solid },
                              ]}
                            />
                            <Text
                              style={[
                                styles.busyName,
                                { color: colorScheme.onSurface },
                              ]}
                            >
                              {entry.personName}
                            </Text>
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.busyCourse,
                                { color: colorScheme.onSurfaceVariant },
                              ]}
                            >
                              {entry.courseName}
                              {entry.classroom ? ` · ${entry.classroom}` : ""}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  ) : null}
                </View>
              )}
            </View>
          </PrismCard>
        </ScrollView>
      ) : (
        <ScrollView
          style={styles.scrollBody}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
          <PrismCard radius={AppCorner.listGroup} padding={14}>
            <Text
              style={[styles.sectionTitle, { color: colorScheme.onSurface }]}
            >
              分享昵称（可选）
            </Text>
            <TextInput
              value={myShareNickname}
              onChangeText={setMyShareNickname}
              placeholder="如：小明（好友导入时自动显示此称呼）"
              placeholderTextColor={colorScheme.onSurfaceVariant}
              maxLength={24}
              style={[
                styles.textInput,
                styles.shareNickInput,
                {
                  backgroundColor: insetSurface,
                  color: colorScheme.onSurface,
                },
              ]}
            />
          </PrismCard>

          <PrismCard
            radius={AppCorner.listGroup}
            padding={16}
            contentStyle={styles.qrCardInner}
          >
            <View
              style={[
                styles.qrBadge,
                {
                  backgroundColor: qrIsFullSemester
                    ? colorScheme.successContainer
                    : colorScheme.primaryContainer,
                },
              ]}
            >
              <Ionicons
                name="qr-code-outline"
                size={13}
                color={
                  qrIsFullSemester
                    ? colorScheme.onSuccessContainer
                    : colorScheme.onPrimaryContainer
                }
              />
              <Text
                style={[
                  styles.qrBadgeText,
                  {
                    color: qrIsFullSemester
                      ? colorScheme.onSuccessContainer
                      : colorScheme.onPrimaryContainer,
                  },
                ]}
              >
                {qrIsFullSemester
                  ? "整学期完整课表二维码"
                  : `第 ${selectedWeek} 周精简课表二维码`}
              </Text>
            </View>

            {qrMatrix ? (
              <QrCodeSvg matrix={qrMatrix} />
            ) : (
              <View
                style={[styles.qrFallback, { backgroundColor: insetSurface }]}
              >
                <Ionicons
                  name="alert-circle-outline"
                  size={28}
                  color={colorScheme.onSurfaceVariant}
                />
                <Text
                  style={[
                    styles.qrFallbackText,
                    { color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  当前课表内容超出二维码容量，请直接使用下方课表口令分享
                </Text>
              </View>
            )}

            <Text
              style={[
                styles.qrHint,
                { color: colorScheme.onSurfaceVariant },
              ]}
            >
              {qrIsFullSemester
                ? `QR Version ${qrMatrix?.version ?? "-"} · 扫码可获得完整整学期 DS1 口令`
                : `整学期排课较多，二维码已自动压缩为第 ${selectedWeek} 周版本（QR V${qrMatrix?.version ?? "-"}）；分享整学期请使用下方口令`}
            </Text>
          </PrismCard>

          <PrismCard radius={AppCorner.listGroup} padding={14}>
            <View style={styles.cardHeaderRow}>
              <Text
                style={[styles.sectionTitle, { color: colorScheme.onSurface }]}
              >
                整学期课表口令（长按可选中复制）
              </Text>
              <Text
                style={[
                  styles.codeLenText,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                {schedule.courses.length} 条排课 · {fullShareCode.length} 字
              </Text>
            </View>

            <View
              style={[styles.shareCodeBox, { backgroundColor: insetSurface }]}
            >
              <ScrollView nestedScrollEnabled showsVerticalScrollIndicator>
                <Text
                  selectable
                  style={[
                    styles.shareCodeText,
                    { color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  {fullShareCode}
                </Text>
              </ScrollView>
            </View>

            <PrismButton
              label="发送课表口令给微信 / QQ 好友"
              icon="share-social-outline"
              variant="filled"
              size="md"
              fullWidth
              onPress={handleShareCode}
              style={styles.shareBtn}
            />

            {shareFeedback ? (
              <Text
                style={[styles.shareFeedback, { color: colorScheme.primary }]}
              >
                {shareFeedback}
              </Text>
            ) : null}
          </PrismCard>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flexOne: {
    flex: 1,
  },
  dimmed: {
    opacity: 0.35,
  },
  topSubtitle: {
    paddingHorizontal: 20,
    fontSize: 11.5,
    marginBottom: 10,
  },
  tabSegment: {
    marginHorizontal: 20,
    marginBottom: 12,
  },
  scrollBody: {
    flex: 1,
    paddingHorizontal: 20,
  },
  scrollContent: {
    gap: 12,
    paddingBottom: 24,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  sectionTitle: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  peersWrap: {
    marginTop: 10,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  selfChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: AppCorner.full,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  peerChipShell: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.full,
    borderWidth: 1,
    paddingLeft: 10,
    paddingRight: 6,
    paddingVertical: 5,
  },
  peerTapArea: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  peerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  peerChipText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  peerIconBtn: {
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  renameRow: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  renameInput: {
    flex: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 12,
  },
  importForm: {
    marginTop: 12,
    gap: 8,
  },
  textInput: {
    borderRadius: AppCorner.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 12.5,
  },
  codeTextArea: {
    minHeight: 68,
    fontSize: 12,
  },
  feedbackText: {
    marginTop: 8,
    fontSize: 11.5,
    fontWeight: "600",
  },
  mismatchHint: {
    marginTop: 6,
    fontSize: 10.5,
  },
  weekBarRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  weekBarInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  weekStepBtn: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  weekCenterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  weekTitle: {
    fontSize: 13,
    fontWeight: "700",
  },
  inlineIconRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  recTitle: {
    fontSize: 12.5,
    fontWeight: "800",
  },
  recCount: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  recEmpty: {
    marginTop: 8,
    fontSize: 11.5,
  },
  recScroll: {
    marginTop: 10,
  },
  recScrollContent: {
    gap: 8,
  },
  recBlockCard: {
    borderRadius: 13,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: 146,
  },
  recBlockTitle: {
    fontSize: 12.5,
    fontWeight: "800",
  },
  recBlockSub: {
    marginTop: 3,
    fontSize: 10.5,
    fontWeight: "600",
  },
  matrixHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  legendBox: {
    width: 10,
    height: 10,
    borderRadius: 3,
    borderWidth: 1,
  },
  legendText: {
    fontSize: 10,
  },
  emptyMatrixText: {
    paddingVertical: 16,
    textAlign: "center",
    fontSize: 12,
  },
  matrixGrid: {
    gap: 4,
  },
  matrixRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  periodAxisCell: {
    width: 42,
    alignItems: "center",
  },
  matrixAxisHead: {
    fontSize: 10,
    fontWeight: "600",
  },
  dayHeadCell: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 2,
  },
  dayHeadText: {
    fontSize: 11,
    fontWeight: "700",
  },
  periodNum: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  periodTime: {
    fontSize: 8.5,
  },
  matrixCell: {
    flex: 1,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  matrixCellText: {
    fontSize: 10,
    fontWeight: "700",
  },
  detailBox: {
    marginTop: 12,
    borderRadius: AppCorner.md,
    padding: 12,
  },
  detailPlaceholder: {
    fontSize: 11.5,
    textAlign: "center",
  },
  detailBody: {
    gap: 8,
  },
  detailTitle: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  detailBadge: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  detailBadgeText: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  freePeopleRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  freePeopleLabel: {
    fontSize: 11,
    fontWeight: "700",
  },
  freePersonPill: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  freePersonText: {
    fontSize: 11,
    fontWeight: "600",
  },
  busyList: {
    gap: 6,
  },
  busyLabel: {
    fontSize: 11,
    fontWeight: "700",
  },
  busyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  busyName: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  busyCourse: {
    flex: 1,
    fontSize: 11.5,
  },
  shareNickInput: {
    marginTop: 8,
  },
  qrFrame: {
    padding: 12,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  qrCardInner: {
    alignItems: "center",
  },
  qrBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: AppCorner.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 12,
  },
  qrBadgeText: {
    fontSize: 11,
    fontWeight: "700",
  },
  qrFallback: {
    width: QR_DISPLAY_SIZE,
    height: QR_DISPLAY_SIZE,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  qrFallbackText: {
    marginTop: 8,
    textAlign: "center",
    fontSize: 11.5,
  },
  qrHint: {
    marginTop: 10,
    textAlign: "center",
    fontSize: 11,
    lineHeight: 16,
  },
  codeLenText: {
    fontSize: 10.5,
  },
  shareCodeBox: {
    marginTop: 8,
    borderRadius: AppCorner.md,
    padding: 10,
    maxHeight: 112,
  },
  shareCodeText: {
    fontSize: 11,
    lineHeight: 16,
  },
  shareBtn: {
    marginTop: 12,
  },
  shareFeedback: {
    marginTop: 8,
    textAlign: "center",
    fontSize: 11,
  },
});
