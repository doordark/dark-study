import type { WaypointId } from '@/constants/farmMap';
import type { FarmEmotionDelta, FarmEmotionPose } from './farmEmotion';
import { RESIDENTS, type ResidentId } from './farmLife';
import type { FarmPeriod, FarmWeather } from './farmTown';
import type { VisitorId } from './farmVisitors';

export type RandomEventSceneKey =
  | 'meadow_butterflies'
  | 'coop_haystack'
  | 'plaza_stage'
  | 'pond_day'
  | 'porch_rain'
  | 'porch_night_rain'
  | 'forest_mushrooms'
  | 'rainbow_meadow'
  | 'night_starpond'
  | 'winter_hearth'
  | 'winter_fields';

export type RandomEventWorldProp =
  | 'butterflies'
  | 'hay_sparkle'
  | 'music_notes'
  | 'golden_koi'
  | 'bamboo_pipe'
  | 'treasure_note'
  | 'soup_steam'
  | 'mushrooms'
  | 'pond_ripples'
  | 'rain_canopy'
  | 'water_puddle'
  | 'double_rainbow'
  | 'tea_table'
  | 'fireflies'
  | 'meteor_glow'
  | 'porch_lantern';

export type RandomEventMechanicKind =
  | 'catch_tap'
  | 'rhythm_beat'
  | 'forage_search'
  | 'craft_puzzle'
  | 'cozy_stir'
  | 'camera_snap'
  | 'heart_choice';

export type RandomEventStars = 1 | 2 | 3;

export interface RandomEventBeat {
  speaker: ResidentId | 'dafeiyu' | 'narrator';
  emotion: FarmEmotionPose;
  line: string;
}

export interface RandomEventMechanicConfig {
  kind: RandomEventMechanicKind;
  variant: string;
  title: string;
  instruction: string;
  actionHint: string;
  durationSec: number;
  targetCount: number;
  twoStarThreshold: number;
  threeStarThreshold: number;
}

export interface RandomEventAlbumMoment {
  resident: ResidentId;
  title: string;
  quote: string;
}

export interface RandomEventRecord {
  firstAt: number;
  lastAt: number;
  count: number;
  bestStars: RandomEventStars;
  unlockedChoices: string[];
}

export interface RandomEventMilestone {
  count: number;
  title: string;
  coins: number;
  compost: number;
}

export interface ScaledRandomEventReward {
  coins: number;
  compost: number;
  waterRefill: number;
  growthBoostMinutes: number;
  affinityDelta: number;
  toolWearDelta: number;
  emotionDelta: FarmEmotionDelta;
  stars: RandomEventStars;
  perfectTriggered: boolean;
  riskFailed: boolean;
  outcomeText: string;
}

export interface RandomEventRiskBranch {
  failChance: number;
  failOutcomeText: string;
  failCoinsDelta?: number;
  failWearDelta?: number;
  failEmotionDelta?: FarmEmotionDelta;
}

export interface FarmRandomEventChoice {
  id: string;
  label: string;
  tone: 'sage' | 'amber' | 'paper';
  outcomeText: string;
  coins?: number;
  compost?: number;
  waterRefill?: number;
  growthBoostMinutes?: number;
  affinityDelta?: number;
  toolWearDelta?: number;
  risk?: RandomEventRiskBranch;
  emotionDelta: FarmEmotionDelta;
  rumorTitle?: string;
  rumorDetail?: string;
}

export interface FarmRandomEventDef {
  id: string;
  title: string;
  summary: string;
  badge: string;
  weather: 'clear' | 'rain' | 'rainbow' | 'any';
  timeOfDay: 'day' | 'night' | 'any';
  /** 允许出现的季节索引（0=春 1=夏 2=秋 3=冬），省略代表四季皆宜 */
  seasons?: readonly (0 | 1 | 2 | 3)[];
  /** 是否要求参与居民至少有一人未熟睡（默认 true；深夜炉火/夜话/对账类可设为 false） */
  requireAwake?: boolean;
  hotspot: WaypointId;
  participants: ResidentId[];
  /** 若当前正好该访客在场，可提升出现权重并触发联动彩蛋 */
  preferredVisitor?: VisitorId;
  sceneKey: RandomEventSceneKey;
  worldProp: RandomEventWorldProp;
  worldCallout: string;
  introBeats: RandomEventBeat[];
  mechanic: RandomEventMechanicConfig;
  perfectReaction: string;
  albumMoment?: RandomEventAlbumMoment;
  choices: [FarmRandomEventChoice, FarmRandomEventChoice, ...FarmRandomEventChoice[]];
}

export interface FarmRandomEventState {
  activeEventId: string | null;
  activeTriggeredAt: number;
  lastResolvedAt: number;
  recentIds: string[];
  resolvedCount: number;
  records?: Partial<Record<string, RandomEventRecord>>;
  claimedMilestones?: number[];
}

