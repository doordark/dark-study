/**
 * 多房间农场小屋（480×320 逻辑坐标系）地图常数、碰撞体、路点图与家具交互区。
 * 与 assets/images/farm-house/house-layout-calibration.json 保持像素级同步（4x 映射至 1920×1280 底图）。
 */

export interface HousePoint {
  x: number;
  y: number;
}

export interface HouseRect extends HousePoint {
  w: number;
  h: number;
}

export const HOUSE_WORLD = { width: 480, height: 320 } as const;
export const HOUSE_WALK_BOUNDS: HouseRect = { x: 14, y: 58, w: 452, h: 250 };
export const HOUSE_PLAYER_START: HousePoint = { x: 238, y: 274 };

export type HouseZoneId =
  | 'master'
  | 'xiaoba'
  | 'yujie'
  | 'weigang'
  | 'hallway'
  | 'living'
  | 'dining'
  | 'entry';

export type HousePhotoFrameId = 'yujie' | 'xiaoba' | 'weigang';

export type YujieClutterId = 'hoodie' | 'jeans' | 'socks' | 'jacket' | 'headphones_bag';

export const YUJIE_CLUTTER_IDS: readonly YujieClutterId[] = [
  'hoodie',
  'jeans',
  'socks',
  'jacket',
  'headphones_bag',
];

export interface HouseZoneMeta {
  id: HouseZoneId;
  name: string;
  bounds: HouseRect;
}

export const HOUSE_ZONES: Record<HouseZoneId, HouseZoneMeta> = {
  master: { id: 'master', name: '主卧 · door & 顾', bounds: { x: 8, y: 8, w: 130, h: 120 } },
  xiaoba: { id: 'xiaoba', name: '小八的房间', bounds: { x: 142, y: 8, w: 98, h: 120 } },
  yujie: { id: 'yujie', name: '玉洁的房间', bounds: { x: 244, y: 8, w: 110, h: 120 } },
  weigang: { id: 'weigang', name: '唯刚的房间', bounds: { x: 357, y: 8, w: 115, h: 120 } },
  hallway: { id: 'hallway', name: '二楼走廊', bounds: { x: 8, y: 128, w: 464, h: 34 } },
  living: { id: 'living', name: '客厅', bounds: { x: 8, y: 162, w: 206, h: 150 } },
  dining: { id: 'dining', name: '餐厨区', bounds: { x: 274, y: 162, w: 198, h: 150 } },
  entry: { id: 'entry', name: '玄关门口', bounds: { x: 204, y: 244, w: 68, h: 72 } },
};

function pointInRect(p: HousePoint, r: HouseRect): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

export function zoneForHousePoint(p: HousePoint): HouseZoneId {
  if (pointInRect(p, HOUSE_ZONES.entry.bounds)) return 'entry';
  const order: HouseZoneId[] = ['master', 'xiaoba', 'yujie', 'weigang', 'hallway', 'dining', 'living'];
  for (const id of order) {
    if (pointInRect(p, HOUSE_ZONES[id].bounds)) return id;
  }
  return 'living';
}

