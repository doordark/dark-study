import Ionicons from '@expo/vector-icons/Ionicons';
import { AtlasSprite } from '@/components/AtlasSprite';
import { useEffect, useState, type ReactNode } from 'react';
import { Image, Modal, Platform, Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type TextProps, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { selectHaptic, tapHaptic } from '@/utils/haptics';

export type FarmTone = 'paper' | 'sage' | 'rose' | 'blue' | 'amber';
export type FarmBadgeTone = 'warm' | 'sage' | 'amber' | 'blue' | 'plum' | 'rose';
export const FARM_INK = '#59432E';
export const FARM_BODY_FONT = Platform.select({ ios: 'System', android: 'sans-serif', web: 'system-ui' });
const headingFont = Platform.select({ ios: 'Georgia', android: 'serif', web: 'Georgia, serif' });
const SLOT_SKIN = require('../../../assets/images/farm-bag-slots-v6.png');
const SETTINGS_BTN_SKIN = require('../../../assets/images/farm-settings-btn.webp');
const PORTRAIT_FRAME_SKIN = require('../../../assets/images/farm-portrait-frame.webp');

/**
 * NativeWind v4 (`jsxImportSource: "nativewind"`) drops layout keys inside functional
 * `style={({ pressed }) => ...}` on `<Pressable>`. Always use static style arrays via `FarmPressable`.
 */
export function FarmPressable({
  style,
  pressedStyle,
  pressScale,
  disabled,
  onPressIn,
  onPressOut,
  children,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>;
  pressedStyle?: StyleProp<ViewStyle>;
  pressScale?: number;
  children?: ReactNode;
}) {
  const [pressed, setPressed] = useState(false);
  const activePressed = pressed && !disabled;
  return (
    <Pressable
      {...rest}
      disabled={disabled}
      onPressIn={(e) => {
        setPressed(true);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        setPressed(false);
        onPressOut?.(e);
      }}
      style={[
        style,
        activePressed
          ? (pressedStyle ?? (pressScale ? { opacity: 0.85, transform: [{ scale: pressScale }] } : { opacity: 0.82 }))
          : null,
      ]}
    >
      {children}
    </Pressable>
  );
}

export function FarmText({ style, variant = 'body', ...props }: TextProps & { variant?: 'body' | 'title' | 'label' }) {
  return <Text {...props} style={[typography.base, typography[variant], style]} />;
}

const typography = StyleSheet.create({
  base: { color: FARM_INK, fontFamily: FARM_BODY_FONT },
  body: {},
  title: { fontFamily: headingFont, fontSize: 18, fontWeight: '700' },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: .25 },
});

const covers = {
  shop: require('../../../assets/images/farm-cover-shop.png'),
  journal: require('../../../assets/images/farm-cover-journal.png'),
  market: require('../../../assets/images/farm-cover-market.png'),
  chat: require('../../../assets/images/farm-cover-chat.png'),
  bugs: require('../../../assets/images/farm-cover-bugs.png'),
  house: require('../../../assets/images/farm-cover-house.png'),
  town: require('../../../assets/images/farm-cover-town.png'),
  group: require('../../../assets/images/farm-cover-group.png'),
  orchard: require('../../../assets/images/farm-residents-orchard.png'),
};

export function FarmIllustration({ theme, compact = false }: { theme: keyof typeof covers; compact?: boolean }) {
  const highResBanner = theme === 'town' || theme === 'group' || theme === 'journal' || theme === 'market' || theme === 'orchard';
  return (
    <View
      style={{
        width: compact ? 92 : '100%',
        maxWidth: compact ? 92 : 380,
        aspectRatio: theme === 'orchard' ? 600 / 220 : 150 / 44,
        alignSelf: 'center',
        borderRadius: compact ? 8 : 12,
        overflow: 'hidden',
        borderWidth: highResBanner ? 1.5 : 0,
        borderColor: '#D6BD94',
        backgroundColor: '#EFE3CA',
      }}
    >
      <Image
        accessible={false}
        source={covers[theme]}
        resizeMode={highResBanner ? 'cover' : 'contain'}
        fadeDuration={0}
        style={{ width: '100%', height: '100%' }}
      />
    </View>
  );
}