export const FARM_RANDOM_EVENTS: readonly FarmRandomEventDef[] = [
  // ── 晴天 / 微风事件 ──
  {
    id: 'golden_butterflies',
    title: '金翼蝴蝶群掠过菜田',
    summary: '成群金色小蝴蝶顺着微风落在新芽上，顾笑着喊大家来看这难得的春光。',
    badge: '晴日奇遇',
    weather: 'clear',
    timeOfDay: 'day',
    seasons: [0, 1],
    hotspot: 'farmCenter',
    participants: ['gu', 'xiaoba'],
    sceneKey: 'meadow_butterflies',
    worldProp: 'butterflies',
    worldCallout: '快来看！菜田里全是金蝴蝶！',
    introBeats: [
      { speaker: 'gu', emotion: 'happy', line: '快来看呀，风里飘过来好多金色小蝴蝶，全停在菜苗尖尖上了！' },
      { speaker: 'xiaoba', emotion: 'neutral', line: '别吓着它们……这飞行路线挺规整的，像在沿着田埂巡逻。' },
      { speaker: 'gu', emotion: 'happy', line: '轻手轻脚凑近点，咱们帮它们往花蕊多的菜畦引一引！' },
    ],
    mechanic: {
      kind: 'catch_tap',
      variant: 'butterflies',
      title: '轻引金蝶授粉',
      instruction: '轻点在花丛间飞舞的金色蝴蝶，引导它们落到菜畦花蕊上。',
      actionHint: '点击飞舞的金蝴蝶',
      durationSec: 14,
      targetCount: 8,
      twoStarThreshold: 5,
      threeStarThreshold: 8,
    },
    perfectReaction: '金蝴蝶群优雅地绕菜田翩跹一圈，花粉洒得均匀又饱满！',
    choices: [
      {
        id: 'pollinate',
        label: '轻手引导蝴蝶授粉',
        tone: 'sage',
        outcomeText: '蝴蝶绕着菜畦飞了一大圈，整片田地的作物都悄悄多长了一截！',
        growthBoostMinutes: 25,
        affinityDelta: 3,
        emotionDelta: { joy: 14, calm: 8, energy: 4, reason: '一起静静看金蝴蝶为菜田授粉' },
        rumorTitle: '金蝴蝶群光顾菜田',
        rumorDetail: '成群金翼蝴蝶帮菜田授了粉，顾说今年收成一定特别甜。',
      },
      {
        id: 'sketch',
        label: '陪小八速写蝶群',
        tone: 'paper',
        outcomeText: '小八迅速记下蝴蝶飞舞的轨迹画进了地图草稿，送了你一袋有机肥致谢。',
        compost: 1,
        affinityDelta: 4,
        emotionDelta: { joy: 12, social: 10, calm: 6, reason: '有人陪着记录菜田里的金蝴蝶' },
      },
    ],
  },
  {
    id: 'kunkun_treasure',
    title: '坤坤在草垛刨出亮晶晶的小包',
    summary: '坤坤咯咯叫着刨地，居然从鸡窝旁刨出一个系着麻绳的小布袋！',
    badge: '宠物惊喜',
    weather: 'clear',
    timeOfDay: 'day',
    hotspot: 'coop',
    participants: ['chicken', 'door'],
    sceneKey: 'coop_haystack',
    worldProp: 'hay_sparkle',
    worldCallout: '咕咕！草垛底下亮晶晶的！',
    introBeats: [
      { speaker: 'chicken', emotion: 'happy', line: '咕咕咕！快来看！坤坤刨草垛的时候爪子碰到了硬邦邦的宝贝！' },
      { speaker: 'door', emotion: 'happy', line: '哟，这麻绳布袋看着有些年头了，难不成真是咱们坤坤寻宝队长立大功？' },
      { speaker: 'chicken', emotion: 'shy', line: '咕！草垛里好像还藏着好几处反光的小物件，一起翻翻看！' },
    ],
    mechanic: {
      kind: 'forage_search',
      variant: 'haystack',
      title: '草垛翻宝大作战',
      instruction: '在鸡窝旁的草垛格子中翻找亮晶晶的小包裹，小心别惊到打盹的小石子堆。',
      actionHint: '点选草垛寻找闪光处',
      durationSec: 18,
      targetCount: 3,
      twoStarThreshold: 2,
      threeStarThreshold: 3,
    },
    perfectReaction: '三处藏宝点全部精准翻出，坤坤骄傲地把尾巴翘上了天！',
    choices: [
      {
        id: 'reward_kunkun',
        label: '摸头夸坤坤并整理布袋',
        tone: 'amber',
        outcomeText: '布袋里全是晒干的草籽与陈年谷壳，刚好堆出 2 份优质有机肥并催生作物 15 分钟！',
        compost: 2,
        growthBoostMinutes: 15,
        affinityDelta: 4,
        emotionDelta: { joy: 18, energy: 10, social: 8, reason: '刨出宝藏被大伙儿狠狠夸奖啦' },
        rumorTitle: '坤坤化身寻宝鸡王',
        rumorDetail: '坤坤在鸡窝旁刨出陈年谷袋，正骄傲地逢人就炫耀。',
      },
      {
        id: 'share_grain',
        label: '把布袋里的香谷全分给全家',
        tone: 'sage',
        outcomeText: 'door 乐呵呵收下坤坤的战利品分给大家，院子里笑成一团，好感大涨！',
        compost: 1,
        affinityDelta: 6,
        emotionDelta: { joy: 18, calm: 10, social: 14, reason: '和全家一起分享坤坤挖出的惊喜' },
      },
    ],
  },
  {
    id: 'yujie_street_concert',
    title: '玉洁在广场试唱新副歌',
    summary: '午后阳光正好，玉洁戴着半边耳机在广场轻声试唱汪苏泷的新歌，引来家人驻足。',
    badge: '广场欢歌',
    weather: 'clear',
    timeOfDay: 'day',
    hotspot: 'plaza',
    participants: ['yujie', 'gu', 'xiaoba'],
    sceneKey: 'plaza_stage',
    worldProp: 'music_notes',
    worldCallout: '广场试音中，快来帮玉洁打拍子！',
    introBeats: [
      { speaker: 'yujie', emotion: 'neutral', line: '咳……这段副歌的转音我练一上午了，今天状态绝对在线。' },
      { speaker: 'gu', emotion: 'happy', line: '唱得真亮堂！咱们在广场边站一排，替玉洁打拍子捧捧场！' },
      { speaker: 'yujie', emotion: 'shy', line: '喂喂别盯这么紧啊……不过节奏要是跟得准，我就破例加唱一段！' },
    ],
    mechanic: {
      kind: 'rhythm_beat',
      variant: 'concert',
      title: '广场副歌打拍子',
      instruction: '当音符光圈收缩到判定环时轻点节拍，为玉洁的午后舞台精准合拍！',
      actionHint: '踩准节拍点击光圈',
      durationSec: 16,
      targetCount: 8,
      twoStarThreshold: 5,
      threeStarThreshold: 7,
    },
    perfectReaction: '全场拍点严丝合缝，玉洁彻底唱嗨，高音稳稳飘过屋檐！',
    albumMoment: {
      resident: 'yujie',
      title: '广场午后安可',
      quote: '咳，刚那段高音其实挺稳的吧？只许鼓掌，不许笑话我耳尖红！',
    },
    choices: [
      {
        id: 'clap_encore',
        label: '带头鼓掌喊安可',
        tone: 'amber',
        outcomeText: '玉洁嘴上说“别起哄啦”，耳尖却红了，状态拉满又加唱了一段超稳高音，田里的苗仿佛都跟着精神了！',
        growthBoostMinutes: 20,
        affinityDelta: 5,
        emotionDelta: { joy: 18, social: 14, energy: 10, reason: '在广场唱歌收到热烈掌声和安可' },
        rumorTitle: '玉洁广场午后微型音乐会',
        rumorDetail: '玉洁一首副歌惊艳全场，连鸡窝边的坤坤都跟着拍翅膀。',
      },
      {
        id: 'pour_tea',
        label: '递上温花茶润润嗓',
        tone: 'sage',
        outcomeText: '玉洁接过热茶软下语气道谢，还顺手帮你灌满了水壶。',
        waterRefill: 6,
        affinityDelta: 4,
        emotionDelta: { joy: 14, calm: 10, social: 8, reason: '唱完歌立刻收到贴心的润嗓花茶' },
      },
    ],
  },
  {
    id: 'weigang_golden_koi',
    title: '池塘深处闪过一条发光锦鲤',
    summary: '唯刚猛地压低声音招手——池水里游过一条鳞片反光的超级大锦鲤！',
    badge: '池畔奇观',
    weather: 'clear',
    timeOfDay: 'day',
    seasons: [0, 1, 2],
    hotspot: 'pond',
    participants: ['weigang', 'door'],
    sceneKey: 'pond_day',
    worldProp: 'golden_koi',
    worldCallout: '嘘……池水里有发光大锦鲤！',
    introBeats: [
      { speaker: 'weigang', emotion: 'happy', line: '嘘……你快看水草边那道金光，鳞片反光得像小灯笼！' },
      { speaker: 'door', emotion: 'neutral', line: '好家伙，这体格比你平时钓上来的大鲤鱼还精神，赶紧拿手机对准水面！' },
      { speaker: 'weigang', emotion: 'shy', line: '等它游进光线最好的水波中心，咱们立刻抓拍一张留念！' },
    ],
    mechanic: {
      kind: 'camera_snap',
      variant: 'koi_snap',
      title: '屏息抓拍发光锦鲤',
      instruction: '观察发光锦鲤游过取景框甜点区的瞬间，按下快门定格高清身姿！',
      actionHint: '锦鲤入框时按快门',
      durationSec: 15,
      targetCount: 3,
      twoStarThreshold: 2,
      threeStarThreshold: 3,
    },
    perfectReaction: '快门完美定格锦鲤跃水金鳞，唯刚兴奋得差点忘了握紧小本本！',
    albumMoment: {
      resident: 'weigang',
      title: '池塘金鲤跃波',
      quote: '鳞片反光的那一秒我刚好屏息记下来了……今天池畔运气真好。',
    },
    choices: [
      {
        id: 'quiet_watch',
        label: '屏息陪唯刚记下鱼群规律',
        tone: 'sage',
        outcomeText: '唯刚兴奋地在小本本上推算出咬钩周期，慷慨分你 2 份高级鱼肥并顺手照看了菜田！',
        compost: 2,
        growthBoostMinutes: 15,
        affinityDelta: 5,
        emotionDelta: { joy: 20, energy: 10, calm: 6, reason: '观测到罕见发光锦鲤并记下规律' },
        rumorTitle: '池塘惊现发光大锦鲤',
        rumorDetail: '唯刚在池边亲眼见到发光锦鲤，正准备写一篇钓位分析。',
      },
      {
        id: 'toss_bait',
        label: '花 12 币撒把特制麦香窝料',
        tone: 'amber',
        outcomeText: '特制窝料引得锦鲤跃出水面溅起好运水花，全田加速成长 35 分钟！',
        coins: -12,
        growthBoostMinutes: 35,
        affinityDelta: 6,
        emotionDelta: { joy: 18, social: 12, reason: '发光锦鲤跃出水面溅起好运水花' },
      },
    ],
  },
  {
    id: 'door_sprinkler_hack',
    title: 'door 鼓捣出竹筒迷你滴灌器',
    summary: 'door 拿着几节竹筒和麻绳在田边比划，宣称要给菜地做个省力小发明。',
    badge: '极客农场',
    weather: 'clear',
    timeOfDay: 'day',
    seasons: [0, 1, 2],
    hotspot: 'farmLeft',
    participants: ['door', 'gu'],
    sceneKey: 'meadow_butterflies',
    worldProp: 'bamboo_pipe',
    worldCallout: '田边竹筒滴灌器正在调试中！',
    introBeats: [
      { speaker: 'door', emotion: 'happy', line: '理论通了！只要把这几节竹筒角度接顺，池水就能自动漫到西边菜畦！' },
      { speaker: 'gu', emotion: 'neutral', line: '主意是不错，就是接口那儿看着歪歪扭扭的，别待会儿水全漏到脚面上。' },
      { speaker: 'door', emotion: 'shy', line: '咳，这不是缺个副总工一起校对管路嘛，帮我把接头转到顺畅方向！' },
    ],
    mechanic: {
      kind: 'craft_puzzle',
      variant: 'bamboo',
      title: '竹筒水路接通术',
      instruction: '点击旋转每节竹筒弯头，让清凉池水从进水口一路畅通流向菜田！',
      actionHint: '点击旋转对齐竹筒接头',
      durationSec: 20,
      targetCount: 4,
      twoStarThreshold: 3,
      threeStarThreshold: 4,
    },
    perfectReaction: '水流沿着竹筒顺滑滴落土里一滴不漏，顾都忍不住拍手点赞！',
    choices: [
      {
        id: 'test_it',
        label: '一起试水调试竹筒',
        tone: 'sage',
        outcomeText: '清凉池水顺着竹筒均匀流进土里！水壶满格且全田加速成长 20 分钟。',
        waterRefill: 12,
        growthBoostMinutes: 20,
        affinityDelta: 4,
        emotionDelta: { joy: 16, energy: 8, social: 10, reason: '迷你竹筒滴灌器一次调试成功' },
        rumorTitle: 'door 造出农场竹筒滴灌器',
        rumorDetail: 'door 的手工小发明居然一次就成功，顾也忍不住夸他手巧。',
      },
      {
        id: 'cheer_tea',
        label: '叫上顾一起验收点评',
        tone: 'paper',
        outcomeText: '顾一边擦汗一边夸奖，door 难得有点害羞地挠头，顺手帮你把水壶添满并留了 1 份有机肥。',
        compost: 1,
        waterRefill: 6,
        affinityDelta: 4,
        emotionDelta: { joy: 14, calm: 10, social: 10, reason: '小发明得到了顾和客人的双倍认可' },
      },
    ],
  },
  {
    id: 'xiaoba_secret_note',
    title: '篱笆下发现小八藏的寻宝纸条',
    summary: '木篱笆缝里夹着一张手绘像素小地图，上面画着三个可爱箭头。',
    badge: '藏宝彩蛋',
    weather: 'clear',
    timeOfDay: 'day',
    hotspot: 'marketDoor',
    participants: ['xiaoba', 'yujie'],
    sceneKey: 'plaza_stage',
    worldProp: 'treasure_note',
    worldCallout: '篱笆缝里露出一张手绘地图！',
    introBeats: [
      { speaker: 'yujie', emotion: 'happy', line: '嘿！大哥这藏得也太隐蔽了吧，篱笆缝里塞着一张手绘小地图！' },
      { speaker: 'xiaoba', emotion: 'shy', line: '……本来想等你们自己路过发现的，上面标了三个暗格记号。' },
      { speaker: 'narrator', emotion: 'neutral', line: '纸条背面画着从石砖、木桩到长椅的顺序线索，按照提示一一寻踪吧。' },
    ],
    mechanic: {
      kind: 'forage_search',
      variant: 'treasure_map',
      title: '手绘路线寻踪',
      instruction: '根据小八地图上的线索标号，依次翻开隐藏着星标彩蛋的三处角落！',
      actionHint: '按线索排查隐藏角落',
      durationSec: 18,
      targetCount: 3,
      twoStarThreshold: 2,
      threeStarThreshold: 3,
    },
    perfectReaction: '三处秘密记号一气呵成找齐，小八嘴角忍不住悄悄翘了起来！',
    choices: [
      {
        id: 'follow_map',
        label: '按图索骥去长椅下找',
        tone: 'amber',
        outcomeText: '你在长椅石砖旁找到了小八藏好的 2 份草木灰肥料和一张手绘笑脸贴纸！',
        compost: 2,
        growthBoostMinutes: 15,
        affinityDelta: 5,
        emotionDelta: { joy: 18, social: 14, calm: 6, reason: '藏好的手绘寻宝彩蛋真的被人发现啦' },
      },
      {
        id: 'draw_reply',
        label: '在背面画个彩蛋回信',
        tone: 'paper',
        outcomeText: '小八看到回画嘴角扬起大大的弧度，悄悄放了 2 份有机肥在田头。',
        compost: 2,
        affinityDelta: 5,
        emotionDelta: { joy: 16, calm: 10, social: 12, reason: '收到客人用心画的寻宝回信' },
      },
    ],
  },

  // ── 雨天专属事件 ──
  {
    id: 'rain_ginger_soup',
    title: '屋檐下的暖胃姜枣热汤局',
    summary: '细雨淅淅沥沥打在瓦片上，顾熬了一大锅热腾腾的姜枣萝卜汤招呼大家避雨。',
    badge: '雨日暖心',
    weather: 'rain',
    timeOfDay: 'day',
    hotspot: 'houseDoor',
    participants: ['gu', 'door', 'weigang'],
    sceneKey: 'porch_rain',
    worldProp: 'soup_steam',
    worldCallout: '屋檐下煮好了热姜枣汤，快进来避雨！',
    introBeats: [
      { speaker: 'gu', emotion: 'happy', line: '雨丝凉飕飕的，快进屋檐下！锅里正熬着姜枣萝卜汤呢！' },
      { speaker: 'door', emotion: 'happy', line: '老远就闻着甜辣香味了，再慢熬几圈火候就彻底入味。' },
      { speaker: 'weigang', emotion: 'neutral', line: '我刚洗净生姜和红枣切好了，一起来帮妈妈把火候搅匀吧。' },
    ],
    mechanic: {
      kind: 'cozy_stir',
      variant: 'ginger_soup',
      title: '细雨文火熬姜汤',
      instruction: '按步骤投入生姜红枣，并轻柔匀节奏搅拌汤锅，熬出金亮暖胃的热汤！',
      actionHint: '投料后匀节奏搅拌',
      durationSec: 16,
      targetCount: 10,
      twoStarThreshold: 6,
      threeStarThreshold: 9,
    },
    perfectReaction: '一锅姜枣汤金黄透亮、暖香满屋檐，大家喝完浑身都冒着热气！',
    choices: [
      {
        id: 'drink_together',
        label: '端一碗坐在屋檐下听雨',
        tone: 'sage',
        outcomeText: '热汤下肚浑身暖和，全家在屋檐下聊得热火朝天，精力与好感齐刷刷上涨！',
        affinityDelta: 5,
        emotionDelta: { joy: 15, energy: 14, calm: 14, social: 12, reason: '下雨天在屋檐下喝到热腾腾的姜汤' },
        rumorTitle: '雨天屋檐姜汤茶话会',
        rumorDetail: '顾熬的雨天热汤香飘半个院子，大伙儿围在门口都不舍得走。',
      },
      {
        id: 'help_serve',
        label: '帮顾给躲雨的鸡窝也送点热食',
        tone: 'amber',
        outcomeText: '坤坤感动得咕咕直叫，顾笑眯眯塞给你 2 份厨房攒下的有机肥。',
        compost: 2,
        affinityDelta: 5,
        emotionDelta: { joy: 16, calm: 10, social: 12, reason: '雨天一起照顾好了院子里的每一个成员' },
      },
    ],
  },
  {
    id: 'rain_mushrooms',
    title: '湿润树根冒出一丛鲜白蘑菇',
    summary: '一场细雨过后，院子大树脚下圆滚滚地冒出了好多雪白可爱的小蘑菇！',
    badge: '雨润丰收',
    weather: 'rain',
    timeOfDay: 'day',
    seasons: [0, 1, 2],
    hotspot: 'pondBench',
    participants: ['gu', 'chicken'],
    sceneKey: 'forest_mushrooms',
    worldProp: 'mushrooms',
    worldCallout: '树根下冒出一丛白胖胖的小蘑菇！',
    introBeats: [
      { speaker: 'chicken', emotion: 'happy', line: '咕咕！大树脚下长出好多圆滚滚的小白伞，看着好鲜嫩！' },
      { speaker: 'gu', emotion: 'happy', line: '刚下过雨湿气足，挑那些伞盖舒展饱满的采进竹篮，小幼菇留给明天继续长。' },
    ],
    mechanic: {
      kind: 'forage_search',
      variant: 'mushrooms',
      title: '林间挑拣鲜白菇',
      instruction: '在树根湿润处翻找并采摘饱满熟透的白蘑菇，避开还太小的幼菇芽！',
      actionHint: '采摘饱满熟菇，跳过幼菇',
      durationSec: 18,
      targetCount: 4,
      twoStarThreshold: 3,
      threeStarThreshold: 4,
    },
    perfectReaction: '竹篮里装得满满当当全是肥嫩白蘑菇，一株小幼菇都没伤着！',
    choices: [
      {
        id: 'harvest_mushrooms',
        label: '碰运气挑鲜菇熬汤（有风险）',
        tone: 'amber',
        outcomeText: '眼光毒辣挑出的全是鲜甜好菇！卖掉余料赚 16 dark币还攒出 1 份菌肥！',
        coins: 16,
        compost: 1,
        affinityDelta: 3,
        risk: {
          failChance: 0.35,
          failOutcomeText: '哎呀混进了两朵苦味杂菇，全员喝完皱眉喝茶解腻，花了 10 dark币买甘草调理！',
          failCoinsDelta: -10,
          failEmotionDelta: { joy: -8, energy: -8, calm: -4, reason: '蘑菇没挑仔细差点吃坏肚子' },
        },
        emotionDelta: { joy: 14, energy: 6, reason: '雨天意外收获满满一篮嫩白蘑菇' },
      },
      {
        id: 'make_compost',
        label: '留一部分滋养菜田土壤',
        tone: 'sage',
        outcomeText: '雨水和菌落让土地格外肥沃，菜田作物齐齐加速成长 30 分钟！',
        growthBoostMinutes: 30,
        compost: 1,
        affinityDelta: 3,
        emotionDelta: { joy: 12, calm: 10, reason: '雨后菌肥让菜苗喝足了养分' },
      },
    ],
  },
  {
    id: 'rain_pond_bubbles',
    title: '雨滴敲出池塘鱼群大活跃',
    summary: '细雨给池水溶入了满满氧气，水面到处是小鱼吐泡泡的涟漪，唯刚眼睛都亮了。',
    badge: '雨中观鱼',
    weather: 'rain',
    timeOfDay: 'day',
    seasons: [0, 1, 2],
    hotspot: 'pond',
    participants: ['weigang', 'xiaoba'],
    sceneKey: 'pond_day',
    worldProp: 'pond_ripples',
    worldCallout: '水面泡泡连成一串，鱼群全出来啦！',
    introBeats: [
      { speaker: 'weigang', emotion: 'happy', line: '雨滴溶氧量高，池鱼全浮上换气吐泡泡了，连浮漂都跟着有节奏晃！' },
      { speaker: 'xiaoba', emotion: 'neutral', line: '水纹一圈套一圈像节拍器一样……踩准水波节奏，能听清鱼群游向哪边。' },
    ],
    mechanic: {
      kind: 'rhythm_beat',
      variant: 'bubbles',
      title: '雨滴水波协奏',
      instruction: '跟随池面雨滴涟漪的扩散节奏轻点水波，测出鱼群最活跃的方位！',
      actionHint: '踩准涟漪扩散点按',
      durationSec: 16,
      targetCount: 8,
      twoStarThreshold: 5,
      threeStarThreshold: 7,
    },
    perfectReaction: '涟漪和水声像奏出一曲雨夜圆舞曲，鱼群欢快地聚到池边！',
    choices: [
      {
        id: 'shelter_fish',
        label: '撑伞陪唯刚树荫下观漂',
        tone: 'sage',
        outcomeText: '两人在雨声里默契看懂了鱼群动向，心情平静又满足，唯刚分你 1 份鱼肥！',
        compost: 1,
        growthBoostMinutes: 15,
        affinityDelta: 5,
        emotionDelta: { joy: 16, calm: 14, social: 10, reason: '有人撑伞陪自己在雨天看鱼漂' },
      },
      {
        id: 'collect_rainwater',
        label: '趁机把水壶接满清甜雨水',
        tone: 'paper',
        outcomeText: '雨水清凉又养苗，水壶瞬间满格，田里的作物也多长了一截。',
        waterRefill: 12,
        growthBoostMinutes: 15,
        affinityDelta: 2,
        emotionDelta: { joy: 10, calm: 8, reason: '接了满满一壶清甜的雨水' },
      },
    ],
  },
  {
    id: 'rain_canopy_repair',
    title: '集市雨棚角有点漏水啦',
    summary: '雨势忽大，集市摊口的布棚一角积了水往下滴答，玉洁和 door 正找木棍撑起。',
    badge: '雨中协力',
    weather: 'rain',
    timeOfDay: 'day',
    hotspot: 'marketDoor',
    participants: ['door', 'yujie'],
    sceneKey: 'porch_rain',
    worldProp: 'rain_canopy',
    worldCallout: '集市雨棚角积水了，快来搭把手！',
    introBeats: [
      { speaker: 'yujie', emotion: 'angry', line: '哇这阵风也太猛了，棚角那根绳扣松掉一直在滴水！' },
      { speaker: 'door', emotion: 'neutral', line: '别慌，我先用木撑杆顶住积水包，咱们把四角的防风绳扣一一拉紧固定！' },
    ],
    mechanic: {
      kind: 'craft_puzzle',
      variant: 'canopy',
      title: '急雨加固布棚绳扣',
      instruction: '按顺序点击拉紧松脱的 4 处棚角绳扣，排空积水稳住集市布棚！',
      actionHint: '依次拉紧四处松脱绳扣',
      durationSec: 18,
      targetCount: 4,
      twoStarThreshold: 3,
      threeStarThreshold: 4,
    },
    perfectReaction: '四根防风绳扣绷得笔直利落，棚顶积水顺畅滑落，滴水不漏！',
    choices: [
      {
        id: 'fix_together',
        label: '拿自己工具冒雨强行拉紧绳扣',
        tone: 'sage',
        outcomeText: '三人合力把雨棚修得稳稳当当，只是你的背包和工具被雨水打湿磨损了少许。',
        toolWearDelta: 10,
        affinityDelta: 6,
        emotionDelta: { joy: 14, energy: -4, calm: 12, social: 12, reason: '雨中合力修好雨棚超有成就感' },
        rumorTitle: '雨中抢修集市雨棚成功',
        rumorDetail: 'door、玉洁和客人冒雨修好了漏水雨棚，摊主们直夸靠谱。',
      },
      {
        id: 'hand_towels',
        label: '花 10 币买干毛巾和热姜茶递给大家',
        tone: 'paper',
        outcomeText: '玉洁擦干眼镜嘴硬说“才没淋湿”，喝完热茶心里暖乎乎的，还避免了工具淋雨磨损。',
        coins: -10,
        affinityDelta: 6,
        emotionDelta: { joy: 18, calm: 14, social: 14, reason: '淋雨后立刻收到干毛巾和热茶，心里暖暖的' },
      },
    ],
  },
  {
    id: 'dafeiyu_rain_splash',
    title: '大肥鱼在雨地里开心踩水花',
    summary: '别人都在屋檐下躲雨，蓝发鲸鱼小女仆却甩着尾巴在院子水洼里欢快地接雨滴！',
    badge: '鲸鱼雨戏',
    weather: 'rain',
    timeOfDay: 'day',
    seasons: [0, 1, 2],
    hotspot: 'plaza',
    participants: ['gu', 'chicken'],
    preferredVisitor: 'dafeiyu',
    sceneKey: 'plaza_stage',
    worldProp: 'water_puddle',
    worldCallout: '广场水洼有人在甩尾巴踩水花！',
    introBeats: [
      { speaker: 'dafeiyu', emotion: 'happy', line: '哼哼~ 只有旱鸭子才躲雨呢！下雨天的水洼明明是本姑娘的主场！' },
      { speaker: 'chicken', emotion: 'happy', line: '咕咕！水花溅起来亮晶晶的，坤坤也想跟着拍翅膀！' },
      { speaker: 'gu', emotion: 'happy', line: '这俩活宝真是闹腾又可爱，干脆陪她们一块儿接几朵好运水花吧！' },
    ],
    mechanic: {
      kind: 'catch_tap',
      variant: 'splash',
      title: '鲸鱼雨中踩水花',
      instruction: '点击广场上四处蹦跳飞溅的亮晶晶水花球，和大肥鱼一起玩出连击节奏！',
      actionHint: '点击飞溅的水花泡泡',
      durationSec: 14,
      targetCount: 9,
      twoStarThreshold: 5,
      threeStarThreshold: 8,
    },
    perfectReaction: '蓝发鲸鱼小女仆开心地转出满院彩虹水雾，笑声响彻整个广场！',
    albumMoment: {
      resident: 'gu',
      title: '雨天水洼大作战',
      quote: '看这蓝头发小姑娘和坤坤踩水花笑成那样，真想把这阵雨留久一点。',
    },
    choices: [
      {
        id: 'splash_together',
        label: '陪她一起踩水花玩闹',
        tone: 'amber',
        outcomeText: '水花四溅笑声不断！鲸鱼尾开心得直摇，雨后灵气让全田作物加速 25 分钟！',
        growthBoostMinutes: 25,
        affinityDelta: 6,
        emotionDelta: { joy: 22, energy: 12, social: 14, reason: '在雨天水洼里一起踩水花玩疯啦' },
        rumorTitle: '院子里的雨中踩水花派对',
        rumorDetail: '下雨天院子里笑声比晴天还大，蓝发鲸鱼姑娘把大家都逗乐了。',
      },
      {
        id: 'warm_rice_treat',
        label: '端碗热腾腾的白米饭迎她进檐',
        tone: 'sage',
        outcomeText: '热米饭香气瞬间俘获鲸鱼娘，她一边干饭一边把水壶帮你灌得满满当当！',
        waterRefill: 12,
        compost: 1,
        affinityDelta: 6,
        emotionDelta: { joy: 20, calm: 12, energy: 14, reason: '雨天吃到了香喷喷的热白米饭' },
      },
    ],
  },

  // ── 雨后彩虹事件 ──
  {
    id: 'rainbow_wish',
    title: '天边挂起澄澈双彩虹',
    summary: '阵雨刚停，一道亮晶晶的双彩虹横跨农场木屋与池塘，所有家人都跑出屋檐仰望！',
    badge: '彩虹奇景',
    weather: 'rainbow',
    timeOfDay: 'day',
    hotspot: 'plaza',
    participants: ['door', 'gu', 'xiaoba', 'yujie', 'weigang'],
    sceneKey: 'rainbow_meadow',
    worldProp: 'double_rainbow',
    worldCallout: '快出来看！天边挂起双彩虹了！',
    introBeats: [
      { speaker: 'gu', emotion: 'happy', line: '雨停啦，快看屋顶那边——是整整两道亮晶晶的大彩虹！' },
      { speaker: 'yujie', emotion: 'happy', line: '哇全员集合了！站好队形别眨眼，这么罕见的天色必须拍张大片！' },
      { speaker: 'door', emotion: 'happy', line: '大家往中间靠靠，等双彩虹光线最澄澈的那一瞬按下快门！' },
    ],
    mechanic: {
      kind: 'camera_snap',
      variant: 'rainbow_photo',
      title: '双彩虹全家福定格',
      instruction: '等全家人都笑眯眯进入最佳取景框中心时按下快门，留住澄澈双彩虹！',
      actionHint: '全家对齐甜点框按快门',
      durationSec: 15,
      targetCount: 3,
      twoStarThreshold: 2,
      threeStarThreshold: 3,
    },
    perfectReaction: '咔嚓三连拍张张笑容灿烂，双彩虹宛如画框正正好环绕全家人！',
    albumMoment: {
      resident: 'door',
      title: '双彩虹全家福',
      quote: '一二三茄子——这一刻全家都在镜头里笑得这么亮，比任何代码都值得珍藏。',
    },
    choices: [
      {
        id: 'family_photo',
        label: '花 18 币洗印装裱全家彩虹合照',
        tone: 'amber',
        outcomeText: '快门咔嚓一声留住最亮眼的笑容，精装相框摆进小屋后，全员心情和好感暴涨！',
        coins: -18,
        affinityDelta: 8,
        emotionDelta: { joy: 28, energy: 14, calm: 16, social: 20, reason: '在双彩虹下拍到并装裱了超温馨的全家福' },
        rumorTitle: '双彩虹下的农场全家福',
        rumorDetail: '全家人在双彩虹下拍了一张珍贵合影，装裱挂进了小屋客厅。',
      },
      {
        id: 'rainbow_dew',
        label: '收集叶片上的彩虹露珠浇田',
        tone: 'sage',
        outcomeText: '晶莹露珠洒满农田，所有作物瞬间吸饱灵气加速成长 45 分钟！',
        growthBoostMinutes: 45,
        waterRefill: 12,
        affinityDelta: 4,
        emotionDelta: { joy: 18, calm: 12, reason: '用彩虹露珠滋润了整片菜田' },
      },
    ],
  },
  {
    id: 'rainbow_tea_party',
    title: '彩虹下的池畔茶点分享',
    summary: '雨后空气清甜，顾把刚出炉的麦香小饼端到长椅上，招呼大家趁着彩虹还在吃点心。',
    badge: '雨后茶歇',
    weather: 'rainbow',
    timeOfDay: 'day',
    hotspot: 'pondBench',
    participants: ['gu', 'yujie', 'weigang'],
    sceneKey: 'rainbow_meadow',
    worldProp: 'tea_table',
    worldCallout: '长椅边摆好了彩虹茶点，快过来坐！',
    introBeats: [
      { speaker: 'gu', emotion: 'happy', line: '刚出炉的麦香小饼配花果茶，趁彩虹还挂在池塘上方，都来长椅歇一歇！' },
      { speaker: 'yujie', emotion: 'happy', line: '我要最酥的那块草莓饼！还要加一勺蜂蜜茶！' },
      { speaker: 'weigang', emotion: 'shy', line: '那个……我就喝一杯温热的清茶就好，谢谢妈妈和客人。' },
    ],
    mechanic: {
      kind: 'cozy_stir',
      variant: 'tea_party',
      title: '池畔茶点心意递送',
      instruction: '看清每位家人头顶的点单心愿气泡，把刚泡好的茶点准确递到他们手中！',
      actionHint: '按家人点单匹配茶点',
      durationSec: 18,
      targetCount: 4,
      twoStarThreshold: 3,
      threeStarThreshold: 4,
    },
    perfectReaction: '茶点温度刚刚好，每个人都吃到了最合心意的那一口！',
    choices: [
      {
        id: 'join_tea',
        label: '坐下喝茶聊今天的新鲜事',
        tone: 'sage',
        outcomeText: '一口热茶一口甜点，大家把白天的疲惫一扫而空，还攒出 2 份精致肥料！',
        compost: 2,
        affinityDelta: 5,
        emotionDelta: { joy: 18, energy: 12, calm: 16, social: 14, reason: '在彩虹下享受了惬意的下午茶' },
      },
      {
        id: 'pack_snacks',
        label: '花 15 币添买点心打包留给晚归家人',
        tone: 'paper',
        outcomeText: '顾直夸你细心又大方，全员归家吃到点心暖意爆棚，还顺手给你备了 1 份肥料。',
        coins: -15,
        compost: 1,
        affinityDelta: 7,
        emotionDelta: { joy: 20, calm: 16, social: 16, reason: '贴心地给全家都添买了雨后茶点' },
      },
    ],
  },

  // ── 夜晚专属事件 ──
  {
    id: 'night_fireflies',
    title: '池塘芦苇丛升起漫天萤火虫',
    summary: '夜风轻拂，点点暖黄色的萤火虫从池畔芦苇间飘起，把整个院子映得像童话世界。',
    badge: '夏夜流萤',
    weather: 'clear',
    timeOfDay: 'night',
    seasons: [1, 2],
    hotspot: 'pond',
    participants: ['weigang', 'xiaoba'],
    sceneKey: 'night_starpond',
    worldProp: 'fireflies',
    worldCallout: '池塘芦苇边升起好多萤火虫！',
    introBeats: [
      { speaker: 'weigang', emotion: 'happy', line: '你快看芦苇梢那儿……好多萤火虫浮上来了，水面上全是金点点！' },
      { speaker: 'xiaoba', emotion: 'neutral', line: '夜晚这么安静，正好用玻璃小罐轻晃一下微光，把流萤聚成一圈看。' },
    ],
    mechanic: {
      kind: 'catch_tap',
      variant: 'fireflies',
      title: '夏夜轻聚流萤光',
      instruction: '轻点在芦苇与水面间闪灭的萤火虫，用温柔微光点亮夜晚的池塘！',
      actionHint: '轻触闪烁的萤火虫',
      durationSec: 15,
      targetCount: 9,
      twoStarThreshold: 5,
      threeStarThreshold: 8,
    },
    perfectReaction: '漫天萤火虫如星河落入池塘倒影，夜晚的温柔把整座院子包裹起来！',
    albumMoment: {
      resident: 'xiaoba',
      title: '芦苇畔的夏夜流萤',
      quote: '不用说话也很安心，今晚的萤火虫我回家要画进全景图里。',
    },
    choices: [
      {
        id: 'watch_fireflies',
        label: '静静欣赏萤火虫飞舞',
        tone: 'sage',
        outcomeText: '星光与流萤倒映在水面上，夜晚的疲惫与 emo 瞬间被治愈得干干净净！',
        affinityDelta: 5,
        emotionDelta: { joy: 18, calm: 20, energy: 6, social: 8, reason: '夜里在池塘边看见了漫天萤火虫' },
        rumorTitle: '池塘夏夜萤火虫奇景',
        rumorDetail: '昨晚池塘边飘起了成片萤火虫，唯刚和小八看得都忘了时间。',
      },
      {
        id: 'lantern_walk',
        label: '提一盏小灯绕菜田散步',
        tone: 'amber',
        outcomeText: '借着温柔灯光顺便照看了夜苗，作物加快成长 25 分钟并攒了 1 份有机肥。',
        compost: 1,
        growthBoostMinutes: 25,
        affinityDelta: 4,
        emotionDelta: { joy: 14, calm: 14, reason: '伴着萤火虫微光夜巡菜田' },
      },
    ],
  },
  {
    id: 'night_meteor_wish',
    title: '一颗亮流星划过小屋屋顶',
    summary: '清朗的夜空突然划过一道银金色流星尾迹，院子里还没睡的人不约而同抬头许愿。',
    badge: '流星许愿',
    weather: 'clear',
    timeOfDay: 'night',
    hotspot: 'plaza',
    participants: ['door', 'gu', 'yujie'],
    sceneKey: 'night_starpond',
    worldProp: 'meteor_glow',
    worldCallout: '快抬头！屋顶上空划过流星雨了！',
    introBeats: [
      { speaker: 'yujie', emotion: 'happy', line: '哇快抬头！刚才那颗流星亮得差点把云层照穿，后面还有好几颗！' },
      { speaker: 'gu', emotion: 'happy', line: '别光顾着喊，趁流星划过夜空的那一秒赶紧把心愿接住！' },
      { speaker: 'door', emotion: 'happy', line: '今晚星空清透得很，咱们一人接一颗，全家的愿望都给它许满！' },
    ],
    mechanic: {
      kind: 'catch_tap',
      variant: 'meteor',
      title: '流星夜空接心愿',
      instruction: '点击划过小屋夜空的银金色流星尾迹，把闪亮的星愿收入掌心！',
      actionHint: '点击划过的流星',
      durationSec: 14,
      targetCount: 6,
      twoStarThreshold: 4,
      threeStarThreshold: 6,
    },
    perfectReaction: '六道银金流星余晖连成星弧，整座农场的夜空都在轻轻祝福你们！',
    choices: [
      {
        id: 'wish_harvest',
        label: '许愿全家安康、作物丰收',
        tone: 'amber',
        outcomeText: '微风仿佛听见了心愿，次日田里的作物长势大好，全员情绪暖融融！',
        growthBoostMinutes: 35,
        affinityDelta: 5,
        emotionDelta: { joy: 20, calm: 16, social: 10, reason: '在院子里一起对着流星许了愿' },
        rumorTitle: '农场夜空划过金色流星',
        rumorDetail: '昨晚屋顶上空划过一颗超亮的流星，听说许的愿特别灵验。',
      },
      {
        id: 'wish_lucky',
        label: '趁流星夜盲摸池边许愿坛（有风险）',
        tone: 'sage',
        outcomeText: '流星余光洒在门廊上，你在石阶旁居然真摸到了 20 枚旧幸运币！',
        coins: 20,
        affinityDelta: 4,
        risk: {
          failChance: 0.45,
          failOutcomeText: '黑灯瞎火没摸着宝贝还绊倒了门廊花盆，只好花 12 dark币赔一只新花盆！',
          failCoinsDelta: -12,
          failEmotionDelta: { joy: -4, calm: -6, reason: '黑夜里踢翻了门廊花盆' },
        },
        emotionDelta: { joy: 16, energy: 8, reason: '对着流星许愿收获满满好运' },
      },
    ],
  },
  {
    id: 'night_couple_porch',
    title: 'door 与 顾 门廊低声夜话',
    summary: '睡前两人披着外套站在木屋门廊吹风，聊着三个孩子的趣事和明天的菜园计划。',
    badge: '温馨夜话',
    weather: 'any',
    timeOfDay: 'night',
    requireAwake: false,
    hotspot: 'houseDoor',
    participants: ['door', 'gu'],
    sceneKey: 'night_starpond',
    worldProp: 'porch_lantern',
    worldCallout: '门廊暖灯亮着，陪爸妈说会儿夜话吧',
    introBeats: [
      { speaker: 'gu', emotion: 'happy', line: '三个孩子这会儿都安静下来了，门廊灯火一亮，风吹着真舒服。' },
      { speaker: 'door', emotion: 'happy', line: '你也别总记挂明天菜地和大家伙的伙食，今晚轮到咱们俩坐下歇口气。' },
      { speaker: 'narrator', emotion: 'neutral', line: '暖黄灯光洒在木廊台阶上，温柔地回应这份夜深时刻的牵挂吧。' },
    ],
    mechanic: {
      kind: 'heart_choice',
      variant: 'porch_talk',
      title: '门廊暖灯夜话',
      instruction: '陪伴门廊下轻声聊天的 door 与顾，在三幕暖心对话中挑出最贴心的小举动。',
      actionHint: '完成三幕暖心回应',
      durationSec: 20,
      targetCount: 3,
      twoStarThreshold: 2,
      threeStarThreshold: 3,
    },
    perfectReaction: '暖灯、热牛奶与轻声晚安交织在一起，门廊里满是家的踏实感！',
    albumMoment: {
      resident: 'gu',
      title: '木屋门廊的温柔灯火',
      quote: '孩子都睡踏实了，有你在院子里陪我们吹会儿晚风，心里真暖。',
    },
    choices: [
      {
        id: 'bring_warm_milk',
        label: '端两杯热牛奶陪他们聊会儿',
        tone: 'sage',
        outcomeText: '顾笑着接过杯子，door 拍拍你肩膀把攒的 2 份有机肥送给你，随后两人牵手回主卧休息。',
        compost: 2,
        affinityDelta: 6,
        emotionDelta: { joy: 18, calm: 18, social: 14, reason: '睡前和家人喝热牛奶聊了许多暖心话' },
      },
      {
        id: 'quiet_goodnight',
        label: '轻声道句晚安不打扰二人世界',
        tone: 'paper',
        outcomeText: '顾温柔回你一句“你也早点睡呀”，门廊灯火让人心里格外踏实，还顺手给你补了 4 次水。',
        waterRefill: 4,
        affinityDelta: 4,
        emotionDelta: { joy: 14, calm: 16, reason: '一句轻柔晚安让夜色更加温馨' },
      },
    ],
  },

  // ── 经营事故与风险事件 ──
  {
    id: 'hail_shed_repair',
    title: '突降冰雹砸弯菜棚支架',
    summary: '一阵急骤冷风夹着碎冰粒劈啪打在菜棚上，竹木支架发出嘎吱响声，必须立刻处理！',
    badge: '突发警报',
    weather: 'rain',
    timeOfDay: 'day',
    seasons: [0, 2, 3],
    hotspot: 'farmCenter',
    participants: ['door', 'gu'],
    sceneKey: 'porch_rain',
    worldProp: 'rain_canopy',
    worldCallout: '冰雹来了！菜棚支架快撑不住啦！',
    introBeats: [
      { speaker: 'gu', emotion: 'sad', line: '哎呀快来看，冰雹把边上的遮雨棚压弯了，再不顶住菜苗要遭殃！' },
      { speaker: 'door', emotion: 'neutral', line: '得赶紧决策：要么花钱买新防水棚布换上，要么拿随身工具硬顶着修！' },
    ],
    mechanic: {
      kind: 'craft_puzzle',
      variant: 'canopy',
      title: '急雨加固支架',
      instruction: '在冰雹砸塌棚顶前，迅速按顺序锁紧四根支撑木扣！',
      actionHint: '点击锁紧棚顶木扣',
      durationSec: 16,
      targetCount: 4,
      twoStarThreshold: 3,
      threeStarThreshold: 4,
    },
    perfectReaction: '支架及时稳住，棚顶再也没漏下一颗冰粒！',
    choices: [
      {
        id: 'buy_tarps',
        label: '花 24 币紧急购置加厚防水布',
        tone: 'amber',
        outcomeText: '花钱买到靠谱建材，菜棚瞬间固若金汤，全田顺带吸收冷露加速 15 分钟！',
        coins: -24,
        growthBoostMinutes: 15,
        affinityDelta: 4,
        emotionDelta: { joy: 8, calm: 12, social: 6, reason: '果断出钱换新棚布保住了菜田' },
      },
      {
        id: 'patch_with_tools',
        label: '用随身工具硬顶抢修（磨损 & 风险）',
        tone: 'paper',
        outcomeText: '省下了买棚布的钱，但你的水壶和背包在抢修时狠狠磕碰磨损了一截！',
        toolWearDelta: 18,
        affinityDelta: 2,
        risk: {
          failChance: 0.3,
          failOutcomeText: '临时木条没撑住还是裂了一道口子！不仅工具磨损 +18，还得再掏 12 dark币补修边角！',
          failCoinsDelta: -12,
          failWearDelta: 18,
          failEmotionDelta: { joy: -8, calm: -10, energy: -6, reason: '抢修失败还是破财又费神' },
        },
        emotionDelta: { joy: 2, energy: -8, reason: '冒着冰雹用工具硬扛抢修成功' },
      },
    ],
  },
  {
    id: 'sparrow_raid',
    title: '调皮麻雀群偷啄嫩菜苗',
    summary: '十几只肥嘟嘟的麻雀趁清晨没人在田边，正叽叽喳喳往下俯冲啄菜叶！',
    badge: '田间危机',
    weather: 'clear',
    timeOfDay: 'day',
    hotspot: 'farmRight',
    participants: ['chicken', 'xiaoba'],
    sceneKey: 'meadow_butterflies',
    worldProp: 'butterflies',
    worldCallout: '咕咕！麻雀群飞来偷菜叶啦！',
    introBeats: [
      { speaker: 'chicken', emotion: 'angry', line: '咕咕咕！！外面的野麻雀想偷吃嫩苗，坤坤一个人追不过来啦！' },
      { speaker: 'xiaoba', emotion: 'neutral', line: '去集市买防鸟细网最稳妥，或者咱们直接抄家伙下地撵走它们。' },
    ],
    mechanic: {
      kind: 'catch_tap',
      variant: 'sparrows',
      title: '急驱偷吃麻雀群',
      instruction: '快速点击田上空俯冲的麻雀影子，把它们全部吓飞出菜田！',
      actionHint: '点击驱赶麻雀群',
      durationSec: 14,
      targetCount: 8,
      twoStarThreshold: 5,
      threeStarThreshold: 8,
    },
    perfectReaction: '麻雀群被赶得四散飞走，菜苗一片叶子都没被啄坏！',
    choices: [
      {
        id: 'scarecrow_net',
        label: '花 18 币买防鸟细网罩好田畦',
        tone: 'sage',
        outcomeText: '防鸟网一拉，麻雀彻底没辙，菜苗安稳加速成长 15 分钟！',
        coins: -18,
        growthBoostMinutes: 15,
        affinityDelta: 3,
        emotionDelta: { joy: 10, calm: 10, reason: '用防鸟网稳稳护住了菜苗' },
      },
      {
        id: 'chase_barehand',
        label: '省钱亲自追鸟（磨损 & 风险）',
        tone: 'paper',
        outcomeText: '满田奔跑总算赶走了麻雀，不过背包磕在篱笆上磨损 +12。',
        toolWearDelta: 12,
        risk: {
          failChance: 0.4,
          failOutcomeText: '追得太急一脚踩塌了田埂！花 14 dark币重买护土木桩，大家心情也跟着一沉。',
          failCoinsDelta: -14,
          failWearDelta: 12,
          failEmotionDelta: { joy: -8, calm: -8, reason: '赶麻雀没注意踩坏了田埂' },
        },
        emotionDelta: { energy: -8, joy: 4, reason: '总算把捣乱的麻雀全赶跑了' },
      },
    ],
  },
  {
    id: 'pump_belt_slip',
    title: '老水泵皮带打滑直冒烟',
    summary: '池塘边抽水的小水泵突然发出刺耳摩擦声，供水效率眼看就要掉下来了。',
    badge: '设备故障',
    weather: 'clear',
    timeOfDay: 'day',
    hotspot: 'pond',
    participants: ['door', 'weigang'],
    sceneKey: 'pond_day',
    worldProp: 'bamboo_pipe',
    worldCallout: '池边水泵皮带打滑了，快来看！',
    introBeats: [
      { speaker: 'weigang', emotion: 'sad', line: '池边水泵一直哒哒响，水柱一下子细了好多。' },
      { speaker: 'door', emotion: 'neutral', line: '皮带老化打滑了，要么花钱换条新皮带，要么拿扳手硬拧紧撑几天。' },
    ],
    mechanic: {
      kind: 'craft_puzzle',
      variant: 'bamboo',
      title: '水泵卡扣校准',
      instruction: '按节奏把松脱的水泵导流管卡扣拧回正位！',
      actionHint: '点击拧正导流管',
      durationSec: 18,
      targetCount: 4,
      twoStarThreshold: 3,
      threeStarThreshold: 4,
    },
    perfectReaction: '水泵嗡嗡声瞬间平稳下来，清澈池水重新涌进渠道！',
    choices: [
      {
        id: 'replace_belt',
        label: '花 22 币更换全新水泵皮带',
        tone: 'sage',
        outcomeText: '换上新皮带水压瞬间拉满，还顺便把水壶灌到满格！',
        coins: -22,
        waterRefill: 12,
        affinityDelta: 4,
        emotionDelta: { joy: 10, calm: 12, reason: '爽快换新皮带把水泵彻底修好了' },
      },
      {
        id: 'tighten_old',
        label: '强拧旧皮带将就用（磨损 & 风险）',
        tone: 'paper',
        outcomeText: '勉强让水泵继续转了起来，但铁具磨损 +15，撑不了太久。',
        toolWearDelta: 15,
        risk: {
          failChance: 0.35,
          failOutcomeText: '旧皮带“啪”地彻底崩断！被迫花 28 dark币找铁匠紧急上门换新！',
          failCoinsDelta: -28,
          failWearDelta: 15,
          failEmotionDelta: { joy: -10, calm: -10, reason: '省小钱结果皮带彻底崩断花了更多钱' },
        },
        emotionDelta: { energy: -6, calm: -4, reason: '紧了紧旧皮带勉强应付过去' },
      },
    ],
  },
  {
    id: 'market_ledger_shortage',
    title: '深夜对账发现漏记一笔货款',
    summary: '夜深灯下，顾和 door 对着菜园账本犯难——集市送货单对不上账，缺了一小笔余款。',
    badge: '账目风波',
    weather: 'any',
    timeOfDay: 'night',
    requireAwake: false,
    hotspot: 'houseDoor',
    participants: ['door', 'gu'],
    sceneKey: 'night_starpond',
    worldProp: 'porch_lantern',
    worldCallout: '门廊灯下正在对账，好像差了一笔钱…',
    introBeats: [
      { speaker: 'gu', emotion: 'sad', line: '奇怪，今天交给集市的几筐菜明明对得上数，账上却莫名少了一笔货款。' },
      { speaker: 'door', emotion: 'neutral', line: '要么先垫上这笔尾款明天去核对，要么熬夜一页页重翻账本查到底。' },
    ],
    mechanic: {
      kind: 'heart_choice',
      variant: 'ledger_audit',
      title: '灯下核对账目',
      instruction: '陪 door 和顾逐项核查送货单据，理清今夜的账目去向。',
      actionHint: '核对三组送货账目',
      durationSec: 18,
      targetCount: 3,
      twoStarThreshold: 2,
      threeStarThreshold: 3,
    },
    perfectReaction: '账目一页页捋顺清楚，门廊下的焦虑也跟着散去！',
    choices: [
      {
        id: 'cover_shortage',
        label: '花 20 币先垫齐尾款让爸妈早点歇',
        tone: 'amber',
        outcomeText: '你爽快垫上 20 dark币，door 和顾感动得直拍你肩膀，把留着的 1 份有机肥塞给你！',
        coins: -20,
        compost: 1,
        affinityDelta: 5,
        emotionDelta: { joy: 14, calm: 14, social: 12, reason: '主动替家里垫平尾款让大家安心早睡' },
      },
      {
        id: 'recount_late',
        label: '熬夜翻账本硬查（耗神 & 风险）',
        tone: 'paper',
        outcomeText: '总算翻出是摊主漏写小数点，没花钱但熬得头晕眼花、背包也磕破了边。',
        toolWearDelta: 8,
        risk: {
          failChance: 0.35,
          failOutcomeText: '熬到半夜还是少算一笔损耗费，最后仍不得不自掏 15 dark币填上窟窿！',
          failCoinsDelta: -15,
          failWearDelta: 8,
          failEmotionDelta: { joy: -8, energy: -14, calm: -8, reason: '熬夜查账还是赔了一笔小钱' },
        },
        emotionDelta: { joy: -4, energy: -12, calm: -4, reason: '熬夜翻账本累得够呛' },
      },
    ],
  },

  // ── 雨夜与冬日专属奇遇 ──
  {
    id: 'rain_night_lantern_tea',
    title: '雨夜暖灯 · 廊下听雨煮热茶',
    summary: '冬夜或深宵细雨淅沥，门廊挂起暖黄壁灯，顾在屋檐下温了一壶陈皮姜茶暖手。',
    badge: '雨夜暖心',
    weather: 'rain',
    timeOfDay: 'night',
    requireAwake: false,
    hotspot: 'houseDoor',
    participants: ['door', 'gu'],
    sceneKey: 'porch_night_rain',
    worldProp: 'porch_lantern',
    worldCallout: '雨夜门廊亮着暖灯，来喝碗热茶吧',
    introBeats: [
      { speaker: 'gu', emotion: 'happy', line: '外头雨丝凉飕飕的，快坐到灯下来，壶里刚温好姜枣陈皮茶。' },
      { speaker: 'door', emotion: 'happy', line: '听着屋檐滴水再慢火搅匀这壶热茶，夜里值守也就不觉着冷了。' },
    ],
    mechanic: {
      kind: 'cozy_stir',
      variant: 'ginger_soup',
      title: '雨夜温茶驱寒',
      instruction: '在暖灯屋檐下依次添料，慢慢搅匀一壶驱寒热茶！',
      actionHint: '添料后顺时针搅匀热茶',
      durationSec: 15,
      targetCount: 4,
      twoStarThreshold: 2,
      threeStarThreshold: 4,
    },
    perfectReaction: '热茶在雨夜里冒出暖融融的茶香，屋檐下的雨声都变得格外温柔。',
    choices: [
      {
        id: 'sip_rain_tea',
        label: '捧着热茶在廊下静静听雨',
        tone: 'sage',
        outcomeText: '一口热茶下肚浑身暖和起来，还顺便把门廊水缸接满 6 次雨水。',
        waterRefill: 6,
        affinityDelta: 6,
        emotionDelta: { joy: 16, calm: 20, social: 12, reason: '雨夜在暖灯屋檐下喝到了热茶' },
        rumorTitle: '雨夜屋檐下的暖茶局',
        rumorDetail: '昨晚细雨不停，door 和顾在暖灯下煮了热姜茶，全屋都跟着暖呼呼的。',
      },
      {
        id: 'pack_night_flask',
        label: '装一壶热茶送去田边巡夜提神',
        tone: 'amber',
        outcomeText: '热气腾腾的茶水陪你巡完夜田，作物安心吸收雨露加速 20 分钟，还攒了 1 份有机肥。',
        compost: 1,
        growthBoostMinutes: 20,
        affinityDelta: 5,
        emotionDelta: { joy: 14, calm: 14, energy: 8, reason: '带着暖灯热茶雨夜巡田很安心' },
      },
    ],
  },
  {
    id: 'rain_night_window_rhythm',
    title: '雨夜听风 · 屋檐雨滴催眠曲',
    summary: '深夜细雨顺着木屋瓦檐滴进石钵，清脆的滴答声恰好合出一串安神小夜曲。',
    badge: '雨夜听风',
    weather: 'rain',
    timeOfDay: 'night',
    requireAwake: false,
    hotspot: 'pondBench',
    participants: ['gu', 'weigang'],
    sceneKey: 'porch_night_rain',
    worldProp: 'water_puddle',
    worldCallout: '檐下雨滴正敲出好听的夜曲声',
    introBeats: [
      { speaker: 'weigang', emotion: 'happy', line: '你听这雨滴落在檐下石钵里的节奏，像有人在轻轻敲木鱼一样。' },
      { speaker: 'gu', emotion: 'neutral', line: '雨夜最适合慢下来听听雨声，顺着水波涟漪一起接几拍吧。' },
    ],
    mechanic: {
      kind: 'rhythm_beat',
      variant: 'bubbles',
      title: '雨夜屋檐水滴协奏',
      instruction: '随雨滴落入水钵的节拍轻点音符水波，凑成一段安神雨夜曲！',
      actionHint: '合拍轻点水滴音符',
      durationSec: 15,
      targetCount: 8,
      twoStarThreshold: 5,
      threeStarThreshold: 8,
    },
    perfectReaction: '檐下雨滴与清冽水波默契合拍，听得人眼皮松弛、心也跟着静了下来！',
    choices: [
      {
        id: 'collect_night_dew',
        label: '把接满的纯净雨水收进水壶',
        tone: 'sage',
        outcomeText: '一晚收集到满满 8 份清冽夜雨，明天浇花最合适不过。',
        waterRefill: 8,
        affinityDelta: 4,
        emotionDelta: { joy: 12, calm: 18, reason: '雨夜听着雨声接满了一壶净水' },
      },
      {
        id: 'hum_lullaby',
        label: '合着雨声哼完最后一段轻曲',
        tone: 'paper',
        outcomeText: '大家听着雨声舒舒服服伸了个懒腰，还额外带回 1 份有机肥与 15 分钟加速。',
        compost: 1,
        growthBoostMinutes: 15,
        affinityDelta: 5,
        emotionDelta: { joy: 16, calm: 18, social: 10, reason: '在雨夜檐下合着雨滴听完一首摇篮曲' },
      },
    ],
  },
  {
    id: 'winter_hearth_sweet_potato',
    title: '冬夜围炉 · 炭火煨红薯甜栗',
    summary: '寒冬夜里炉灶燃起红彤彤的炭火，砂锅与灰堆里煨着焦香流蜜的红薯和糖炒板栗！',
    badge: '冬夜围炉',
    weather: 'any',
    timeOfDay: 'night',
    seasons: [3],
    requireAwake: false,
    hotspot: 'houseDoor',
    participants: ['door', 'gu', 'xiaoba'],
    sceneKey: 'winter_hearth',
    worldProp: 'soup_steam',
    worldCallout: '屋里生起暖炉啦，快进来烤红薯！',
    introBeats: [
      { speaker: 'gu', emotion: 'happy', line: '冬夜外头冻手，快进灶房烤烤火，炭灰里埋的红薯刚冒出焦糖香呢！' },
      { speaker: 'xiaoba', emotion: 'happy', line: '我把板栗划好口子了，再照看一会儿火候翻一翻就能出锅。' },
    ],
    mechanic: {
      kind: 'cozy_stir',
      variant: 'ginger_soup',
      title: '炭火慢煨冬夜甜香',
      instruction: '依次添柴加料并慢火搅匀砂锅里的冬夜暖饮与煨薯！',
      actionHint: '添料后稳稳翻炒搅匀',
      durationSec: 16,
      targetCount: 4,
      twoStarThreshold: 2,
      threeStarThreshold: 4,
    },
    perfectReaction: '掰开红薯金黄流蜜、板栗香甜软糯，满屋子都是冬天最治愈的温度！',
    choices: [
      {
        id: 'share_roasted_feast',
        label: '围着火炉分吃热乎烤红薯',
        tone: 'amber',
        outcomeText: '全家人捧着滚烫红薯笑闹着暖透了身子，剩下的草木灰刚好收成 2 份优质有机肥！',
        compost: 2,
        affinityDelta: 6,
        emotionDelta: { joy: 20, calm: 16, social: 16, reason: '冬夜围着炭火吃到了流蜜烤红薯' },
        rumorTitle: '冬夜围炉烤红薯甜到心坎',
        rumorDetail: '冬天夜里一家人在灶台边煨红薯和糖栗，连草木灰都留着肥田用。',
      },
      {
        id: 'warm_compost_ash',
        label: '把余温炭灰撒去护住冬日菜根',
        tone: 'sage',
        outcomeText: '暖烘烘的草木灰护住了怕冷的菜根，全田加速成长 25 分钟并入账 1 份有机肥。',
        compost: 1,
        growthBoostMinutes: 25,
        affinityDelta: 4,
        emotionDelta: { joy: 14, calm: 14, reason: '用冬夜暖炉草木灰护好了菜根' },
      },
    ],
  },
  {
    id: 'winter_frost_straw_cover',
    title: '寒冬护苗 · 给菜畦盖防霜暖草',
    summary: '冬日冷空气吹过菜田，door 和小八抱来金黄干稻草和木架给菜苗搭防霜小棚。',
    badge: '冬日护苗',
    weather: 'any',
    timeOfDay: 'day',
    seasons: [3],
    hotspot: 'farmCenter',
    participants: ['door', 'xiaoba'],
    sceneKey: 'winter_fields',
    worldProp: 'rain_canopy',
    worldCallout: '冬日降温了，快来给菜畦盖暖草！',
    introBeats: [
      { speaker: 'door', emotion: 'neutral', line: '冬天日头短夜里容易结霜，趁现在把防风绳扣与暖草棚拉紧固定好。' },
      { speaker: 'xiaoba', emotion: 'happy', line: '稻草我都捆整齐了，把四个角扣牢就不怕晚上吹冷风。' },
    ],
    mechanic: {
      kind: 'craft_puzzle',
      variant: 'canopy',
      title: '冬日防霜草棚加固',
      instruction: '按 ①→②→③→④ 顺序拉紧草棚四角的木桩绳扣，护住冬日菜苗！',
      actionHint: '依次系牢防霜草棚绳扣',
      durationSec: 18,
      targetCount: 4,
      twoStarThreshold: 3,
      threeStarThreshold: 4,
    },
    perfectReaction: '金黄防霜草棚扣得严严实实，嫩菜苗在冬日阳光下暖融融的！',
    choices: [
      {
        id: 'tuck_straw_tight',
        label: '仔细压实每畦稻草边角',
        tone: 'sage',
        outcomeText: '菜畦裹上厚实暖草被，抗寒长势瞬间加快 25 分钟！',
        growthBoostMinutes: 25,
        compost: 1,
        affinityDelta: 5,
        emotionDelta: { joy: 14, calm: 14, social: 10, reason: '冬天一起给菜苗盖好了防霜暖草' },
      },
      {
        id: 'mulch_compost',
        label: '顺便追施一轮保暖基肥',
        tone: 'amber',
        outcomeText: '干草配基肥让冬日菜地攒足了地气，获得 2 份有机肥和 15 分钟成长加速。',
        compost: 2,
        growthBoostMinutes: 15,
        affinityDelta: 4,
        emotionDelta: { joy: 12, calm: 12, reason: '冬天仔细给菜畦补足了保暖基肥' },
      },
    ],
  },
];