/** 墙体与家具脚底碰撞矩形（严格对应 house-layout-calibration.json，留出客厅沙发坐垫区以支持就座）。 */
export const HOUSE_BLOCKERS: (HouseRect & { id: string })[] = [
  // 北侧外墙与 4 间卧室隔断墙
  { id: 'top-outer-wall', x: 8, y: 8, w: 464, h: 48 },
  { id: 'wall-master-xiaoba', x: 137, y: 8, w: 7, h: 126 },
  { id: 'wall-xiaoba-yujie', x: 239, y: 8, w: 7, h: 126 },
  { id: 'wall-yujie-weigang', x: 352, y: 8, w: 7, h: 126 },
  // 卧室南墙（分别保留 x:46..78、169..199、275..303、392..422 的门口）
  { id: 'wall-s-master-l', x: 8, y: 125, w: 38, h: 10 },
  { id: 'wall-s-master-r', x: 78, y: 125, w: 60, h: 10 },
  { id: 'wall-s-xiaoba-l', x: 143, y: 125, w: 26, h: 10 },
  { id: 'wall-s-xiaoba-r', x: 199, y: 125, w: 41, h: 10 },
  { id: 'wall-s-yujie-l', x: 245, y: 125, w: 30, h: 10 },
  { id: 'wall-s-yujie-r', x: 303, y: 125, w: 50, h: 10 },
  { id: 'wall-s-weigang-l', x: 358, y: 125, w: 34, h: 10 },
  { id: 'wall-s-weigang-r', x: 422, y: 125, w: 50, h: 10 },
  // 主卧家具（左桌右双人床）
  { id: 'desk-master', x: 18, y: 54, w: 48, h: 34 },
  { id: 'nightstand-master', x: 74, y: 56, w: 16, h: 24 },
  { id: 'bed-master', x: 92, y: 52, w: 44, h: 64 },
  { id: 'plant-master', x: 10, y: 98, w: 38, h: 24 },
  // 小八房家具（左桌右床）
  { id: 'desk-xiaoba', x: 146, y: 54, w: 34, h: 34 },
  { id: 'nightstand-xiaoba', x: 181, y: 56, w: 17, h: 24 },
  { id: 'bed-xiaoba', x: 200, y: 52, w: 36, h: 58 },
  // 玉洁房家具（左床右吉他书桌，地板中央留空放置衣物）
  { id: 'bed-yujie', x: 246, y: 52, w: 36, h: 58 },
  { id: 'guitar-yujie', x: 284, y: 54, w: 17, h: 36 },
  { id: 'desk-yujie', x: 307, y: 54, w: 44, h: 36 },
  // 唯刚房家具（左上钓竿、左下工具箱、中金鱼缸、右上横床、右下书桌）
  { id: 'rods-weigang', x: 360, y: 52, w: 26, h: 28 },
  { id: 'tackle-weigang', x: 358, y: 88, w: 18, h: 34 },
  { id: 'fishbowl-stand', x: 403, y: 54, w: 18, h: 26 },
  { id: 'bed-weigang', x: 424, y: 54, w: 46, h: 42 },
  { id: 'desk-weigang', x: 438, y: 100, w: 34, h: 24 },
  // 客厅与玄关碰撞
  { id: 'wall-living-north', x: 38, y: 160, w: 138, h: 56 },
  { id: 'tv-console', x: 78, y: 196, w: 56, h: 28 },
  { id: 'coffee-table', x: 84, y: 241, w: 44, h: 26 },
  { id: 'sofa-back', x: 68, y: 292, w: 78, h: 14 },
  { id: 'living-side-plant', x: 14, y: 266, w: 50, h: 40 },
  // 餐厨区与大门碰撞
  { id: 'wall-dining-north', x: 302, y: 160, w: 170, h: 56 },
  { id: 'kitchen-counter', x: 337, y: 186, w: 135, h: 44 },
  { id: 'kitchen-sink-counter', x: 454, y: 230, w: 18, h: 60 },
  { id: 'dining-table', x: 349, y: 249, w: 73, h: 34 },
  { id: 'front-door-block', x: 209, y: 282, w: 61, h: 32 },
];

