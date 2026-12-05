import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Ellipse, Line, Path, Rect } from 'react-native-svg';
import { SCENE_SIZE, WAYPOINTS } from '@/constants/farmMap';
import { useAnimationActive } from '@/hooks/useAnimationActive';
import type { FarmRandomEventDef, RandomEventWorldProp } from '@/utils/farmRandomEvents';
import { FarmPressable, FarmText } from '../FarmSkin';
import { EVENT_SCENE_META } from './eventScenes';

export interface FarmRandomEventWorldSpotProps {
  event: FarmRandomEventDef;
  scale: number;
  active: boolean;
  onPress: () => void;
}

interface PropTheme {
  halo: string;
  ring: string;
  pillBg: string;
  pillBorder: string;
  dot: string;
  text: string;
  icon: keyof typeof Ionicons.glyphMap;
}

const PROP_THEMES: Record<RandomEventWorldProp, PropTheme> = {
  butterflies: {
    halo: 'rgba(245, 200, 74, 0.34)',
    ring: 'rgba(255, 226, 128, 0.72)',
    pillBg: 'rgba(255, 248, 224, 0.95)',
    pillBorder: '#DFB654',
    dot: '#E69F24',
    text: '#5A3E12',
    icon: 'sparkles',
  },
  hay_sparkle: {
    halo: 'rgba(242, 186, 72, 0.34)',
    ring: 'rgba(255, 214, 114, 0.72)',
    pillBg: 'rgba(255, 246, 220, 0.95)',
    pillBorder: '#D8A94B',
    dot: '#D9861C',
    text: '#593B12',
    icon: 'star',
  },
  music_notes: {
    halo: 'rgba(232, 134, 154, 0.32)',
    ring: 'rgba(247, 178, 192, 0.74)',
    pillBg: 'rgba(255, 242, 245, 0.95)',
    pillBorder: '#DF95A6',
    dot: '#C95A77',
    text: '#5D293A',
    icon: 'musical-notes',
  },
  golden_koi: {
    halo: 'rgba(246, 176, 66, 0.36)',
    ring: 'rgba(130, 212, 232, 0.75)',
    pillBg: 'rgba(255, 248, 232, 0.95)',
    pillBorder: '#DDA853',
    dot: '#DE7F22',
    text: '#583A14',
    icon: 'fish',
  },
  bamboo_pipe: {
    halo: 'rgba(126, 188, 108, 0.34)',
    ring: 'rgba(156, 220, 136, 0.72)',
    pillBg: 'rgba(242, 250, 236, 0.95)',
    pillBorder: '#8FB976',
    dot: '#5D8E45',
    text: '#2F4D22',
    icon: 'water',
  },
  treasure_note: {
    halo: 'rgba(222, 176, 104, 0.34)',
    ring: 'rgba(244, 208, 146, 0.72)',
    pillBg: 'rgba(255, 246, 230, 0.95)',
    pillBorder: '#CFA263',
    dot: '#C2533D',
    text: '#54391C',
    icon: 'map',
  },
  soup_steam: {
    halo: 'rgba(236, 158, 92, 0.34)',
    ring: 'rgba(252, 196, 142, 0.72)',
    pillBg: 'rgba(255, 245, 234, 0.95)',
    pillBorder: '#D8965E',
    dot: '#C96A2E',
    text: '#573318',
    icon: 'cafe',
  },
  mushrooms: {
    halo: 'rgba(166, 204, 132, 0.34)',
    ring: 'rgba(226, 238, 212, 0.75)',
    pillBg: 'rgba(247, 250, 241, 0.95)',
    pillBorder: '#A3BC84',
    dot: '#6A8B49',
    text: '#394D24',
    icon: 'leaf',
  },
  pond_ripples: {
    halo: 'rgba(104, 194, 232, 0.36)',
    ring: 'rgba(156, 224, 248, 0.78)',
    pillBg: 'rgba(238, 248, 255, 0.95)',
    pillBorder: '#79B8DA',
    dot: '#3489BA',
    text: '#1D4764',
    icon: 'water',
  },
  rain_canopy: {
    halo: 'rgba(128, 184, 224, 0.34)',
    ring: 'rgba(182, 218, 244, 0.74)',
    pillBg: 'rgba(242, 248, 254, 0.95)',
    pillBorder: '#84AED1',
    dot: '#3F76A8',
    text: '#234261',
    icon: 'umbrella',
  },
  water_puddle: {
    halo: 'rgba(116, 196, 238, 0.36)',
    ring: 'rgba(176, 228, 252, 0.78)',
    pillBg: 'rgba(239, 249, 255, 0.95)',
    pillBorder: '#76B9DE',
    dot: '#368FC2',
    text: '#1D4966',
    icon: 'rainy',
  },
  double_rainbow: {
    halo: 'rgba(242, 196, 128, 0.36)',
    ring: 'rgba(255, 224, 168, 0.78)',
    pillBg: 'rgba(255, 249, 236, 0.96)',
    pillBorder: '#DFAC64',
    dot: '#D97B48',
    text: '#583A18',
    icon: 'color-palette',
  },
  tea_table: {
    halo: 'rgba(232, 186, 118, 0.34)',
    ring: 'rgba(248, 216, 162, 0.74)',
    pillBg: 'rgba(255, 247, 234, 0.95)',
    pillBorder: '#D5A96C',
    dot: '#B57435',
    text: '#54391C',
    icon: 'cafe',
  },
  fireflies: {
    halo: 'rgba(248, 224, 102, 0.38)',
    ring: 'rgba(255, 238, 138, 0.78)',
    pillBg: 'rgba(28, 36, 58, 0.92)',
    pillBorder: '#E5C65C',
    dot: '#FFE46B',
    text: '#FFF5CC',
    icon: 'sparkles',
  },
  meteor_glow: {
    halo: 'rgba(182, 206, 252, 0.36)',
    ring: 'rgba(218, 232, 255, 0.78)',
    pillBg: 'rgba(26, 33, 56, 0.92)',
    pillBorder: '#B9C8EE',
    dot: '#F7E08B',
    text: '#F0F5FF',
    icon: 'star',
  },
  porch_lantern: {
    halo: 'rgba(248, 184, 86, 0.38)',
    ring: 'rgba(255, 212, 126, 0.78)',
    pillBg: 'rgba(42, 30, 26, 0.92)',
    pillBorder: '#E4A856',
    dot: '#FFC564',
    text: '#FFEBD0',
    icon: 'flame',
  },
};