export const RANDOM_EVENT_MILESTONES: readonly RandomEventMilestone[] = [
  { count: 4, title: '初入田园·奇遇手记', coins: 0, compost: 2 },
  { count: 8, title: '四季巡游·风物收藏家', coins: 0, compost: 3 },
  { count: 12, title: '家院守望·星光记录者', coins: 0, compost: 4 },
  { count: FARM_RANDOM_EVENTS.length, title: 'doordoor 奇遇全图鉴', coins: 0, compost: 6 },
];

const EVENT_BY_ID = new Map(FARM_RANDOM_EVENTS.map(ev => [ev.id, ev]));
const MILESTONE_BY_COUNT = new Map(RANDOM_EVENT_MILESTONES.map(m => [m.count, m]));

export function emptyRandomEventState(): FarmRandomEventState {
  return {
    activeEventId: null,
    activeTriggeredAt: 0,
    lastResolvedAt: 0,
    recentIds: [],
    resolvedCount: 0,
  };
}

export function restoreRandomEventState(raw: unknown): FarmRandomEventState {
  const base = emptyRandomEventState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const o = raw as Record<string, unknown>;
  const validIds = new Set(FARM_RANDOM_EVENTS.map(e => e.id));
  const activeEventId =
    typeof o.activeEventId === 'string' && validIds.has(o.activeEventId) ? o.activeEventId : null;
  const recentIds = Array.isArray(o.recentIds)
    ? o.recentIds.filter((id): id is string => typeof id === 'string' && validIds.has(id)).slice(-8)
    : [];
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);

  const records: Partial<Record<string, RandomEventRecord>> = {};
  let recordCount = 0;
  if (o.records && typeof o.records === 'object' && !Array.isArray(o.records)) {
    for (const [id, rawRec] of Object.entries(o.records as Record<string, unknown>)) {
      const def = EVENT_BY_ID.get(id);
      if (!def || !rawRec || typeof rawRec !== 'object' || Array.isArray(rawRec)) continue;
      const r = rawRec as Record<string, unknown>;
      const count = num(r.count);
      if (count <= 0) continue;
      const firstAt = num(r.firstAt);
      const lastAt = Math.max(firstAt, num(r.lastAt));
      const bestStars: RandomEventStars = r.bestStars === 3 ? 3 : r.bestStars === 2 ? 2 : 1;
      const validChoiceIds = new Set(def.choices.map(c => c.id));
      const unlockedChoices = Array.isArray(r.unlockedChoices)
        ? [...new Set(r.unlockedChoices.filter((cid): cid is string => typeof cid === 'string' && validChoiceIds.has(cid)))]
        : [];
      records[id] = { firstAt, lastAt, count, bestStars, unlockedChoices };
      recordCount++;
    }
  }

  const claimedMilestones = Array.isArray(o.claimedMilestones)
    ? [...new Set(
        o.claimedMilestones
          .filter((m): m is number => typeof m === 'number' && Number.isFinite(m) && MILESTONE_BY_COUNT.has(Math.round(m)))
          .map(m => Math.round(m)),
      )].sort((a, b) => a - b)
    : [];

  return {
    activeEventId,
    activeTriggeredAt: num(o.activeTriggeredAt),
    lastResolvedAt: num(o.lastResolvedAt),
    recentIds,
    resolvedCount: num(o.resolvedCount),
    ...(recordCount > 0 ? { records } : {}),
    ...(claimedMilestones.length > 0 ? { claimedMilestones } : {}),
  };
}