export const HOUSE_WAYPOINTS = {
  // 主卧
  masterBed: { x: 82, y: 102, neighbors: ['masterCenter'] },
  masterDesk: { x: 46, y: 95, neighbors: ['masterCenter'] },
  masterCenter: { x: 62, y: 96, neighbors: ['masterBed', 'masterDesk', 'masterDoor'] },
  masterDoor: { x: 62, y: 130, neighbors: ['masterCenter', 'hallMaster'] },
  // 小八房
  xiaobaBed: { x: 190, y: 100, neighbors: ['xiaobaCenter'] },
  xiaobaDesk: { x: 164, y: 95, neighbors: ['xiaobaCenter'] },
  xiaobaCenter: { x: 184, y: 106, neighbors: ['xiaobaBed', 'xiaobaDesk', 'xiaobaDoor'] },
  xiaobaDoor: { x: 184, y: 130, neighbors: ['xiaobaCenter', 'hallXiaoba'] },
  // 玉洁房
  yujieBed: { x: 289, y: 100, neighbors: ['yujieCenter', 'yujieDoor'] },
  yujieDesk: { x: 324, y: 96, neighbors: ['yujieCenter'] },
  yujieCenter: { x: 300, y: 106, neighbors: ['yujieBed', 'yujieDesk', 'yujieDoor'] },
  yujieDoor: { x: 289, y: 130, neighbors: ['yujieBed', 'yujieCenter', 'hallYujie'] },
  // 唯刚房
  weigangBed: { x: 414, y: 98, neighbors: ['weigangCenter'] },
  weigangDesk: { x: 412, y: 92, neighbors: ['weigangCenter'] },
  weigangCenter: { x: 407, y: 108, neighbors: ['weigangBed', 'weigangDesk', 'weigangDoor'] },
  weigangDoor: { x: 407, y: 130, neighbors: ['weigangCenter', 'hallWeigang'] },
  // 二楼走廊主干线
  hallWest: { x: 24, y: 148, neighbors: ['hallMaster', 'livingWest'] },
  hallMaster: { x: 62, y: 148, neighbors: ['masterDoor', 'hallWest', 'hallXiaoba'] },
  hallXiaoba: { x: 184, y: 148, neighbors: ['xiaobaDoor', 'hallMaster', 'hallLiving'] },
  hallLiving: { x: 210, y: 148, neighbors: ['hallXiaoba', 'hallYujie', 'livingCenter'] },
  hallYujie: { x: 289, y: 148, neighbors: ['yujieDoor', 'hallLiving', 'hallDining'] },
  hallDining: { x: 286, y: 152, neighbors: ['hallYujie', 'hallWeigang', 'diningWest'] },
  hallWeigang: { x: 407, y: 148, neighbors: ['weigangDoor', 'hallDining'] },
  // 客厅与玄关
  livingWest: { x: 24, y: 232, neighbors: ['hallWest', 'livingTVLeft'] },
  livingTVLeft: { x: 72, y: 232, neighbors: ['livingWest', 'livingTV', 'livingSofaLeft'] },
  livingTV: { x: 106, y: 230, neighbors: ['livingTVLeft', 'livingCenter'] },
  livingSofaLeft: { x: 72, y: 254, neighbors: ['livingTVLeft', 'livingSofaCorner'] },
  livingSofaCorner: { x: 72, y: 276, neighbors: ['livingSofaLeft', 'livingSofaFront'] },
  livingSofaFront: { x: 106, y: 276, neighbors: ['livingSofaCorner', 'livingSofaRight'] },
  livingSofaRight: { x: 156, y: 276, neighbors: ['livingSofaFront', 'livingCenter', 'entryMat'] },
  livingCenter: { x: 190, y: 224, neighbors: ['hallLiving', 'livingTV', 'livingSofaRight', 'entryMat', 'diningWest'] },
  entryMat: { x: 239, y: 256, neighbors: ['livingCenter', 'livingSofaRight', 'frontDoor', 'diningWest'] },
  frontDoor: { x: 239, y: 269, neighbors: ['entryMat'] },
  // 餐厨区
  diningWest: { x: 286, y: 240, neighbors: ['hallDining', 'livingCenter', 'entryMat', 'diningNW', 'diningSW'] },
  diningNW: { x: 334, y: 240, neighbors: ['diningWest', 'diningNorth', 'kitchenStove'] },
  diningSW: { x: 334, y: 292, neighbors: ['diningWest', 'diningSouth'] },
  kitchenStove: { x: 405, y: 236, neighbors: ['diningNW', 'diningNorth'] },
  diningNorth: { x: 385, y: 240, neighbors: ['diningNW', 'kitchenStove', 'diningNE'] },
  diningNE: { x: 432, y: 240, neighbors: ['diningNorth', 'diningEast'] },
  diningSouth: { x: 385, y: 292, neighbors: ['diningSW', 'diningSE'] },
  diningSE: { x: 432, y: 292, neighbors: ['diningSouth', 'diningEast'] },
  diningEast: { x: 432, y: 268, neighbors: ['diningNE', 'diningSE'] },
} as const;