const BADGE_TONES: Record<FarmBadgeTone, { bg: string; border: string; activeBorder: string; inner: string }> = {
  warm: { bg: '#F6EBD7', border: '#D7C09B', activeBorder: '#B98C4E', inner: 'rgba(255, 253, 246, 0.72)' },
  sage: { bg: '#E3ECD4', border: '#AFC292', activeBorder: '#6F8E4B', inner: 'rgba(255, 255, 250, 0.65)' },
  amber: { bg: '#FAECC9', border: '#DDB36A', activeBorder: '#BC8429', inner: 'rgba(255, 253, 242, 0.78)' },
  blue: { bg: '#DFEEF5', border: '#9EC1D4', activeBorder: '#4F89A8', inner: 'rgba(255, 255, 255, 0.68)' },
  plum: { bg: '#EFE6F4', border: '#C7B2D6', activeBorder: '#8B6BA3', inner: 'rgba(255, 253, 255, 0.68)' },
  rose: { bg: '#F7E2DE', border: '#DBA49A', activeBorder: '#BA6558', inner: 'rgba(255, 252, 250, 0.68)' },
};

/** 通用清爽圆角徽章底托（替代非背包/非集市处的缝线背包格） */
export function FarmIconBadge({
  size = 38,
  tone = 'warm',
  selected = false,
  children,
  style,
}: {
  size?: number;
  tone?: FarmBadgeTone;
  selected?: boolean;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = BADGE_TONES[tone];
  const radius = Math.max(8, Math.round(size * 0.28));
  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: palette.bg,
          borderWidth: selected ? 1.6 : 1.2,
          borderBottomWidth: selected ? 2.4 : 2,
          borderColor: selected ? palette.activeBorder : palette.border,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        },
        style,
      ]}
    >
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 1,
          left: 3,
          right: 3,
          height: 1.5,
          borderRadius: 1,
          backgroundColor: palette.inner,
        }}
      />
      {children}
    </View>
  );
}

/** 仅用于皮革背包与集市商品格的缝线木框：rarity 0=木棕 1=羊皮 2=天蓝 3=紫韵 4=暖金 5=彩光 */
export function FarmSlotFrame({
  size = 44,
  rarity = 1,
  selected = false,
  children,
  style,
}: {
  size?: number;
  rarity?: 0 | 1 | 2 | 3 | 4 | 5;
  selected?: boolean;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        {
          width: size,
          height: size,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        },
        style,
      ]}
    >
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
        <AtlasSprite
          source={SLOT_SKIN}
          columns={6}
          rows={2}
          column={rarity}
          row={selected ? 1 : 0}
          width={size}
          height={size}
        />
      </View>
      {children}
    </View>
  );
}

/** 农场顶栏专属设置按钮框（暖木配黄铜齿轮徽章，带轻按反馈与选中暖金微光） */
export function FarmSettingsButtonFrame({
  size = 38,
  active = false,
  pressed = false,
  style,
}: {
  size?: number;
  active?: boolean;
  pressed?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ scale: pressed ? 0.94 : 1 }],
          opacity: pressed ? 0.9 : 1,
          boxShadow: active
            ? [{ offsetX: 0, offsetY: 0, blurRadius: 8, color: 'rgba(232, 184, 87, 0.65)' }]
            : undefined,
        },
        style,
      ]}
    >
      <Image
        accessible={false}
        source={SETTINGS_BTN_SKIN}
        resizeMode="contain"
        fadeDuration={0}
        style={{ width: size, height: size }}
      />
      {active ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: size / 2,
              borderWidth: 1.5,
              borderColor: 'rgba(232, 184, 87, 0.9)',
            },
          ]}
        />
      ) : null}
    </View>
  );
}