export function getRandomEventById(id: string | null | undefined): FarmRandomEventDef | null {
  if (!id) return null;
  return EVENT_BY_ID.get(id) ?? null;
}

function normalizeStars(stars: RandomEventStars): RandomEventStars {
  return stars === 3 ? 3 : stars === 2 ? 2 : 1;
}

export function computeRandomEventReward(
  choice: FarmRandomEventChoice,
  stars: RandomEventStars,
  options?: { preview?: boolean; riskRoll?: number },
): ScaledRandomEventReward {
  const safeStars = normalizeStars(stars);
  const rawCoins = typeof choice.coins === 'number' && Number.isFinite(choice.coins) ? Math.round(choice.coins) : 0;
  const baseCompost = Math.max(0, choice.compost ?? 0);
  const baseWater = Math.max(0, choice.waterRefill ?? 0);
  const baseGrowth = Math.max(0, choice.growthBoostMinutes ?? 0);
  const baseAffinity = Math.max(0, choice.affinityDelta ?? 0);
  const baseWear = Math.max(0, choice.toolWearDelta ?? 0);

  if (choice.risk && !options?.preview) {
    const roll = options?.riskRoll ?? Math.random();
    if (roll < choice.risk.failChance) {
      return {
        coins: choice.risk.failCoinsDelta ?? 0,
        compost: 0,
        waterRefill: 0,
        growthBoostMinutes: 0,
        affinityDelta: 0,
        toolWearDelta: choice.risk.failWearDelta ?? baseWear,
        emotionDelta: choice.risk.failEmotionDelta ?? {
          joy: -6,
          calm: -6,
          reason: '冒险处理突发事件出了小差错',
        },
        stars: safeStars,
        perfectTriggered: false,
        riskFailed: true,
        outcomeText: choice.risk.failOutcomeText,
      };
    }
  }

  const scaleCoins = (mult: number) => {
    if (rawCoins > 0) return Math.round(rawCoins * mult);
    if (rawCoins < 0) return safeStars === 3 ? Math.round(rawCoins * 0.8) : rawCoins;
    return 0;
  };

  if (safeStars === 1) {
    return {
      coins: scaleCoins(1),
      compost: baseCompost,
      waterRefill: baseWater,
      growthBoostMinutes: baseGrowth,
      affinityDelta: baseAffinity,
      toolWearDelta: baseWear,
      emotionDelta: { ...choice.emotionDelta },
      stars: 1,
      perfectTriggered: false,
      riskFailed: false,
      outcomeText: choice.outcomeText,
    };
  }

  if (safeStars === 2) {
    return {
      coins: scaleCoins(1.2),
      compost: baseCompost,
      waterRefill: baseWater,
      growthBoostMinutes: baseGrowth,
      affinityDelta: baseAffinity > 0 || choice.affinityDelta !== undefined ? baseAffinity + 1 : 0,
      toolWearDelta: baseWear,
      emotionDelta: { ...choice.emotionDelta },
      stars: 2,
      perfectTriggered: false,
      riskFailed: false,
      outcomeText: choice.outcomeText,
    };
  }

  const bonusWater = baseWater > 0 && baseCompost === 0 ? baseWater + 4 : baseWater;
  const bonusCompost =
    baseWater > 0 && baseCompost === 0
      ? baseCompost
      : baseCompost > 0 || rawCoins === 0
        ? baseCompost + 1
        : baseCompost;

  return {
    coins: scaleCoins(1.45),
    compost: bonusCompost,
    waterRefill: bonusWater,
    growthBoostMinutes: baseGrowth,
    affinityDelta: baseAffinity > 0 || choice.affinityDelta !== undefined ? baseAffinity + 2 : 0,
    toolWearDelta: baseWear > 0 ? Math.max(0, baseWear - 4) : 0,
    emotionDelta: {
      ...choice.emotionDelta,
      joy: (choice.emotionDelta.joy ?? 0) + 6,
    },
    stars: 3,
    perfectTriggered: true,
    riskFailed: false,
    outcomeText: choice.outcomeText,
  };
}