export type HouseWaypointId = keyof typeof HOUSE_WAYPOINTS;

export interface HouseSleepBedMeta {
  zone: 'master' | 'xiaoba' | 'yujie' | 'weigang';
  label: string;
  rect: HouseRect;
  sheetFoldRect: HouseRect;
  approach: HousePoint;
  sleepSlots: Partial<Record<'door' | 'gu' | 'xiaoba' | 'yujie' | 'weigang', HouseRect>>;
}

export const HOUSE_FURNITURE = {
  beds: {
    master: {
      zone: 'master',
      label: '主卧双人床',
      rect: { x: 92, y: 50, w: 45, h: 66 },
      sheetFoldRect: { x: 94, y: 71, w: 41, h: 14 },
      approach: { x: 82, y: 102 },
      sleepSlots: {
        door: { x: 96, y: 54, w: 19, h: 32 },
        gu: { x: 115, y: 54, w: 19, h: 32 },
      },
    },
    xiaoba: {
      zone: 'xiaoba',
      label: '小八的单人床',
      rect: { x: 200, y: 52, w: 36, h: 60 },
      sheetFoldRect: { x: 202, y: 72, w: 32, h: 14 },
      approach: { x: 190, y: 100 },
      sleepSlots: {
        xiaoba: { x: 204, y: 56, w: 28, h: 34 },
      },
    },
    yujie: {
      zone: 'yujie',
      label: '玉洁的单人床',
      rect: { x: 246, y: 52, w: 36, h: 60 },
      sheetFoldRect: { x: 248, y: 72, w: 32, h: 14 },
      approach: { x: 289, y: 100 },
      sleepSlots: {
        yujie: { x: 250, y: 56, w: 28, h: 34 },
      },
    },
    weigang: {
      zone: 'weigang',
      label: '唯刚的单人床',
      rect: { x: 424, y: 54, w: 46, h: 44 },
      sheetFoldRect: { x: 426, y: 58, w: 26, h: 34 },
      approach: { x: 414, y: 98 },
      sleepSlots: {
        weigang: { x: 438, y: 56, w: 28, h: 34 },
      },
    },
  } satisfies Record<'master' | 'xiaoba' | 'yujie' | 'weigang', HouseSleepBedMeta>,
  tv: {
    label: '客厅大电视',
    rect: { x: 78, y: 179, w: 56, h: 44 },
    screenRect: { x: 87, y: 182, w: 38, h: 21 },
    approach: { x: 106, y: 230 },
    sofaRect: { x: 68, y: 274, w: 78, h: 32 },
    seats: [
      { x: 78, y: 284 },
      { x: 96, y: 284 },
      { x: 116, y: 284 },
      { x: 134, y: 284 },
      { x: 58, y: 254 },
      { x: 152, y: 254 },
    ] as readonly HousePoint[],
  },
  dining: {
    label: '家庭木餐桌',
    tableRect: { x: 349, y: 249, w: 73, h: 36 },
    fgSliceRect: { x: 349, y: 267, w: 73, h: 22 },
    mealSpreadRect: { x: 354, y: 250, w: 62, h: 22 },
    soupPotPos: { x: 385, y: 260 },
    approach: { x: 334, y: 266 },
    seats: [
      { x: 369, y: 243 },
      { x: 401, y: 243 },
      { x: 369, y: 292 },
      { x: 401, y: 292 },
      { x: 340, y: 268 },
      { x: 430, y: 268 },
    ] as readonly HousePoint[],
    stoveRect: { x: 365, y: 196, w: 88, h: 36 },
    stoveApproach: { x: 405, y: 236 },
  },
  masterPc: {
    label: 'door 的电脑书桌',
    rect: { x: 18, y: 54, w: 48, h: 34 },
    screenRect: { x: 36, y: 56, w: 16, h: 12 },
    approach: { x: 46, y: 95 },
  },
  xiaobaDesk: {
    label: '小八的草图主机桌',
    rect: { x: 146, y: 54, w: 34, h: 34 },
    approach: { x: 164, y: 95 },
  },
  yujieDesk: {
    label: '玉洁的吉他唱片角',
    rect: { x: 307, y: 54, w: 44, h: 36 },
    approach: { x: 324, y: 96 },
  },
  weigangCorner: {
    label: '唯刚的鱼竿与金鱼缸',
    deskRect: { x: 438, y: 100, w: 34, h: 24 },
    fishbowlRect: { x: 403, y: 54, w: 18, h: 24 },
    rodRect: { x: 360, y: 42, w: 26, h: 40 },
    approach: { x: 412, y: 92 },
  },
  photoFrames: {
    xiaoba: {
      id: 'xiaoba',
      zone: 'xiaoba',
      title: '小八床头的纪念相框',
      rect: { x: 178, y: 28, w: 20, h: 16 },
      innerRect: { x: 181, y: 31, w: 14, h: 10 },
      approach: { x: 188, y: 92 },
      col: 1,
    },
    yujie: {
      id: 'yujie',
      zone: 'yujie',
      title: '玉洁墙上的合照相框',
      rect: { x: 254, y: 22, w: 22, h: 18 },
      innerRect: { x: 258, y: 25, w: 14, h: 12 },
      approach: { x: 289, y: 96 },
      col: 0,
    },
    weigang: {
      id: 'weigang',
      zone: 'weigang',
      title: '唯刚桌旁的相框',
      rect: { x: 416, y: 22, w: 22, h: 18 },
      innerRect: { x: 420, y: 25, w: 14, h: 12 },
      approach: { x: 414, y: 92 },
      col: 2,
    },
  } satisfies Record<HousePhotoFrameId, {
    id: HousePhotoFrameId;
    zone: HouseZoneId;
    title: string;
    rect: HouseRect;
    innerRect: HouseRect;
    approach: HousePoint;
    col: number;
  }>,
  yujieClutterSlots: {
    hoodie: {
      id: 'hoodie',
      label: '乱扔的连帽卫衣',
      rect: { x: 292, y: 96, w: 16, h: 14 },
      approach: { x: 300, y: 104 },
      col: 0,
    },
    jeans: {
      id: 'jeans',
      label: '卷成一团的牛仔裤',
      rect: { x: 312, y: 94, w: 16, h: 14 },
      approach: { x: 316, y: 104 },
      col: 1,
    },
    socks: {
      id: 'socks',
      label: '落单的条纹袜子',
      rect: { x: 284, y: 110, w: 14, h: 12 },
      approach: { x: 292, y: 116 },
      col: 2,
    },
    jacket: {
      id: 'jacket',
      label: '搭在床尾的运动外套',
      rect: { x: 324, y: 110, w: 16, h: 14 },
      approach: { x: 328, y: 116 },
      col: 3,
    },
    headphones_bag: {
      id: 'headphones_bag',
      label: '敞开的耳机收纳包',
      rect: { x: 304, y: 112, w: 14, h: 12 },
      approach: { x: 310, y: 118 },
      col: 4,
    },
  } satisfies Record<YujieClutterId, {
    id: YujieClutterId;
    label: string;
    rect: HouseRect;
    approach: HousePoint;
    col: number;
  }>,
  frontDoor: {
    label: '出门回到农场院子',
    rect: { x: 209, y: 271, w: 61, h: 44 },
    approach: { x: 239, y: 269 },
  },
  chickenMat: {
    label: '门口坤坤的编织地垫',
    rect: { x: 221, y: 246, w: 36, h: 21 },
    spot: { x: 239, y: 256 },
  },
  windows: [
    { id: 'master-window', rect: { x: 22, y: 16, w: 46, h: 34 } },
    { id: 'living-window', rect: { x: 14, y: 182, w: 18, h: 62 } },
  ] as readonly { id: string; rect: HouseRect }[],
} as const;