/** 农场全员（居民 / 访客 / 摊主）统一暖色田园人物头像框 */
export function FarmPortraitFrame({
  size = 52,
  tone = 'warm',
  children,
  style,
}: {
  size?: number;
  tone?: 'warm' | 'horror';
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const isHorror = tone === 'horror';
  const innerInset = Math.round(size * 0.1);
  return (
    <View
      style={[
        {
          width: size,
          height: size,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'transparent',
        },
        style,
      ]}
    >
      <Image
        accessible={false}
        source={PORTRAIT_FRAME_SKIN}
        resizeMode="contain"
        fadeDuration={0}
        style={{
          position: 'absolute',
          width: size,
          height: size,
          opacity: isHorror ? 0.85 : 1,
        }}
      />
      {isHorror ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: innerInset,
            right: innerInset,
            top: innerInset,
            bottom: innerInset,
            borderRadius: Math.round(size * 0.14),
            backgroundColor: 'rgba(34, 15, 48, 0.78)',
            borderWidth: 1,
            borderColor: 'rgba(214, 79, 125, 0.55)',
          }}
        />
      ) : null}
      <View
        style={{
          width: size - innerInset * 2,
          height: size - innerInset * 2,
          borderRadius: Math.round(size * 0.14),
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {children}
      </View>
    </View>
  );
}