export function getUnlockedRandomEventCount(state: FarmRandomEventState): number {
  const records = state.records;
  if (!records) return 0;
  let unlocked = 0;
  for (const ev of FARM_RANDOM_EVENTS) {
    const rec = records[ev.id];
    if (rec && rec.count > 0) unlocked++;
  }
  return unlocked;
}

export function recordRandomEventCompletion(
  state: FarmRandomEventState,
  eventId: string,
  choiceId: string,
  stars: RandomEventStars,
  at: number,
  isReplay = false,
): FarmRandomEventState {
  const def = EVENT_BY_ID.get(eventId);
  if (!def) return state;
  const safeStars = normalizeStars(stars);
  const safeAt = Number.isFinite(at) && at >= 0 ? Math.round(at) : 0;
  const prevRecords = state.records ?? {};
  const prevRec = prevRecords[eventId];
  const validChoice = def.choices.some(c => c.id === choiceId);
  const prevChoices = prevRec?.unlockedChoices ?? [];
  const unlockedChoices = validChoice && !prevChoices.includes(choiceId)
    ? [...prevChoices, choiceId]
    : [...prevChoices];

  const nextRecord: RandomEventRecord = {
    firstAt: prevRec && prevRec.firstAt > 0 ? Math.min(prevRec.firstAt, safeAt) : safeAt,
    lastAt: Math.max(prevRec?.lastAt ?? 0, safeAt),
    count: (prevRec?.count ?? 0) + 1,
    bestStars: Math.max(prevRec?.bestStars ?? 1, safeStars) as RandomEventStars,
    unlockedChoices,
  };

  const nextRecords: Partial<Record<string, RandomEventRecord>> = {
    ...prevRecords,
    [eventId]: nextRecord,
  };

  if (isReplay) {
    return {
      ...state,
      records: nextRecords,
    };
  }

  return {
    ...state,
    activeEventId: state.activeEventId === eventId || !state.activeEventId ? null : state.activeEventId,
    activeTriggeredAt: state.activeEventId === eventId || !state.activeEventId ? 0 : state.activeTriggeredAt,
    lastResolvedAt: safeAt,
    recentIds: [...state.recentIds.filter(id => id !== eventId), eventId].slice(-8),
    resolvedCount: state.resolvedCount + 1,
    records: nextRecords,
  };
}

