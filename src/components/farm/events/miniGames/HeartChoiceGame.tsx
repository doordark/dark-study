import { useCallback, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { AtlasSprite } from '@/components/AtlasSprite';
import { playSfx, risingRate } from '@/services/soundEffects';
import { bumpHaptic, successHaptic, tapHaptic } from '@/utils/haptics';
import { FarmPersonSprite } from '../../FarmPersonSprite';
import { FarmPressable, FarmText as Text } from '../../FarmSkin';
import { computeStars, MiniGameShell, useLatestRef, useManagedTimers, type MiniGameProps } from './shared';

const MG_PROPS_SPRITES = require('../../../../../assets/images/farm-events/mg-props-sprites.png');
const STUDY_DESK_BG = require('../../../../../assets/images/farm-events/mg-study-desk.webp');
const PORCH_NIGHT_BG = require('../../../../../assets/images/farm-events/event-porch-night-rain.webp');

interface PorchAct {
  prompt: string;
  speaker: 'door' | 'gu';
  actions: { label: string; reply: string; resonance: number }[];
}

const PORCH_ACTS: readonly PorchAct[] = [
  {
    prompt: '夜风凉了下来，door 和顾并肩站在木屋门廊聊着白天菜田的趣事……',
    speaker: 'gu',
    actions: [
      { label: '递两杯热牛奶', reply: '顾笑着接过杯子：“正好有点口渴，你也喝点暖暖手。”', resonance: 2 },
      { label: '拿件外套轻轻披上', reply: 'door 忙把外套往顾肩上拢了拢，冲你竖起大拇指。', resonance: 2 },
    ],
  },
  {
    prompt: '廊下风灯被夜风轻轻吹晃，聊到三个孩子近来的趣事，两人笑意更浓了。',
    speaker: 'door',
    actions: [
      { label: '拨亮暖黄门灯', reply: '暖光洒在石阶上，door 笑道：“有这盏灯在，夜里回来也踏实。”', resonance: 2 },
      { label: '靠在栏杆静静听聊', reply: '你听着他们聊小八画地图、玉洁唱歌和唯刚找鱼，心里软软的。', resonance: 1 },
    ],
  },
  {
    prompt: '夜深星河沉沉垂落，门廊边也该各自回屋歇息啦。',
    speaker: 'gu',
    actions: [
      { label: '轻声道句晚安', reply: '顾温柔点头：“晚安，明天太阳出来咱们再一起看菜苗。”', resonance: 2 },
      { label: '约好明早一起喝茶', reply: 'door 乐呵呵摆手：“一言为定，明天我早起烧水！”', resonance: 2 },
    ],
  },
];

const LEDGER_AUDIT_ACTS: readonly PorchAct[] = [
  {
    prompt: '第一组单据是清晨送去集市的嫩菜和麦穗，顾皱眉翻着秤单：“总重好像少算了半筐……”',
    speaker: 'gu',
    actions: [
      { label: '逐条核对秤重与单价', reply: '你一笔笔对照筐数，果然发现一筐白萝卜漏记了进货价！顾松了口气。', resonance: 1 },
      { label: '先在页角画个问号跳过', reply: 'door 点点头：“先标记一下，等会儿再回来回头对吧。”', resonance: 0 },
    ],
  },
  {
    prompt: '第二组是午后摊主的回执条，油墨有点模糊，door 戴上眼镜凑在风灯下仔细辨认。',
    speaker: 'door',
    actions: [
      { label: '举近风灯对照流水号', reply: '灯光一照，door 乐了：“看清了！这张单子把小数点点错了一位！”', resonance: 1 },
      { label: '按大致印象估算尾数', reply: '顾笑着摆手：“估算容易差几块钱，待会还得再核一遍呢。”', resonance: 0 },
    ],
  },
  {
    prompt: '最后一组是傍晚收摊时的零钱找零与损耗记录，理清这页就能彻底合上账本啦。',
    speaker: 'gu',
    actions: [
      { label: '核验零钱袋与损耗票据', reply: '三组单据严丝合缝！顾合上账本笑道：“有你帮着对账，心里一下亮堂多了。”', resonance: 1 },
      { label: '先倒杯热茶劝大家明早再算', reply: 'door 接过热茶：“行，先理出个大概，剩下明天去集市再对。”', resonance: 0 },
    ],
  },
];

export function HeartChoiceGame({ event, onComplete }: MiniGameProps) {
  const cfg = event.mechanic;
  const isLedgerAudit = cfg.variant === 'ledger_audit';
  const acts = isLedgerAudit ? LEDGER_AUDIT_ACTS : PORCH_ACTS;
  const twoStar = cfg.twoStarThreshold || (isLedgerAudit ? 2 : 3);
  const threeStar = cfg.threeStarThreshold || (isLedgerAudit ? 3 : 5);

  const [actIdx, setActIdx] = useState(0);
  const [resonance, setResonance] = useState(0);
  const [replyText, setReplyText] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ stars: 1 | 2 | 3; text: string } | null>(null);

  const resonanceRef = useRef(0);
  const finishedRef = useRef(false);
  const onCompleteRef = useLatestRef(onComplete);
  const { addTimeout, clearAll } = useManagedTimers();

  const finishGame = useCallback(
    (finalScore: number, skipped = false) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      clearAll();
      if (skipped) {
        onCompleteRef.current({
          stars: 1,
          score: 0,
          skipped: true,
          summary: '已跳过互动，直接进入剧情选择',
        });
        return;
      }
      const stars = isLedgerAudit
        ? computeStars(finalScore, twoStar, threeStar)
        : (Math.max(2, computeStars(finalScore, twoStar, threeStar)) as 2 | 3);
      successHaptic();
      playSfx(isLedgerAudit ? 'farm_level_up' : 'farm_sleep', { volume: 0.68 });
      const text = isLedgerAudit
        ? stars === 3
          ? '三组送货单据全部核准，漏记账目一目了然！'
          : stars === 2
            ? '关键账单已基本对清，可以决定下一步怎么处理！'
            : '已大致标记出可疑单据，先决定今晚的处理方案吧！'
        : stars === 3
          ? '三幕门廊夜话暖意融融，共鸣拉满！'
          : '在温馨的晚安声中结束了门廊夜话！';
      setBanner({ stars, text });
      addTimeout(() => {
        onCompleteRef.current({ stars, score: finalScore, summary: text });
      }, 650);
    },
    [addTimeout, clearAll, isLedgerAudit, onCompleteRef, threeStar, twoStar],
  );

  const handleAction = (action: PorchAct['actions'][number]) => {
    if (finishedRef.current || replyText) return;
    const nextResonance = resonanceRef.current + action.resonance;
    resonanceRef.current = nextResonance;
    setResonance(nextResonance);
    setReplyText(action.reply);

    bumpHaptic();
    playSfx('whale_cute_comfort', {
      rate: risingRate(actIdx, 0.06, 0.96, 1.15),
      ignoreCooldown: true,
    });

    addTimeout(() => {
      setReplyText(null);
      if (actIdx + 1 >= acts.length) {
        finishGame(nextResonance, false);
      } else {
        setActIdx(i => i + 1);
      }
    }, 1050);
  };

  const act = acts[actIdx] ?? acts[0];
  const starsPreview = isLedgerAudit
    ? computeStars(resonance, twoStar, threeStar)
    : (Math.max(2, computeStars(resonance, twoStar, threeStar)) as 2 | 3);

  return (
    <MiniGameShell
      title={cfg.title}
      instruction={cfg.instruction}
      actionHint={
        isLedgerAudit
          ? `第 ${actIdx + 1}/${acts.length} 组单据 · 核准 ${resonance}/${threeStar}`
          : `第 ${actIdx + 1}/${acts.length} 幕夜话 · 共鸣度 ${resonance}/${threeStar}`
      }
      scoreLabel={isLedgerAudit ? `核准 ${resonance}/${threeStar}` : `共鸣 ${resonance}/${threeStar}`}
      starsPreview={starsPreview}
      progressRatio={(actIdx + (replyText ? 1 : 0)) / acts.length}
      accent="#E2A452"
      completedBanner={banner}
      onSkip={() => {
        tapHaptic();
        finishGame(0, true);
      }}
    >
      <View
        style={{
          padding: 14,
          backgroundColor: '#1E253D',
          gap: 12,
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <Image
          accessible={false}
          source={isLedgerAudit ? STUDY_DESK_BG : PORCH_NIGHT_BG}
          resizeMode="cover"
          fadeDuration={0}
          style={[StyleSheet.absoluteFill, { opacity: 0.42 }]}
        />
        {/* 门廊夜色角色互动区 */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            padding: 10,
            borderRadius: 14,
            backgroundColor: 'rgba(22, 26, 44, 0.78)',
            borderWidth: 1,
            borderColor: 'rgba(244, 200, 120, 0.36)',
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>
            <FarmPersonSprite
              who="door"
              emotionPose={
                isLedgerAudit
                  ? replyText
                    ? 'happy'
                    : act.speaker === 'door'
                      ? 'neutral'
                      : 'sad'
                  : act.speaker === 'door'
                    ? 'happy'
                    : 'shy'
              }
              size={44}
              centered
            />
            <FarmPersonSprite
              who="gu"
              emotionPose={
                isLedgerAudit
                  ? replyText
                    ? 'happy'
                    : act.speaker === 'gu'
                      ? 'sad'
                      : 'neutral'
                  : act.speaker === 'gu'
                    ? 'happy'
                    : 'shy'
              }
              size={44}
              centered
            />
          </View>
          <Text style={{ flex: 1, fontSize: 12.5, lineHeight: 19, color: '#FFF4DC' }}>
            {replyText ?? act.prompt}
          </Text>
          <AtlasSprite
            source={MG_PROPS_SPRITES}
            columns={4}
            rows={4}
            column={3}
            row={3}
            width={28}
            height={28}
          />
        </View>

        {/* 暖心互动动作按钮 */}
        <View style={{ gap: 8 }}>
          {act.actions.map(item => (
            <FarmPressable
              key={item.label}
              accessibilityRole="button"
              disabled={Boolean(replyText)}
              onPress={() => handleAction(item)}
              style={{
                paddingVertical: 11,
                paddingHorizontal: 14,
                borderRadius: 12,
                backgroundColor: replyText
                  ? 'rgba(255, 244, 214, 0.16)'
                  : '#FFF4DA',
                borderWidth: 1.5,
                borderBottomWidth: 2.5,
                borderColor: '#DFB66F',
                alignItems: 'center',
              }}
              pressedStyle={{ backgroundColor: '#EBC27A' }}
            >
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: '800',
                  color: replyText ? '#BEB29D' : '#4B3923',
                }}
              >
                {item.label}
              </Text>
            </FarmPressable>
          ))}
        </View>
      </View>
    </MiniGameShell>
  );
}