export function FarmParchmentCard({
  children,
  tone = 'cream',
  style,
}: {
  children?: ReactNode;
  tone?: 'cream' | 'sage' | 'warm';
  style?: StyleProp<ViewStyle>;
}) {
  const bg = tone === 'sage' ? '#EDF2E1' : tone === 'warm' ? '#F6EADB' : '#FAF2E3';
  const border = tone === 'sage' ? '#C4D4AB' : tone === 'warm' ? '#D9C09D' : '#DEC8A6';
  return (
    <View
      style={[
        {
          padding: 12,
          borderRadius: 14,
          backgroundColor: bg,
          borderWidth: 1.2,
          borderBottomWidth: 2.2,
          borderColor: border,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const iconColumns = { shop: 0, journal: 1, bugs: 2, residents: 3, water: 4, chat: 5, market: 6, house: 7 };

export function FarmFunctionIcon({ name, size = 22 }: { name: keyof typeof iconColumns; size?: number }) {
  return <AtlasSprite source={require('../../../assets/images/farm-function-icons.png')} columns={8} rows={1} column={iconColumns[name]} row={0} width={size} />;
}

const BUTTON_TONES: Record<
  FarmTone,
  { bg: string; pressedBg: string; border: string; bottom: string; ink: string; highlight: string }
> = {
  paper: {
    bg: '#FFF8EA',
    pressedBg: '#F4E8CF',
    border: '#D5BF99',
    bottom: '#BC9F72',
    ink: '#543D26',
    highlight: 'rgba(255, 255, 255, 0.72)',
  },
  sage: {
    bg: '#DDEBC7',
    pressedBg: '#CFE0B5',
    border: '#93AF70',
    bottom: '#6E8E4A',
    ink: '#2F471B',
    highlight: 'rgba(255, 255, 248, 0.58)',
  },
  amber: {
    bg: '#F8E3B4',
    pressedBg: '#EED398',
    border: '#D6AA5B',
    bottom: '#B48334',
    ink: '#5B3A10',
    highlight: 'rgba(255, 253, 240, 0.65)',
  },
  rose: {
    bg: '#F8DFDA',
    pressedBg: '#EFCAC3',
    border: '#D69A8E',
    bottom: '#B47165',
    ink: '#6C281E',
    highlight: 'rgba(255, 252, 250, 0.58)',
  },
  blue: {
    bg: '#DCECF4',
    pressedBg: '#CBE1EC',
    border: '#90B7CA',
    bottom: '#6893A8',
    ink: '#23475B',
    highlight: 'rgba(255, 255, 255, 0.62)',
  },
};

export function FarmButton({
  children,
  label,
  onPress,
  disabled,
  tone = 'sage',
  size = 'md',
  variant = 'soft',
  icon,
  style,
  haptic = true,
  accessibilityLabel,
}: {
  children?: ReactNode;
  label?: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: FarmTone;
  size?: 'sm' | 'md';
  variant?: 'soft' | 'icon';
  icon?: keyof typeof iconColumns;
  style?: StyleProp<ViewStyle>;
  haptic?: boolean;
  accessibilityLabel?: string;
}) {
  const palette = BUTTON_TONES[tone];
  const isSm = size === 'sm';
  return (
    <FarmPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      accessibilityState={{ disabled: !!disabled }}
      onPress={() => {
        if (haptic) tapHaptic();
        onPress();
      }}
      android_ripple={{ color: '#B9A58130' }}
      style={[
        {
          minHeight: variant === 'icon' ? 42 : isSm ? 36 : 43,
          minWidth: variant === 'icon' ? 42 : 44,
          paddingHorizontal: variant === 'icon' ? 10 : isSm ? 11 : 14,
          paddingVertical: isSm ? 7 : 9,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          backgroundColor: palette.bg,
          borderWidth: 1.2,
          borderBottomWidth: 2.6,
          borderColor: palette.border,
          borderBottomColor: palette.bottom,
          borderRadius: variant === 'icon' ? 21 : isSm ? 10 : 12,
          overflow: 'hidden',
          opacity: disabled ? 0.48 : 1,
        },
        style,
      ]}
      pressedStyle={{
        backgroundColor: palette.pressedBg,
        transform: [{ translateY: 1 }],
      }}
    >
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 1,
          left: 4,
          right: 4,
          height: 1.5,
          borderRadius: 1,
          backgroundColor: palette.highlight,
        }}
      />
      {icon ? <FarmFunctionIcon name={icon} /> : null}
      {children ?? (
        <FarmText
          variant="label"
          numberOfLines={1}
          style={{
            fontSize: isSm ? 11.5 : 12.5,
            fontWeight: '800',
            color: palette.ink,
            textAlign: 'center',
          }}
        >
          {label}
        </FarmText>
      )}
    </FarmPressable>
  );
}

/* ======================================================================
 * 二级弹层统一设计令牌与公共组件（公告板 / 装扮 / 节庆 / 相册 / 访客 / 群聊 / 设置）
 * ==================================================================== */

/** 统一色板：墨色三级 + 鼠尾草绿强调 + 警示色 */
export const FARM_PALETTE = {
  surface: '#FFF9EF',
  ink: '#4F3A26',
  inkSoft: '#7E6A51',
  inkMuted: '#A3907A',
  line: '#E6D8C2',
  chip: '#F3EADB',
  chipLine: '#E2D3BC',
  accent: '#6F8C4F',
  accentInk: '#3F5529',
  accentBg: '#E5ECD5',
  accentLine: '#A9BC8C',
  alert: '#C4553F',
} as const;

const P = FARM_PALETTE;

/** 统一 30px 圆形关闭按钮 */
export function FarmCloseButton({ onPress, label = '关闭', dark = false }: { onPress: () => void; label?: string; dark?: boolean }) {
  return (
    <FarmPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        tapHaptic();
        onPress();
      }}
      hitSlop={8}
      style={{
        width: 30,
        height: 30,
        borderRadius: 15,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: dark ? 'rgba(255,255,255,0.12)' : P.chip,
      }}
      pressedStyle={{ opacity: 0.72 }}
    >
      <Ionicons name="close" size={16} color={dark ? '#E6D6F0' : P.inkSoft} />
    </FarmPressable>
  );
}

const RARITY_TO_BADGE_TONE: Record<0 | 1 | 2 | 3 | 4 | 5, FarmBadgeTone> = {
  0: 'warm',
  1: 'warm',
  2: 'blue',
  3: 'plum',
  4: 'amber',
  5: 'sage',
};

/** 统一弹层标题栏：徽章底托 + 17px 标题 + 11px 副标题 + 右侧插槽 + 圆形关闭 */
export function FarmSheetHeader({
  icon,
  iconRarity = 4,
  iconTone,
  title,
  subtitle,
  right,
  onClose,
  closeLabel,
  dark = false,
}: {
  icon?: ReactNode;
  iconRarity?: 0 | 1 | 2 | 3 | 4 | 5;
  iconTone?: FarmBadgeTone;
  title: string;
  subtitle?: ReactNode;
  right?: ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  dark?: boolean;
}) {
  const badgeTone = iconTone ?? RARITY_TO_BADGE_TONE[iconRarity];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8, gap: 10 }}>
      {icon ? <FarmIconBadge size={38} tone={badgeTone}>{icon}</FarmIconBadge> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <FarmText variant="title" numberOfLines={1} style={{ color: dark ? '#F4E6FA' : P.ink, fontSize: 17, fontWeight: '800' }}>{title}</FarmText>
        {subtitle ? (
          <FarmText numberOfLines={1} style={{ color: dark ? '#BFA9CF' : P.inkMuted, fontSize: 11, marginTop: 1 }}>{subtitle}</FarmText>
        ) : null}
      </View>
      {right}
      {onClose ? <FarmCloseButton onPress={onClose} label={closeLabel ?? `关闭${title}`} dark={dark} /> : null}
    </View>
  );
}

