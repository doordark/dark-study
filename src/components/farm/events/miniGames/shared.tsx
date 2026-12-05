import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { View } from 'react-native';
import type { FarmRandomEventDef, RandomEventStars } from '@/utils/farmRandomEvents';
import { tapHaptic } from '@/utils/haptics';
import { FarmPressable, FarmText as Text } from '../../FarmSkin';

export interface MiniGameResult {
  stars: RandomEventStars;
  score: number;
  skipped?: boolean;
  summary: string;
}

export interface MiniGameProps {
  event: FarmRandomEventDef;
  onComplete: (result: MiniGameResult) => void;
}

export function computeStars(
  score: number,
  twoStarThreshold: number,
  threeStarThreshold: number,
): RandomEventStars {
  const three = Math.max(1, threeStarThreshold);
  const two = Math.max(1, Math.min(three, twoStarThreshold));
  if (score >= three) return 3;
  if (score >= two) return 2;
  return 1;
}

export function useLatestRef<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  }, [value]);
  return ref;
}

export function useManagedTimers() {
  const timeoutsRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const intervalsRef = useRef<Set<ReturnType<typeof setInterval>>>(new Set());
  const mountedRef = useRef(true);

  const clearAll = useCallback(() => {
    for (const id of timeoutsRef.current) {
      clearTimeout(id);
    }
    timeoutsRef.current.clear();
    for (const id of intervalsRef.current) {
      clearInterval(id);
    }
    intervalsRef.current.clear();
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearAll();
    };
  }, [clearAll]);

  const addTimeout = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timeoutsRef.current.delete(id);
      if (mountedRef.current) fn();
    }, ms);
    timeoutsRef.current.add(id);
    return id;
  }, []);

  const addInterval = useCallback((fn: () => void, ms: number) => {
    const id = setInterval(() => {
      if (mountedRef.current) fn();
    }, ms);
    intervalsRef.current.add(id);
    return id;
  }, []);

  const removeTimeout = useCallback((id: ReturnType<typeof setTimeout> | null | undefined) => {
    if (!id) return;
    clearTimeout(id);
    timeoutsRef.current.delete(id);
  }, []);

  const removeInterval = useCallback((id: ReturnType<typeof setInterval> | null | undefined) => {
    if (!id) return;
    clearInterval(id);
    intervalsRef.current.delete(id);
  }, []);

  return {
    mountedRef,
    addTimeout,
    addInterval,
    removeTimeout,
    removeInterval,
    clearAll,
  };
}

export function StarsRow({ stars, size = 14 }: { stars: RandomEventStars | 0; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
      {[1, 2, 3].map(idx => (
        <Ionicons
          key={idx}
          name={idx <= stars ? 'star' : 'star-outline'}
          size={size}
          color={idx <= stars ? '#E39D25' : '#CBB99B'}
        />
      ))}
    </View>
  );
}

export function MiniGameShell({
  title,
  instruction,
  actionHint,
  scoreLabel,
  starsPreview,
  timeLeftSec,
  progressRatio,
  accent = '#D49A3A',
  completedBanner,
  onSkip,
  children,
}: {
  title: string;
  instruction: string;
  actionHint?: string;
  scoreLabel: string;
  starsPreview: RandomEventStars;
  timeLeftSec?: number;
  progressRatio?: number;
  accent?: string;
  completedBanner?: { stars: RandomEventStars; text: string } | null;
  onSkip: () => void;
  children: ReactNode;
}) {
  return (
    <View style={{ gap: 8 }}>
      {/* 顶栏信息 */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <View style={{ flex: 1 }}>
          <Text variant="title" style={{ fontSize: 15, fontWeight: '800', color: '#4B3923' }}>
            {title}
          </Text>
          <Text style={{ fontSize: 11.5, color: '#786349', marginTop: 1 }}>{instruction}</Text>
        </View>
        <View
          style={{
            alignItems: 'flex-end',
            gap: 3,
            paddingHorizontal: 9,
            paddingVertical: 5,
            borderRadius: 12,
            backgroundColor: '#F5EAD5',
            borderWidth: 1,
            borderColor: '#DFCA9E',
          }}
        >
          <StarsRow stars={starsPreview} size={13} />
          <Text style={{ fontSize: 11, fontWeight: '800', color: '#5F482D' }}>{scoreLabel}</Text>
        </View>
      </View>

      {/* 倒计时或进度条 */}
      {typeof progressRatio === 'number' || typeof timeLeftSec === 'number' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View
            style={{
              flex: 1,
              height: 7,
              borderRadius: 99,
              backgroundColor: '#EAE0CC',
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                width: `${Math.max(0, Math.min(100, Math.round((progressRatio ?? 0) * 100)))}%`,
                height: '100%',
                borderRadius: 99,
                backgroundColor: accent,
              }}
            />
          </View>
          {typeof timeLeftSec === 'number' ? (
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#7D684E', minWidth: 34, textAlign: 'right' }}>
              {Math.max(0, Math.ceil(timeLeftSec))}s
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* 互动主舞台 */}
      <View
        style={{
          borderRadius: 16,
          backgroundColor: '#FBF5E8',
          borderWidth: 1.5,
          borderColor: '#DEC9A4',
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        {children}

        {completedBanner ? (
          <View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: 0,
              bottom: 0,
              backgroundColor: 'rgba(38, 28, 17, 0.72)',
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 18,
              gap: 8,
            }}
          >
            <View
              style={{
                paddingHorizontal: 18,
                paddingVertical: 12,
                borderRadius: 16,
                backgroundColor: '#FFF9EC',
                borderWidth: 2,
                borderColor: '#E3B45A',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <StarsRow stars={completedBanner.stars} size={22} />
              <Text style={{ fontSize: 14, fontWeight: '800', color: '#4B3923', textAlign: 'center' }}>
                {completedBanner.text}
              </Text>
            </View>
          </View>
        ) : null}
      </View>

      {/* 操作提示 + 无障碍跳过快捷项 */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <Text style={{ flex: 1, fontSize: 11, color: '#8A7559' }} numberOfLines={1}>
          {actionHint ?? '轻触上方舞台完成互动'}
        </Text>
        <FarmPressable
          accessibilityRole="button"
          accessibilityLabel="跳过互动直接选择"
          onPress={() => {
            tapHaptic();
            onSkip();
          }}
          hitSlop={8}
          style={{
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 10,
            backgroundColor: '#F3EAD7',
            borderWidth: 1,
            borderColor: '#D6C4A2',
          }}
          pressedStyle={{ backgroundColor: '#E9DEC8', opacity: 0.85 }}
        >
          <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#6E5A3E' }}>
            跳过互动直接选择
          </Text>
        </FarmPressable>
      </View>
    </View>
  );
}
