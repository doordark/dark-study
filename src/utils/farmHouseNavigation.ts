import {
  HOUSE_BLOCKERS,
  HOUSE_WALK_BOUNDS,
  HOUSE_WAYPOINTS,
  type HousePoint,
  type HouseRect,
  type HouseWaypointId,
} from '@/constants/farmHouseMap';

const MARGIN = 2;
const expand = (b: HouseRect): HouseRect => ({
  x: b.x - MARGIN,
  y: b.y - MARGIN,
  w: b.w + MARGIN * 2,
  h: b.h + MARGIN * 2,
});
const obstacles = HOUSE_BLOCKERS.map(expand);

const inside = (p: HousePoint, b: HouseRect) =>
  p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h;

const inWorld = (p: HousePoint) =>
  p.x >= HOUSE_WALK_BOUNDS.x &&
  p.x <= HOUSE_WALK_BOUNDS.x + HOUSE_WALK_BOUNDS.w &&
  p.y >= HOUSE_WALK_BOUNDS.y &&
  p.y <= HOUSE_WALK_BOUNDS.y + HOUSE_WALK_BOUNDS.h;

const distance = (a: HousePoint, b: HousePoint) => Math.hypot(a.x - b.x, a.y - b.y);

/** 将任意坐标修正到室内可行走边界内并推出家具/墙体碰撞盒。 */
export function safeHousePoint(point: HousePoint): HousePoint {
  const p: HousePoint = {
    x: Math.max(HOUSE_WALK_BOUNDS.x, Math.min(HOUSE_WALK_BOUNDS.x + HOUSE_WALK_BOUNDS.w, point.x)),
    y: Math.max(HOUSE_WALK_BOUNDS.y, Math.min(HOUSE_WALK_BOUNDS.y + HOUSE_WALK_BOUNDS.h, point.y)),
  };
  for (let pass = 0; pass < obstacles.length; pass++) {
    const blocked = obstacles.find(b => inside(p, b));
    if (!blocked) return p;
    const exits: HousePoint[] = [
      { x: blocked.x - 0.3, y: p.y },
      { x: blocked.x + blocked.w + 0.3, y: p.y },
      { x: p.x, y: blocked.y - 0.3 },
      { x: p.x, y: blocked.y + blocked.h + 0.3 },
    ];
    exits.sort((a, b) => distance(a, p) - distance(b, p));
    const valid =
      exits.find(v => inWorld(v) && !obstacles.some(b => inside(v, b))) ??
      exits.find(inWorld) ??
      p;
    p.x = valid.x;
    p.y = valid.y;
  }
  return p;
}

function crosses(a: HousePoint, b: HousePoint, box: HouseRect): boolean {
  let low = 0;
  let high = 1;
  for (const axis of ['x', 'y'] as const) {
    const min = box[axis] + 0.001;
    const max = box[axis] + (axis === 'x' ? box.w : box.h) - 0.001;
    const delta = b[axis] - a[axis];
    if (Math.abs(delta) < 0.00001) {
      if (a[axis] <= min || a[axis] >= max) return false;
    } else {
      const t1 = (min - a[axis]) / delta;
      const t2 = (max - a[axis]) / delta;
      low = Math.max(low, Math.min(t1, t2));
      high = Math.min(high, Math.max(t1, t2));
      if (low > high) return false;
    }
  }
  return high > 0 && low < 1;
}

/** 检测两室内坐标之间是否直线无阻挡（不穿墙、不穿家具）。 */
export function houseSegmentClear(a: HousePoint, b: HousePoint): boolean {
  return !obstacles.some(box => crosses(a, b, box));
}

export function nearestHouseWaypoint(point: HousePoint): HouseWaypointId {
  const safe = safeHousePoint(point);
  const allIds = Object.keys(HOUSE_WAYPOINTS) as HouseWaypointId[];
  const clear = allIds
    .filter(id => houseSegmentClear(safe, HOUSE_WAYPOINTS[id]))
    .sort((a, b) => distance(safe, HOUSE_WAYPOINTS[a]) - distance(safe, HOUSE_WAYPOINTS[b]));
  if (clear.length) return clear[0];
  return allIds.sort((a, b) => distance(safe, HOUSE_WAYPOINTS[a]) - distance(safe, HOUSE_WAYPOINTS[b]))[0];
}

/** String-pulling 视线拉直平滑，消除跨房间折返与冗余拐点。 */
export function smoothHouseRoute(start: HousePoint, points: readonly HousePoint[]): HousePoint[] {
  const cleaned: HousePoint[] = [];
  let prev = start;
  for (const pt of points) {
    if (distance(prev, pt) >= 0.2) {
      cleaned.push(pt);
      prev = pt;
    }
  }
  if (cleaned.length <= 1) return cleaned;
  const result: HousePoint[] = [];
  let anchor = start;
  let index = 0;
  while (index < cleaned.length) {
    let furthest = index;
    for (let j = cleaned.length - 1; j > index; j--) {
      if (houseSegmentClear(anchor, cleaned[j])) {
        furthest = j;
        break;
      }
    }
    const next = cleaned[furthest];
    result.push(next);
    anchor = next;
    index = furthest + 1;
  }
  return result;
}