export function claimRandomEventMilestone(
  state: FarmRandomEventState,
  milestoneCount: number,
): { milestone: RandomEventMilestone; nextState: FarmRandomEventState } | null {
  const milestone = MILESTONE_BY_COUNT.get(milestoneCount);
  if (!milestone) return null;
  if (getUnlockedRandomEventCount(state) < milestone.count) return null;
  const claimed = state.claimedMilestones ?? [];
  if (claimed.includes(milestone.count)) return null;

  return {
    milestone,
    nextState: {
      ...state,
      claimedMilestones: [...claimed, milestone.count].sort((a, b) => a - b),
    },
  };
}

export function formatRandomEventEpisode(
  event: FarmRandomEventDef,
  choice: FarmRandomEventChoice,
  stars: RandomEventStars,
  perfectTriggered?: boolean,
): string {
  const safeStars = normalizeStars(stars);
  const names = event.participants.map(id => RESIDENTS[id].name).join('、');
  const starText = '★'.repeat(safeStars);
  const usePerfect = perfectTriggered ?? safeStars === 3;
  const detail = usePerfect ? event.perfectReaction : event.summary;
  return `和${names}一起经历了奇遇「${event.title}」（${starText}），大家选择了「${choice.label}」：${detail}`.slice(0, 140);
}