export type FarmChipTone = 'plain' | 'active' | 'solid' | 'muted' | 'alert';

/** 统一胶囊：plain 普通 / active 选中 / solid 主操作 / muted 禁用态 / alert 警示 */
export function FarmChip({ label, onPress, tone = 'plain', disabled, accessibilityLabel, icon, small = false, haptic = true }: {
  label: string;
  onPress?: () => void;
  tone?: FarmChipTone;
  disabled?: boolean;
  accessibilityLabel?: string;
  icon?: ReactNode;
  small?: boolean;
  haptic?: boolean;
}) {
  const bg = { plain: P.chip, active: P.accentBg, solid: P.accent, muted: '#ECE6DC', alert: '#F6DED7' }[tone];
  const border = { plain: P.chipLine, active: P.accentLine, solid: P.accent, muted: '#E1D9CC', alert: '#E2AFA2' }[tone];
  const color = { plain: P.inkSoft, active: P.accentInk, solid: '#FFFDF6', muted: P.inkMuted, alert: P.alert }[tone];
  const interactive = !!onPress && !disabled;
  const body = (
    <>
      {icon}
      <FarmText style={{ color, fontSize: small ? 10 : 11, fontWeight: '700' }}>{label}</FarmText>
    </>
  );
  const baseStyle: ViewStyle = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: small ? 8 : 11,
    paddingVertical: small ? 3 : 5,
    borderRadius: 99,
    backgroundColor: bg,
    borderWidth: 1,
    borderColor: border,
  };
  if (!onPress) return <View style={baseStyle}>{body}</View>;
  return (
    <FarmPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !interactive }}
      disabled={!interactive}
      onPress={() => {
        if (haptic) selectHaptic();
        onPress();
      }}
      hitSlop={4}
      style={baseStyle}
      pressedStyle={{ opacity: 0.75 }}
    >
      {body}
    </FarmPressable>
  );
}

/** 统一分区标题 */
export function FarmSectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 }}>
      <FarmText variant="label" style={{ color: P.inkSoft, fontSize: 12, fontWeight: '800' }}>{children}</FarmText>
      {right}
    </View>
  );
}