function planHouseVisibilityRoute(start: HousePoint, end: HousePoint): HousePoint[] {
  const corners = obstacles.flatMap(b => [
    { x: b.x - 0.3, y: b.y - 0.3 },
    { x: b.x + b.w + 0.3, y: b.y - 0.3 },
    { x: b.x - 0.3, y: b.y + b.h + 0.3 },
    { x: b.x + b.w + 0.3, y: b.y + b.h + 0.3 },
  ]);
  const nodes = [start, end, ...Object.values(HOUSE_WAYPOINTS), ...corners].filter(
    (p, i) => i < 2 || (!obstacles.some(b => inside(p, b)) && inWorld(p)),
  );
  const costs = nodes.map(() => Infinity);
  const previous = nodes.map(() => -1);
  const seen = new Set<number>();
  costs[0] = 0;
  while (seen.size < nodes.length) {
    let current = -1;
    for (let i = 0; i < nodes.length; i++) {
      if (!seen.has(i) && (current === -1 || costs[i] < costs[current])) current = i;
    }
    if (current === -1 || costs[current] === Infinity) break;
    if (current === 1) break;
    seen.add(current);
    for (let next = 0; next < nodes.length; next++) {
      if (!seen.has(next) && houseSegmentClear(nodes[current], nodes[next])) {
        const candidate = costs[current] + distance(nodes[current], nodes[next]);
        if (candidate < costs[next]) {
          costs[next] = candidate;
          previous[next] = current;
        }
      }
    }
  }
  if (costs[1] === Infinity) return [];
  const path: HousePoint[] = [];
  for (let cursor = 1; cursor > 0; cursor = previous[cursor]) {
    path.unshift(nodes[cursor]);
  }
  return smoothHouseRoute(start, path);
}

/** 室内跨房间寻路：优先直线 -> HOUSE_WAYPOINTS Dijkstra + 视线拉直 -> 可见性图兜底。 */
export function planHouseRoute(from: HousePoint, to: HousePoint): HousePoint[] {
  const start = safeHousePoint(from);
  const end = safeHousePoint(to);
  if (distance(start, end) < 0.2) return [];
  if (houseSegmentClear(start, end)) return [end];

  const allIds = Object.keys(HOUSE_WAYPOINTS) as HouseWaypointId[];
  const clearFromStart = allIds
    .filter(id => houseSegmentClear(start, HOUSE_WAYPOINTS[id]))
    .sort((a, b) => distance(start, HOUSE_WAYPOINTS[a]) - distance(start, HOUSE_WAYPOINTS[b]))
    .slice(0, 4);
  const clearToEnd = new Set(
    allIds
      .filter(id => houseSegmentClear(HOUSE_WAYPOINTS[id], end))
      .sort((a, b) => distance(HOUSE_WAYPOINTS[a], end) - distance(HOUSE_WAYPOINTS[b], end))
      .slice(0, 4),
  );
  if (!clearFromStart.length || !clearToEnd.size) {
    return planHouseVisibilityRoute(start, end);
  }

  const costs = new Map<HouseWaypointId, number>();
  const previous = new Map<HouseWaypointId, HouseWaypointId | null>();
  const visited = new Set<HouseWaypointId>();
  for (const id of clearFromStart) {
    costs.set(id, distance(start, HOUSE_WAYPOINTS[id]));
    previous.set(id, null);
  }

  let bestEnd: HouseWaypointId | null = null;
  let bestTotal = Infinity;

  while (visited.size < allIds.length) {
    let current: HouseWaypointId | null = null;
    let currentCost = Infinity;
    for (const [id, cost] of costs) {
      if (!visited.has(id) && cost < currentCost) {
        current = id;
        currentCost = cost;
      }
    }
    if (!current || currentCost >= bestTotal) break;
    visited.add(current);

    if (clearToEnd.has(current)) {
      const total = currentCost + distance(HOUSE_WAYPOINTS[current], end);
      if (total < bestTotal) {
        bestTotal = total;
        bestEnd = current;
      }
    }

    for (const next of HOUSE_WAYPOINTS[current].neighbors) {
      if (visited.has(next)) continue;
      const nextCost = currentCost + distance(HOUSE_WAYPOINTS[current], HOUSE_WAYPOINTS[next]);
      if (nextCost < (costs.get(next) ?? Infinity)) {
        costs.set(next, nextCost);
        previous.set(next, current);
      }
    }
  }

  if (!bestEnd) return planHouseVisibilityRoute(start, end);
  const ids: HouseWaypointId[] = [];
  let cursor: HouseWaypointId | null = bestEnd;
  while (cursor) {
    ids.unshift(cursor);
    cursor = previous.get(cursor) ?? null;
  }
  const raw = [...ids.map(id => ({ x: HOUSE_WAYPOINTS[id].x, y: HOUSE_WAYPOINTS[id].y })), end];
  let last = start;
  for (const pt of raw) {
    if (distance(last, pt) >= 0.2 && !houseSegmentClear(last, pt)) {
      return planHouseVisibilityRoute(start, end);
    }
    last = pt;
  }
  return smoothHouseRoute(start, raw);
}

/** 为沙发或餐桌挑选未被占用的就近座位，避免多人叠坐在同一格。 */
export function reserveHouseSeat(
  seats: readonly HousePoint[],
  occupied: readonly HousePoint[],
  actorPos?: HousePoint,
  minSpacing = 14,
): HousePoint | null {
  if (!seats.length) return null;
  const free = seats.filter(seat =>
    occupied.every(occ => distance(seat, occ) >= minSpacing),
  );
  const pool = free.length ? free : seats;
  if (!actorPos) return { ...pool[0] };
  const sorted = [...pool].sort((a, b) => distance(a, actorPos) - distance(b, actorPos));
  return { ...sorted[0] };
}