const WorldPropGraphic = memo(function WorldPropGraphic({
  prop,
  size,
  pulse,
  bob,
  shimmer,
}: {
  prop: RandomEventWorldProp;
  size: number;
  pulse: SharedValue<number>;
  bob: SharedValue<number>;
  shimmer: SharedValue<number>;
}) {
  const bobStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (0.5 - bob.value) * (size * 0.12) }],
  }));

  const swayStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: (0.5 - bob.value) * (size * 0.08) },
      { rotate: `${(bob.value - 0.5) * 8}deg` },
    ],
  }));

  const shimmerStyle = useAnimatedStyle(() => ({
    opacity: 0.45 + shimmer.value * 0.55,
    transform: [{ scale: 0.88 + shimmer.value * 0.24 }],
  }));

  const rippleStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, 0.85 - pulse.value * 0.85),
    transform: [{ scale: 0.65 + pulse.value * 0.65 }],
  }));

  const dropStyle = useAnimatedStyle(() => ({
    opacity: pulse.value < 0.85 ? 0.95 : 0.2,
    transform: [{ translateY: pulse.value * (size * 0.22) }],
  }));

  switch (prop) {
    case 'butterflies':
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={[{ position: 'absolute' }, swayStyle]}>
            <Svg width={size} height={size} viewBox="0 0 32 32">
              <Path d="M11 13 C7 8, 4 11, 8 15 C5 17, 7 20, 11 16 Z" fill="#F8C646" stroke="#8C5912" strokeWidth={0.9} />
              <Path d="M12 13 C16 8, 19 11, 15 15 C18 17, 16 20, 12 16 Z" fill="#FFE073" stroke="#8C5912" strokeWidth={0.9} />
              <Line x1="11.5" y1="12" x2="11.5" y2="17" stroke="#5A3912" strokeWidth={1.1} strokeLinecap="round" />
            </Svg>
          </Animated.View>
          <Animated.View style={[{ position: 'absolute', right: -2, top: -2 }, shimmerStyle]}>
            <Svg width={size} height={size} viewBox="0 0 32 32">
              <Path d="M22 10 C19 6, 17 9, 20 12 C18 13, 20 15, 22 12 Z" fill="#FFD35B" stroke="#8C5912" strokeWidth={0.8} />
              <Path d="M23 10 C26 6, 28 9, 25 12 C27 13, 25 15, 23 12 Z" fill="#FFE891" stroke="#8C5912" strokeWidth={0.8} />
              <Circle cx="16" cy="7" r="1.1" fill="#FFF7C8" />
            </Svg>
          </Animated.View>
        </View>
      );

    case 'hay_sparkle':
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={size} height={size} viewBox="0 0 32 32">
            <Ellipse cx="16" cy="21" rx="10" ry="6" fill="#E3B14B" stroke="#8B5E1A" strokeWidth={1.1} />
            <Path d="M9 19 Q16 15 23 19 M10 22 Q16 19 22 22" stroke="#F8D87B" strokeWidth={1.1} fill="none" />
          </Svg>
          <Animated.View style={[StyleSheet.absoluteFill, shimmerStyle]}>
            <Svg width={size} height={size} viewBox="0 0 32 32">
              <Path d="M16 5 L17.3 8.2 L20.5 9.5 L17.3 10.8 L16 14 L14.7 10.8 L11.5 9.5 L14.7 8.2 Z" fill="#FFF4A8" stroke="#C8871B" strokeWidth={0.7} />
              <Circle cx="24" cy="14" r="1.4" fill="#FFF7CA" />
            </Svg>
          </Animated.View>
        </View>
      );

    case 'music_notes':
      return (
        <Animated.View style={[{ width: size, height: size }, swayStyle]}>
          <Svg width={size} height={size} viewBox="0 0 32 32">
            <Circle cx="10" cy="22" r="3" fill="#E16582" stroke="#6E2438" strokeWidth={0.9} />
            <Path d="M12.5 22 V10 L22 8 V19" fill="none" stroke="#6E2438" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
            <Circle cx="19.5" cy="19.5" r="3" fill="#F08AA1" stroke="#6E2438" strokeWidth={0.9} />
            <Path d="M12.5 13 L22 11" stroke="#E16582" strokeWidth={1.6} />
            <Circle cx="25.5" cy="9.5" r="1.4" fill="#FFE8EE" />
          </Svg>
        </Animated.View>
      );

    case 'golden_koi':
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={[StyleSheet.absoluteFill, rippleStyle]}>
            <Svg width={size} height={size} viewBox="0 0 32 32">
              <Ellipse cx="16" cy="18" rx="11" ry="6" fill="none" stroke="#A6E6FA" strokeWidth={1.3} />
            </Svg>
          </Animated.View>
          <Animated.View style={swayStyle}>
            <Svg width={size} height={size} viewBox="0 0 32 32">
              <Path d="M9 19 C11 12, 19 10, 23 15 C20 19, 14 21, 9 19 Z" fill="#F7A734" stroke="#8C4810" strokeWidth={1} />
              <Path d="M9 19 L5 16 L6 21 Z" fill="#FFD16B" stroke="#8C4810" strokeWidth={0.8} />
              <Circle cx="19.5" cy="14.5" r="1" fill="#4A2708" />
              <Circle cx="15" cy="15" r="1.2" fill="#FFF3B8" />
            </Svg>
          </Animated.View>
        </View>
      );

    case 'bamboo_pipe':
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={size} height={size} viewBox="0 0 32 32">
            <Rect x="6" y="10" width="18" height="4.5" rx="2" transform="rotate(-12 15 12)" fill="#7EB458" stroke="#3D6328" strokeWidth={1} />
            <Line x1="12" y1="10" x2="12.8" y2="15" stroke="#4D7A32" strokeWidth={1.2} />
            <Line x1="19" y1="8.5" x2="19.8" y2="13.5" stroke="#4D7A32" strokeWidth={1.2} />
          </Svg>
          <Animated.View style={[StyleSheet.absoluteFill, dropStyle]}>
            <Svg width={size} height={size} viewBox="0 0 32 32">
              <Path d="M23.5 14 C25.2 16.4, 25.5 18.2, 23.5 18.5 C21.5 18.2, 21.8 16.4, 23.5 14 Z" fill="#6FD3F7" stroke="#2D7CA2" strokeWidth={0.8} />
            </Svg>
          </Animated.View>
        </View>
      );

    case 'treasure_note':
      return (
        <Animated.View style={[{ width: size, height: size }, swayStyle]}>
          <Svg width={size} height={size} viewBox="0 0 32 32">
            <Rect x="7" y="8" width="18" height="15" rx="2.5" fill="#F9E9C6" stroke="#8A6132" strokeWidth={1.1} />
            <Path d="M10 18 Q14 13 18 16 T22 12" fill="none" stroke="#8F6B3E" strokeWidth={1.1} strokeDasharray="2 1.5" />
            <Circle cx="22" cy="12" r="2" fill="#D4503B" />
            <Circle cx="11" cy="12" r="1.4" fill="#C9923E" />
          </Svg>
        </Animated.View>
      );

    case 'soup_steam':
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={[StyleSheet.absoluteFill, bobStyle]}>
            <Svg width={size} height={size} viewBox="0 0 32 32">
              <Path d="M12 14 C10 11, 14 9, 12 6" fill="none" stroke="#FFF4DF" strokeWidth={1.4} strokeLinecap="round" />
              <Path d="M17 13 C15 10, 19 8, 17 5" fill="none" stroke="#FFF4DF" strokeWidth={1.4} strokeLinecap="round" />
              <Path d="M21 14 C20 11.5, 22.5 9.5, 21 7" fill="none" stroke="#FFE9C7" strokeWidth={1.2} strokeLinecap="round" />
            </Svg>
          </Animated.View>
          <Svg width={size} height={size} viewBox="0 0 32 32">
            <Path d="M7 17 H25 C25 23, 21 26, 16 26 C11 26, 7 23, 7 17 Z" fill="#C86D3B" stroke="#6E3517" strokeWidth={1.1} />
            <Ellipse cx="16" cy="17" rx="9" ry="2.6" fill="#F0B15D" stroke="#6E3517" strokeWidth={1} />
          </Svg>
        </View>
      );

    case 'mushrooms':
      return (
        <Animated.View style={[{ width: size, height: size }, bobStyle]}>
          <Svg width={size} height={size} viewBox="0 0 32 32">
            <Ellipse cx="16" cy="24.5" rx="9.5" ry="2.8" fill="#7EA159" />
            <Rect x="10" y="18" width="3.5" height="6" rx="1.4" fill="#F5EBDC" stroke="#856F57" strokeWidth={0.8} />
            <Path d="M6.5 18.5 C6.5 13.5, 17 13.5, 17 18.5 Z" fill="#FFF9EE" stroke="#856F57" strokeWidth={1} />
            <Rect x="18" y="16" width="4.2" height="8" rx="1.6" fill="#F5EBDC" stroke="#856F57" strokeWidth={0.8} />
            <Path d="M13.5 16.5 C13.5 10.5, 26.5 10.5, 26.5 16.5 Z" fill="#FFF4DF" stroke="#856F57" strokeWidth={1} />
            <Circle cx="18.5" cy="13.5" r="1" fill="#E3CEAE" />
            <Circle cx="22" cy="14.5" r="0.9" fill="#E3CEAE" />
          </Svg>
        </Animated.View>
      );

    case 'pond_ripples':
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={[StyleSheet.absoluteFill, rippleStyle]}>
            <Svg width={size} height={size} viewBox="0 0 32 32">
              <Ellipse cx="16" cy="18" rx="11" ry="6" fill="none" stroke="#8BE0FF" strokeWidth={1.4} />
              <Ellipse cx="16" cy="18" rx="6.5" ry="3.5" fill="none" stroke="#D5F4FF" strokeWidth={1.1} />
            </Svg>
          </Animated.View>
          <Animated.View style={bobStyle}>
            <Svg width={size} height={size} viewBox="0 0 32 32">
              <Circle cx="13" cy="12" r="2.1" fill="#D5F4FF" stroke="#479BC5" strokeWidth={0.9} />
              <Circle cx="19.5" cy="9.5" r="1.6" fill="#FFFFFF" stroke="#479BC5" strokeWidth={0.8} />
            </Svg>
          </Animated.View>
        </View>
      );

    case 'rain_canopy':
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={size} height={size} viewBox="0 0 32 32">
            <Path d="M5 16 L10 9 H22 L27 16 Z" fill="#E89D5C" stroke="#7A4820" strokeWidth={1.1} />
            <Path d="M10 9 L12 16 M16 9 V16 M22 9 L20 16" stroke="#FFF4DF" strokeWidth={1.5} />
          </Svg>
          <Animated.View style={[StyleSheet.absoluteFill, dropStyle]}>
            <Svg width={size} height={size} viewBox="0 0 32 32">
              <Line x1="9" y1="18" x2="8" y2="23" stroke="#82CCF2" strokeWidth={1.3} strokeLinecap="round" />
              <Line x1="16" y1="18" x2="15" y2="24" stroke="#A6DCF8" strokeWidth={1.3} strokeLinecap="round" />
              <Line x1="23" y1="18" x2="22" y2="23" stroke="#82CCF2" strokeWidth={1.3} strokeLinecap="round" />
            </Svg>
          </Animated.View>
        </View>
      );

    case 'water_puddle':
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={size} height={size} viewBox="0 0 32 32">
            <Ellipse cx="16" cy="21" rx="10.5" ry="4.5" fill="#77C6EE" stroke="#3B82B0" strokeWidth={1} />
            <Ellipse cx="14.5" cy="20.5" rx="5.5" ry="2" fill="#B6E6FF" />
          </Svg>
          <Animated.View style={[StyleSheet.absoluteFill, bobStyle]}>
            <Svg width={size} height={size} viewBox="0 0 32 32">
              <Circle cx="11" cy="14" r="1.5" fill="#BEEBFF" stroke="#3B82B0" strokeWidth={0.7} />
              <Circle cx="20.5" cy="12.5" r="1.7" fill="#DDF5FF" stroke="#3B82B0" strokeWidth={0.7} />
              <Circle cx="16" cy="10.5" r="1.2" fill="#FFFFFF" />
            </Svg>
          </Animated.View>
        </View>
      );

    case 'double_rainbow':
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={bobStyle}>
            <Svg width={size} height={size} viewBox="0 0 32 32">
              <Path d="M4 22 A12 12 0 0 1 28 22" fill="none" stroke="#F07B7B" strokeWidth={1.8} strokeLinecap="round" />
              <Path d="M6 22 A10 10 0 0 1 26 22" fill="none" stroke="#F6C85E" strokeWidth={1.8} strokeLinecap="round" />
              <Path d="M8 22 A8 8 0 0 1 24 22" fill="none" stroke="#7ED494" strokeWidth={1.8} strokeLinecap="round" />
              <Path d="M10 22 A6 6 0 0 1 22 22" fill="none" stroke="#77B9F2" strokeWidth={1.6} strokeLinecap="round" />
            </Svg>
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, shimmerStyle]}>
            <Svg width={size} height={size} viewBox="0 0 32 32">
              <Circle cx="16" cy="7" r="1.5" fill="#FFF7C8" />
            </Svg>
          </Animated.View>
        </View>
      );

    case 'tea_table':
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={[StyleSheet.absoluteFill, bobStyle]}>
            <Svg width={size} height={size} viewBox="0 0 32 32">
              <Path d="M13 13 C11.5 10.5, 14.5 9, 13 6.5" fill="none" stroke="#FFF6E5" strokeWidth={1.3} strokeLinecap="round" />
            </Svg>
          </Animated.View>
          <Svg width={size} height={size} viewBox="0 0 32 32">
            <Ellipse cx="16" cy="22" rx="10" ry="3.5" fill="#C48F55" stroke="#6E461F" strokeWidth={1} />
            <Rect x="10" y="15" width="6" height="5.5" rx="1.8" fill="#FFF7EA" stroke="#7A5634" strokeWidth={0.9} />
            <Circle cx="20.5" cy="18.5" r="2.6" fill="#EAC17C" stroke="#855C26" strokeWidth={0.9} />
          </Svg>
        </View>
      );

    case 'fireflies':
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={[StyleSheet.absoluteFill, bobStyle]}>
            <Svg width={size} height={size} viewBox="0 0 32 32">
              <Circle cx="10" cy="13" r="3" fill="rgba(255, 232, 112, 0.38)" />
              <Circle cx="10" cy="13" r="1.4" fill="#FFF59E" />
              <Circle cx="21" cy="19" r="3.2" fill="rgba(255, 232, 112, 0.38)" />
              <Circle cx="21" cy="19" r="1.5" fill="#FFF59E" />
            </Svg>
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, shimmerStyle]}>
            <Svg width={size} height={size} viewBox="0 0 32 32">
              <Circle cx="20" cy="10" r="2.8" fill="rgba(255, 240, 144, 0.42)" />
              <Circle cx="20" cy="10" r="1.3" fill="#FFFAD1" />
              <Circle cx="12" cy="21" r="2.6" fill="rgba(255, 240, 144, 0.38)" />
              <Circle cx="12" cy="21" r="1.2" fill="#FFFAD1" />
            </Svg>
          </Animated.View>
        </View>
      );

    case 'meteor_glow':
      return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={swayStyle}>
            <Svg width={size} height={size} viewBox="0 0 32 32">
              <Line x1="25" y1="7" x2="12" y2="20" stroke="#CFE1FF" strokeWidth={2.2} strokeLinecap="round" />
              <Line x1="25" y1="7" x2="15" y2="17" stroke="#FFFFFF" strokeWidth={1.1} strokeLinecap="round" />
              <Path d="M11 16 L12.4 19.6 L16 21 L12.4 22.4 L11 26 L9.6 22.4 L6 21 L9.6 19.6 Z" fill="#FFE680" stroke="#C5982C" strokeWidth={0.7} />
            </Svg>
          </Animated.View>
        </View>
      );

    case 'porch_lantern':
      return (
        <Animated.View style={[{ width: size, height: size }, swayStyle]}>
          <Svg width={size} height={size} viewBox="0 0 32 32">
            <Circle cx="16" cy="18" r="8.5" fill="rgba(255, 198, 92, 0.32)" />
            <Line x1="16" y1="6" x2="16" y2="11" stroke="#5B3D24" strokeWidth={1.4} />
            <Rect x="11.5" y="11" width="9" height="12" rx="3" fill="#FFB957" stroke="#6E411C" strokeWidth={1.1} />
            <Rect x="13.5" y="13.5" width="5" height="7" rx="1.5" fill="#FFF0B8" />
          </Svg>
        </Animated.View>
      );
  }
});