/** 统一图标 Tab 栏（带滑动指示条与角标） */
export function FarmIconTabs<K extends string>({ tabs, value, onChange }: {
  tabs: { key: K; label: string; icon: ReactNode; badge?: string | number; alert?: boolean }[];
  value: K;
  onChange: (key: K) => void;
}) {
  const [width, setWidth] = useState(0);
  const reducedMotion = useReducedMotion();
  const x = useSharedValue(0);
  const index = Math.max(0, tabs.findIndex(t => t.key === value));
  const tabWidth = tabs.length ? width / tabs.length : 0;
  useEffect(() => {
    const target = index * tabWidth;
    if (reducedMotion || width === 0) {
      x.value = target;
    } else {
      x.value = withTiming(target, {
        duration: 200,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
      });
    }
    return () => cancelAnimation(x);
  }, [x, index, tabWidth, reducedMotion, width]);
  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }],
  }));
  return (
    <View
      onLayout={e => setWidth(e.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', marginHorizontal: 12, borderBottomWidth: 1, borderBottomColor: P.line }}
    >
      {tabs.map(t => {
        const active = t.key === value;
        return (
          <FarmPressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityLabel={t.label}
            accessibilityState={{ selected: active }}
            onPress={() => {
              selectHaptic();
              onChange(t.key);
            }}
            style={{
              flex: 1,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              paddingTop: 6,
              paddingBottom: 9,
            }}
            pressedStyle={{ opacity: 0.72 }}
          >
            <View
              style={{
                position: 'relative',
                width: 28,
                height: 26,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: active ? 1 : 0.62,
              }}
            >
              {t.icon}
              {t.badge ? <FarmCountBadge value={t.badge} alert={t.alert} /> : null}
            </View>
            <FarmText
              numberOfLines={1}
              style={{
                color: active ? P.ink : P.inkMuted,
                fontSize: 11,
                fontWeight: active ? '800' : '600',
                textAlign: 'center',
              }}
            >
              {t.label}
            </FarmText>
          </FarmPressable>
        );
      })}
      {tabWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[{ position: 'absolute', bottom: -1, left: 0, width: tabWidth, alignItems: 'center' }, indicatorStyle]}
        >
          <View style={{ width: 28, height: 3, borderRadius: 2, backgroundColor: P.accent }} />
        </Animated.View>
      ) : null}
    </View>
  );
}

export interface FarmModalFrameProps {
  visible: boolean;
  onClose: () => void;
  dismissible?: boolean;
  backdropColor?: string;
  dismissLabel?: string;
  maxWidth?: number;
  cardStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
}

/** 农场弹窗统一外框（安全区适配、Reanimated 渐入/缩放、点击遮罩与返回键关闭） */
export function FarmModalFrame({
  visible,
  onClose,
  dismissible = true,
  backdropColor = 'rgba(26, 20, 14, 0.72)',
  dismissLabel = '关闭弹窗',
  maxWidth = 420,
  cardStyle,
  children,
}: FarmModalFrameProps) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      if (reducedMotion) {
        progress.value = 1;
      } else {
        progress.value = 0;
        progress.value = withTiming(1, { duration: 200, easing: Easing.out(Easing.cubic) });
      }
    } else {
      progress.value = 0;
    }
    return () => cancelAnimation(progress);
  }, [visible, reducedMotion, progress]);

  const scrimStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  const cardAnimStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: 0.96 + 0.04 * progress.value }],
  }));

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      onRequestClose={() => {
        if (dismissible) onClose();
      }}
    >
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 16,
          paddingHorizontal: 16,
        }}
      >
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: backdropColor },
            scrimStyle,
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            disabled={!dismissible}
            onPress={() => {
              if (dismissible) {
                tapHaptic();
                onClose();
              }
            }}
            accessibilityRole="button"
            accessibilityLabel={dismissLabel}
          />
        </Animated.View>
        <Animated.View
          accessibilityViewIsModal
          style={[
            {
              width: '100%',
              maxWidth,
              alignSelf: 'center',
              maxHeight: '92%',
              borderRadius: 22,
              backgroundColor: FARM_PALETTE.surface,
              borderWidth: 1.5,
              borderColor: '#D6BE95',
              overflow: 'hidden',
            },
            cardStyle,
            cardAnimStyle,
          ]}
        >
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

/** 图标角标 */
export function FarmCountBadge({ value, alert }: { value: string | number; alert?: boolean }) {
  return (
    <View
      style={{
        position: 'absolute',
        top: -4,
        right: -9,
        minWidth: 15,
        height: 15,
        paddingHorizontal: 3,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: alert ? P.alert : P.accent,
        borderWidth: 1.5,
        borderColor: P.surface,
      }}
    >
      <FarmText style={{ color: '#FFFDF6', fontSize: 8.5, fontWeight: '800', lineHeight: 11 }}>{value}</FarmText>
    </View>
  );
}