/** 判断奇遇是否严格契合当前季节、天气、昼夜与居民作息 */
export function isRandomEventCompatible(
  ev: FarmRandomEventDef | null | undefined,
  options: {
    weather: FarmWeather;
    rainbow: boolean;
    period: FarmPeriod;
    season?: number;
    sleepingResidents?: readonly ResidentId[];
    activeEventId?: string | null;
  },
): boolean {
  if (!ev) return false;
  const isNight = options.period === 'night';
  const currentWeather = options.rainbow ? 'rainbow' : options.weather;
  const weatherOk =
    ev.weather === 'any' ||
    ev.weather === currentWeather ||
    (options.rainbow && ev.weather === 'clear');
  if (!weatherOk) return false;

  const timeOk =
    ev.timeOfDay === 'any' ||
    (isNight ? ev.timeOfDay === 'night' : ev.timeOfDay === 'day');
  if (!timeOk) return false;

  if (ev.seasons && typeof options.season === 'number') {
    const normalizedSeason = ((Math.floor(options.season) % 4) + 4) % 4 as 0 | 1 | 2 | 3;
    if (!ev.seasons.includes(normalizedSeason)) return false;
  }

  // 若事件已激活（activeEventId === ev.id），参与者会由 computeSleepingResidents 强制保持清醒并来到户外
  if (
    ev.requireAwake !== false &&
    options.activeEventId !== ev.id &&
    options.sleepingResidents &&
    options.sleepingResidents.length > 0
  ) {
    const sleepingSet = new Set(options.sleepingResidents);
    if (ev.participants.length > 0 && ev.participants.some(pid => sleepingSet.has(pid))) {
      return false;
    }
  }

  return true;
}