export const FarmRandomEventWorldSpot = memo(function FarmRandomEventWorldSpot({
  event,
  scale,
  active,
  onPress,
}: FarmRandomEventWorldSpotProps) {
  const reducedMotion = useReducedMotion();
  const awake = useAnimationActive(active);
  const animate = awake && !reducedMotion;

  const pulse = useSharedValue(0.25);
  const bob = useSharedValue(0.5);
  const shimmer = useSharedValue(0.5);

  useEffect(() => {
    if (!animate) {
      cancelAnimation(pulse);
      cancelAnimation(bob);
      cancelAnimation(shimmer);
      pulse.value = 0.25;
      bob.value = 0.5;
      shimmer.value = 0.5;
      return;
    }

    pulse.value = 0;
    bob.value = 0;
    shimmer.value = 0;

    pulse.value = withRepeat(
      withTiming(1, { duration: 1850, easing: Easing.out(Easing.quad) }),
      -1,
      false,
    );
    bob.value = withRepeat(
      withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
    shimmer.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 880, easing: Easing.inOut(Easing.quad) }),
        withTiming(0, { duration: 880, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      false,
    );

    return () => {
      cancelAnimation(pulse);
      cancelAnimation(bob);
      cancelAnimation(shimmer);
    };
  }, [animate, bob, pulse, shimmer]);

  const haloStyle = useAnimatedStyle(() => ({
    opacity: animate ? Math.max(0, 0.72 - pulse.value * 0.65) : 0.36,
    transform: [{ scale: animate ? 0.78 + pulse.value * 0.62 : 1 }],
  }));

  const point = WAYPOINTS[event.hotspot];
  const theme = PROP_THEMES[event.worldProp];
  const sceneMeta = EVENT_SCENE_META[event.sceneKey];

  const propSize = Math.round(28 * scale);
  const haloSize = Math.round(36 * scale);
  const centerX = point.x * scale;
  const centerY = (point.y - 6) * scale;
  const maxWidth = SCENE_SIZE.width * scale;
  const estimatedPillW = Math.min(126, Math.max(76, event.worldCallout.length * 10 + 34));
  const pillLeft = Math.max(6, Math.min(maxWidth - estimatedPillW - 6, centerX - estimatedPillW / 2));
  const pillTop = Math.max(8, centerY - propSize * 0.5 - 24);
  const zIndex = Math.min(420, Math.max(230, Math.round(point.y) + 50));

  return (
    <View
      pointerEvents="box-none"
      style={[
        StyleSheet.absoluteFill,
        { zIndex },
      ]}
    >
      {/* 柔和脉冲光环与动态实景道具 */}
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          left: centerX - haloSize / 2,
          top: centerY - haloSize / 2,
          width: haloSize,
          height: haloSize,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              width: haloSize,
              height: haloSize,
              borderRadius: haloSize / 2,
              backgroundColor: theme.halo,
              borderWidth: 1.5,
              borderColor: theme.ring,
            },
            haloStyle,
          ]}
        />
        <FarmPressable
          accessibilityRole="button"
          accessibilityLabel={`前往奇遇：${event.title}`}
          hitSlop={4}
          onPress={onPress}
          style={{
            width: propSize,
            height: propSize,
            alignItems: 'center',
            justifyContent: 'center',
          }}
          pressScale={0.94}
        >
          <WorldPropGraphic
            prop={event.worldProp}
            size={propSize}
            pulse={pulse}
            bob={bob}
            shimmer={shimmer}
          />
        </FarmPressable>
      </View>

      {/* 紧凑可点击标签按钮 */}
      <FarmPressable
        accessibilityRole="button"
        accessibilityLabel={`${event.worldCallout}，点击开启奇遇`}
        hitSlop={6}
        onPress={onPress}
        style={[
          styles.calloutPill,
          {
            left: pillLeft,
            top: pillTop,
            maxWidth: estimatedPillW,
            backgroundColor: theme.pillBg,
            borderColor: sceneMeta?.accent ?? theme.pillBorder,
          },
        ]}
        pressScale={0.96}
      >
        <View style={[styles.dot, { backgroundColor: theme.dot }]}>
          <Ionicons name={theme.icon} size={9.5} color="#FFFDF8" />
        </View>
        <FarmText numberOfLines={1} style={[styles.calloutText, { color: theme.text }]}>
          {event.worldCallout}
        </FarmText>
        <Ionicons name="chevron-forward" size={11} color={theme.text} />
      </FarmPressable>
    </View>
  );
});

const styles = StyleSheet.create({
  calloutPill: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 4,
    paddingRight: 6,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1.2,
    borderBottomWidth: 2,
    shadowColor: '#2A1D0F',
    shadowOpacity: 0.24,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 5,
  },
  dot: {
    width: 15,
    height: 15,
    borderRadius: 7.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calloutText: {
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: '800',
    flexShrink: 1,
  },
});