/** 冷却 3 分钟后按当前季节、天气、昼夜、居民作息与在场访客挑出一条契合实景的农场随机事件 */
export function pickFarmRandomEvent(options: {
  state: FarmRandomEventState;
  weather: FarmWeather;
  rainbow: boolean;
  period: FarmPeriod;
  season?: number;
  sleepingResidents?: readonly ResidentId[];
  activeVisitor?: VisitorId | null;
  at: number;
  roll?: number;
  force?: boolean;
}): FarmRandomEventDef | null {
  const {
    state,
    weather,
    rainbow,
    period,
    season,
    sleepingResidents,
    activeVisitor,
    at,
    roll = Math.random(),
    force = false,
  } = options;
  if (!force) {
    if (state.activeEventId && at - state.activeTriggeredAt < 10 * 60_000) return null;
    if (state.lastResolvedAt > 0 && at - state.lastResolvedAt < 3 * 60_000) return null;
  }
  const currentWeather = rainbow ? 'rainbow' : weather;

  const eligible = FARM_RANDOM_EVENTS.filter(ev =>
    isRandomEventCompatible(ev, { weather, rainbow, period, season, sleepingResidents }),
  );
  if (!eligible.length) return null;

  const recentSet = new Set(state.recentIds.slice(-5));
  const fresh = eligible.filter(ev => !recentSet.has(ev.id));
  const basePool = fresh.length ? fresh : eligible;

  // 加权：精准匹配当前特殊天气（彩虹/雨天）、夜间/当季专属或当前在场访客彩蛋的事件优先度更高
  const weighted: FarmRandomEventDef[] = [];
  for (const ev of basePool) {
    weighted.push(ev);
    if (ev.weather === currentWeather && currentWeather !== 'clear') weighted.push(ev);
    if (typeof season === 'number' && ev.seasons?.includes((season % 4) as 0 | 1 | 2 | 3)) {
      weighted.push(ev);
    }
    if (ev.preferredVisitor && ev.preferredVisitor === activeVisitor) {
      weighted.push(ev, ev);
    }
  }
  const index = Math.floor(Math.max(0, Math.min(0.999999, roll)) * weighted.length);
  return weighted[index] ?? basePool[0];
}
