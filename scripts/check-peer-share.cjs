const assert = require("node:assert/strict");
const { Buffer } = require("node:buffer");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const { crc32, deflateRawSync, inflateRawSync } = require("node:zlib");

const ROOT = process.cwd();

function createTsLoader(mocks = {}) {
  const cache = new Map();

  function resolveLocal(specifier, fromFile) {
    let base;
    if (specifier.startsWith("@/")) {
      base = path.join(ROOT, "src", specifier.slice(2));
    } else if (specifier.startsWith(".")) {
      base = path.resolve(path.dirname(fromFile), specifier);
    } else {
      return null;
    }
    for (const candidate of [
      base,
      `${base}.ts`,
      `${base}.tsx`,
      path.join(base, "index.ts"),
      path.join(base, "index.tsx"),
    ]) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }
    throw new Error(`Cannot resolve ${specifier} from ${fromFile}`);
  }

  function load(filePath) {
    const abs = path.isAbsolute(filePath)
      ? filePath
      : path.join(ROOT, filePath);
    if (cache.has(abs)) return cache.get(abs).exports;

    const source = fs.readFileSync(abs, "utf8");
    const compiled = ts.transpileModule(source, {
      fileName: abs,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    }).outputText;

    const mod = { exports: {} };
    cache.set(abs, mod);

    const localRequire = (specifier) => {
      if (Object.prototype.hasOwnProperty.call(mocks, specifier)) {
        return mocks[specifier];
      }
      const resolved = resolveLocal(specifier, abs);
      if (resolved) return load(resolved);
      return require(specifier);
    };

    new Function("require", "module", "exports", compiled)(
      localRequire,
      mod,
      mod.exports,
    );
    return mod.exports;
  }

  return { load };
}

/* -------------------------------------------------------------------------- */
/*  Independent QR Code verifier (BCH, Golay, RS syndrome, Byte-mode decode)  */
/* -------------------------------------------------------------------------- */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function bchFormatSyndrome(bits15) {
  let rem = bits15 ^ 0x5412;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  }
  return rem;
}

function golayVersionSyndrome(bits18) {
  let rem = bits18;
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) rem ^= 0x1f25 << (i - 12);
  }
  return rem;
}

const ALIGN_CENTERS = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
  11: [6, 30, 54],
  12: [6, 32, 58],
  13: [6, 34, 62],
  14: [6, 26, 46, 66],
  15: [6, 26, 48, 70],
  16: [6, 26, 50, 74],
  17: [6, 30, 54, 78],
  18: [6, 30, 56, 82],
  19: [6, 30, 58, 86],
  20: [6, 34, 62, 90],
};

const RS_SPECS_L = {
  1: { ec: 7, blocks: [19] },
  2: { ec: 10, blocks: [34] },
  3: { ec: 15, blocks: [55] },
  4: { ec: 20, blocks: [80] },
  5: { ec: 26, blocks: [108] },
  6: { ec: 18, blocks: [68, 68] },
  7: { ec: 20, blocks: [78, 78] },
  8: { ec: 24, blocks: [97, 97] },
  9: { ec: 30, blocks: [116, 116] },
  10: { ec: 18, blocks: [68, 68, 69, 69] },
  11: { ec: 20, blocks: [81, 81, 81, 81] },
  12: { ec: 24, blocks: [92, 92, 93, 93] },
  13: { ec: 26, blocks: [107, 107, 107, 107] },
  14: { ec: 30, blocks: [115, 115, 115, 116] },
  15: { ec: 22, blocks: [87, 87, 87, 87, 87, 88] },
  16: { ec: 24, blocks: [98, 98, 98, 98, 98, 99] },
  17: { ec: 28, blocks: [107, 108, 108, 108, 108, 108] },
  18: { ec: 30, blocks: [120, 120, 120, 120, 120, 121] },
  19: { ec: 28, blocks: [113, 113, 113, 114, 114, 114, 114] },
  20: { ec: 28, blocks: [107, 107, 107, 108, 108, 108, 108, 108] },
};

function maskCond(mask, r, c) {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: throw new Error(`bad mask ${mask}`);
  }
}

function verifyQrMatrixFully(qr, expectedText) {
  const { size, version, modules } = qr;
  assert.equal(size, version * 4 + 17);
  assert.equal(modules.length, size);
  for (const row of modules) assert.equal(row.length, size);

  // 1. Verify all 3 finder patterns (7x7) + 1-module white separators
  const corners = [
    [0, 0],
    [0, size - 7],
    [size - 7, 0],
  ];
  for (const [top, left] of corners) {
    for (let dr = -1; dr <= 7; dr++) {
      const r = top + dr;
      if (r < 0 || r >= size) continue;
      for (let dc = -1; dc <= 7; dc++) {
        const c = left + dc;
        if (c < 0 || c >= size) continue;
        const isSep = dr === -1 || dr === 7 || dc === -1 || dc === 7;
        const isOuter = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const isInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        const expected = !isSep && (isOuter || isInner);
        assert.equal(
          modules[r][c],
          expected,
          `Finder/separator mismatch at (${r},${c}) for V${version}`,
        );
      }
    }
  }

  // 2. Timing patterns & dark module
  for (let i = 8; i < size - 8; i++) {
    assert.equal(modules[6][i], i % 2 === 0, `Horizontal timing mismatch at ${i}`);
    assert.equal(modules[i][6], i % 2 === 0, `Vertical timing mismatch at ${i}`);
  }
  assert.equal(modules[size - 8][8], true, "Dark module must be true");

  // 3. Read format info Copy 1 and Copy 2, assert equality + valid BCH + Level L
  let fmt1 = 0;
  const pushFmt1 = (r, c) => { fmt1 = (fmt1 << 1) | (modules[r][c] ? 1 : 0); };
  for (let c = 0; c <= 5; c++) pushFmt1(8, c);
  pushFmt1(8, 7);
  pushFmt1(8, 8);
  pushFmt1(7, 8);
  for (let r = 5; r >= 0; r--) pushFmt1(r, 8);

  let fmt2 = 0;
  const pushFmt2 = (r, c) => { fmt2 = (fmt2 << 1) | (modules[r][c] ? 1 : 0); };
  for (let i = 0; i < 7; i++) pushFmt2(size - 1 - i, 8);
  for (let i = 0; i < 8; i++) pushFmt2(8, size - 8 + i);

  assert.equal(fmt1, fmt2, "Format info copies must match");
  assert.equal(bchFormatSyndrome(fmt1), 0, "Format info BCH syndrome must be 0");
  const unmaskedFmt = (fmt1 ^ 0x5412) >>> 10;
  const ecLevelIndicator = unmaskedFmt >>> 3;
  const mask = unmaskedFmt & 0b111;
  assert.equal(ecLevelIndicator, 0b01, "EC level indicator must be Level L (01)");

  // 4. Version info (V7+)
  if (version >= 7) {
    let vTopRight = 0;
    let vBotLeft = 0;
    for (let i = 17; i >= 0; i--) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      vTopRight = (vTopRight << 1) | (modules[b][a] ? 1 : 0);
      vBotLeft = (vBotLeft << 1) | (modules[a][b] ? 1 : 0);
    }
    assert.equal(vTopRight, vBotLeft, "Version info copies must match");
    assert.equal(golayVersionSyndrome(vTopRight), 0, "Version Golay syndrome must be 0");
    assert.equal(vTopRight >>> 12, version, "Decoded version bits must match version");
  }

  // 5. Reconstruct function map, unmask, read zigzag codewords, verify RS syndromes, and decode payload!
  const isFn = Array.from({ length: size }, () => new Array(size).fill(false));
  for (const [top, left] of corners) {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r >= 0 && r < size && c >= 0 && c < size) isFn[r][c] = true;
      }
    }
  }
  for (let i = 0; i < size; i++) {
    isFn[6][i] = true;
    isFn[i][6] = true;
  }
  for (const cr of ALIGN_CENTERS[version]) {
    for (const cc of ALIGN_CENTERS[version]) {
      if ((cr <= 8 && cc <= 8) || (cr <= 8 && cc >= size - 9) || (cr >= size - 9 && cc <= 8)) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) isFn[cr + dr][cc + dc] = true;
      }
    }
  }
  for (let i = 0; i <= 8; i++) {
    isFn[8][i] = true;
    isFn[i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    isFn[8][size - 1 - i] = true;
    isFn[size - 1 - i][8] = true;
  }
  if (version >= 7) {
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      isFn[a][b] = true;
      isFn[b][a] = true;
    }
  }

  const rawBits = [];
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (isFn[r][c]) continue;
        const unmasked = modules[r][c] !== maskCond(mask, r, c);
        rawBits.push(unmasked ? 1 : 0);
      }
    }
    upward = !upward;
  }

  const spec = RS_SPECS_L[version];
  const totalCw = spec.blocks.reduce((a, b) => a + b, 0) + spec.blocks.length * spec.ec;
  assert.ok(rawBits.length >= totalCw * 8);
  const codewords = new Uint8Array(totalCw);
  for (let i = 0; i < totalCw; i++) {
    let b = 0;
    for (let k = 0; k < 8; k++) b = (b << 1) | rawBits[i * 8 + k];
    codewords[i] = b;
  }

  // De-interleave into blocks & check every RS syndrome = 0
  const dataBlocks = spec.blocks.map((len) => new Uint8Array(len));
  const ecBlocks = spec.blocks.map(() => new Uint8Array(spec.ec));
  const maxDataLen = Math.max(...spec.blocks);
  let pos = 0;
  for (let col = 0; col < maxDataLen; col++) {
    for (let b = 0; b < dataBlocks.length; b++) {
      if (col < dataBlocks[b].length) dataBlocks[b][col] = codewords[pos++];
    }
  }
  for (let col = 0; col < spec.ec; col++) {
    for (let b = 0; b < ecBlocks.length; b++) {
      ecBlocks[b][col] = codewords[pos++];
    }
  }

  for (let b = 0; b < dataBlocks.length; b++) {
    const fullBlock = new Uint8Array(dataBlocks[b].length + ecBlocks[b].length);
    fullBlock.set(dataBlocks[b], 0);
    fullBlock.set(ecBlocks[b], dataBlocks[b].length);
    // Evaluate codeword polynomial at alpha^0 .. alpha^(ec-1); must ALL be 0!
    for (let rootIdx = 0; rootIdx < spec.ec; rootIdx++) {
      const alpha = GF_EXP[rootIdx];
      let acc = 0;
      for (let i = 0; i < fullBlock.length; i++) {
        acc = gfMul(acc, alpha) ^ fullBlock[i];
      }
      assert.equal(
        acc,
        0,
        `RS syndrome non-zero for V${version} block ${b} root ${rootIdx}`,
      );
    }
  }

  // Reassemble data bitstream and decode Byte-mode string
  const dataStream = [];
  for (const blk of dataBlocks) {
    for (const byte of blk) {
      for (let k = 7; k >= 0; k--) dataStream.push((byte >>> k) & 1);
    }
  }
  const readBits = (offset, width) => {
    let v = 0;
    for (let i = 0; i < width; i++) v = (v << 1) | dataStream[offset + i];
    return v;
  };
  const mode = readBits(0, 4);
  assert.equal(mode, 0b0100, "Mode indicator must be Byte mode (0100)");
  const countWidth = version <= 9 ? 8 : 16;
  const byteLen = readBits(4, countWidth);
  const decodedBytes = new Uint8Array(byteLen);
  let bitOff = 4 + countWidth;
  for (let i = 0; i < byteLen; i++) {
    decodedBytes[i] = readBits(bitOff, 8);
    bitOff += 8;
  }
  const decodedText = Buffer.from(decodedBytes).toString("utf8");
  assert.equal(
    decodedText,
    expectedText,
    `Decoded QR payload mismatch for V${version}`,
  );
}

/* -------------------------------------------------------------------------- */
/*  Test Fixtures & Suite                                                     */
/* -------------------------------------------------------------------------- */

const PERIODS = [
  { index: 1, label: "第1节", startTime: "08:00", endTime: "08:45" },
  { index: 2, label: "第2节", startTime: "08:55", endTime: "09:40" },
  { index: 3, label: "第3节", startTime: "10:00", endTime: "10:45" },
  { index: 4, label: "第4节", startTime: "10:55", endTime: "11:40" },
  { index: 5, label: "第5节", startTime: "14:00", endTime: "14:45" },
  { index: 6, label: "第6节", startTime: "14:55", endTime: "15:40" },
  { index: 7, label: "第7节", startTime: "16:00", endTime: "16:45" },
  { index: 8, label: "第8节", startTime: "16:55", endTime: "17:40" },
];

function makeMySchedule() {
  return {
    id: "term-2026-fall",
    name: "2026 秋季学期",
    kind: "fall",
    startDate: "2026-08-31",
    endDate: "2027-01-03",
    totalWeeks: 18,
    periods: PERIODS,
    courses: [
      {
        id: "c1",
        name: "高等数学",
        teacher: "王教授",
        classroom: "一教 201",
        weekday: 1,
        startPeriod: 1,
        endPeriod: 2,
        weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
        color: "sky",
      },
      {
        id: "c2",
        name: "大学物理实验",
        teacher: "李老师",
        classroom: "实验楼 B302",
        weekday: 2,
        startPeriod: 5,
        endPeriod: 6,
        weeks: [1, 3, 5, 7, 9, 11, 13, 15],
        color: "violet",
      },
      {
        id: "c3",
        name: "英语口语",
        teacher: "",
        classroom: "外语楼 105",
        weekday: 4,
        startPeriod: 3,
        endPeriod: 4,
        weeks: [2, 4, 6, 8, 10, 12, 14, 16],
        color: "emerald",
      },
      {
        id: "c4",
        name: "新生研讨课",
        teacher: "陈老师",
        classroom: "",
        weekday: 5,
        startPeriod: 7,
        endPeriod: 8,
        weeks: [5],
        color: "amber",
      },
      {
        id: "c5",
        name: "数据结构",
        teacher: "顾林",
        classroom: "尚七 513",
        weekday: 1,
        startPeriod: 5,
        endPeriod: 6,
        weeks: [1, 2, 3, 4, 6, 7, 8],
        color: "cyan",
      },
    ],
  };
}

function wrapSharePayload(version, bytes) {
  const payload = Buffer.from(bytes).toString("base64url");
  const checksum = crc32(Buffer.from(payload)).toString(16).padStart(8, "0");
  return `DS${version}:${payload}.${checksum}`;
}

function legacyCodeFor(compressedToken) {
  const encoded = compressedToken.slice(4, compressedToken.indexOf("."));
  return wrapSharePayload(1, inflateRawSync(Buffer.from(encoded, "base64url")));
}

async function run() {
  const { load } = createTsLoader();
  const qrMod = load("src/utils/qrMatrix.ts");
  const shareMod = load("src/utils/scheduleShare.ts");

  /* ---------------- 1. QR Matrix Generator Tests ---------------- */
  const versionBoundaryCases = [
    { text: "", expectedVersion: 1 },
    { text: "A".repeat(17), expectedVersion: 1 },
    { text: "B".repeat(18), expectedVersion: 2 },
    { text: "C".repeat(32), expectedVersion: 2 },
    { text: "D".repeat(53), expectedVersion: 3 },
    { text: "E".repeat(78), expectedVersion: 4 },
    { text: "F".repeat(106), expectedVersion: 5 },
    { text: "G".repeat(134), expectedVersion: 6 },
    { text: "H".repeat(154), expectedVersion: 7 },
    { text: "I".repeat(192), expectedVersion: 8 },
    { text: "J".repeat(230), expectedVersion: 9 },
    { text: "K".repeat(271), expectedVersion: 10 },
    { text: "L".repeat(272), expectedVersion: 11 },
    { text: "L".repeat(321), expectedVersion: 11 },
    { text: "M".repeat(367), expectedVersion: 12 },
    { text: "N".repeat(425), expectedVersion: 13 },
    { text: "O".repeat(458), expectedVersion: 14 },
    { text: "P".repeat(520), expectedVersion: 15 },
    { text: "Q".repeat(586), expectedVersion: 16 },
    { text: "R".repeat(644), expectedVersion: 17 },
    { text: "S".repeat(718), expectedVersion: 18 },
    { text: "T".repeat(792), expectedVersion: 19 },
    { text: "U".repeat(858), expectedVersion: 20 },
    { text: "DS1:中文测试课表口令🎉.01234567", expectedVersion: 3 },
  ];

  for (const tc of versionBoundaryCases) {
    const qr = qrMod.generateQrMatrix(tc.text);
    assert.ok(qr, `Expected QR matrix for length ${Buffer.byteLength(tc.text)}`);
    assert.equal(qr.version, tc.expectedVersion);
    assert.equal(qr.size, tc.expectedVersion * 4 + 17);
    verifyQrMatrixFully(qr, tc.text);
  }

  assert.equal(qrMod.generateQrMatrix("X".repeat(859)), null);
  assert.equal(qrMod.generateQrMatrix("课表".repeat(144)), null);
  assert.equal(qrMod.generateQrMatrix(null), null);

  /* ---------------- 2. Share Code Codec Tests ---------------- */
  assert.equal(shareMod.encodeWeeksSpec([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]), "1-16");
  assert.equal(shareMod.encodeWeeksSpec([1, 3, 5, 7, 9, 11, 13, 15]), "1-15:2");
  assert.equal(shareMod.encodeWeeksSpec([2, 4, 6, 8, 10, 12, 14, 16]), "2-16:2");
  assert.equal(shareMod.encodeWeeksSpec([5]), "5");
  assert.equal(shareMod.encodeWeeksSpec([1, 2, 3, 4, 6, 7, 8]), "1-4,6-8");
  assert.deepEqual(shareMod.decodeWeeksSpec("1-15:2"), [1, 3, 5, 7, 9, 11, 13, 15]);
  assert.deepEqual(shareMod.decodeWeeksSpec("1-4,6-8,12"), [1, 2, 3, 4, 6, 7, 8, 12]);

  const mySchedule = makeMySchedule();
  const token = shareMod.encodeScheduleShareCode(mySchedule, "小明");
  assert.match(token, /^DS2:[A-Za-z0-9_-]+\.[0-9a-f]{8}$/);
  const legacyCode = legacyCodeFor(token);
  assert.ok(token.length < legacyCode.length);

  const decoded = shareMod.decodeScheduleShareCode(token);
  assert.equal(decoded.nickname, "小明");
  assert.equal(decoded.scheduleName, "2026 秋季学期");
  assert.equal(decoded.totalWeeks, 18);
  assert.equal(decoded.startDate, "2026-08-31");
  assert.equal(decoded.courses.length, 5);
  assert.deepEqual(decoded.courses[0], {
    n: "高等数学",
    d: 1,
    s: 1,
    e: 2,
    w: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
    r: "一教 201",
    t: "王教授",
  });
  assert.deepEqual(decoded.courses[1].w, [1, 3, 5, 7, 9, 11, 13, 15]);
  assert.deepEqual(decoded.courses[2].w, [2, 4, 6, 8, 10, 12, 14, 16]);
  assert.equal(decoded.courses[2].t, undefined);
  assert.deepEqual(decoded.courses[3].w, [5]);
  assert.equal(decoded.courses[3].r, undefined);
  assert.equal(decoded.courses[3].t, "陈老师");

  assert.deepEqual(shareMod.decodeScheduleShareCode(legacyCode), decoded);
  const wrappedToken = token.slice(0, 28) + "\r\n" + token.slice(28);
  assert.deepEqual(shareMod.decodeScheduleShareCode(wrappedToken), decoded);

  // Extraction from noisy WeChat/QQ surrounding text
  const wrappedChat = `嗨，这是我这学期的课表，复制到 Dark Study 就能看共同空课啦！\n  ${token}  \n周末一起自习吗？`;
  const decodedFromChat = shareMod.decodeScheduleShareCode(wrappedChat);
  assert.equal(decodedFromChat.nickname, "小明");
  assert.equal(decodedFromChat.courses.length, 5);

  // Tampered payload & tampered checksum must throw clear Chinese errors
  const dotPos = token.lastIndexOf(".");
  const flippedPayloadChar = token[6] === "A" ? "B" : "A";
  const tamperedPayload = token.slice(0, 6) + flippedPayloadChar + token.slice(7);
  assert.throws(
    () => shareMod.decodeScheduleShareCode(tamperedPayload),
    /校验失败/,
  );

  const flippedHex = token[dotPos + 1] === "0" ? "1" : "0";
  const tamperedChecksum = token.slice(0, dotPos + 1) + flippedHex + token.slice(dotPos + 2);
  assert.throws(
    () => shareMod.decodeScheduleShareCode(tamperedChecksum),
    /校验失败/,
  );

  assert.throws(() => shareMod.decodeScheduleShareCode(""), /请先粘贴/);
  assert.throws(() => shareMod.decodeScheduleShareCode("随便一段没有口令的文字"), /DS1:/);
  assert.throws(() => shareMod.decodeScheduleShareCode("DS1:truncated"), /不完整/);

  assert.throws(
    () => shareMod.decodeScheduleShareCode(wrapSharePayload(2, Buffer.from([255, 255]))),
    /内容损坏/,
  );
  assert.throws(
    () => shareMod.decodeScheduleShareCode(wrapSharePayload(2, deflateRawSync(Buffer.alloc(600 * 1024)))),
    /超出大小上限/,
  );

  /* ---------------- 3. Full Semester QR Tests ---------------- */
  const courseNames = [
    "嵌入式系统设计", "数据结构与算法", "概率论与数理统计", "操作系统原理",
    "计算机网络", "大学英语", "数据库系统", "计算机组成原理", "软件工程",
    "形势与政策", "大学体育", "数字逻辑实验", "工程数学", "离散数学", "工程伦理",
  ];
  const semesterCourses = courseNames.map((name, i) => ({
    id: `course-${i}`,
    name,
    teacher: ["张老师", "刘老师", "李老师", "周老师", "陈老师"][i % 5],
    classroom: `教学楼 A${100 + i}`,
    weekday: (i % 5) + 1,
    startPeriod: ((i % 4) * 2) + 1,
    endPeriod: ((i % 4) * 2) + 2,
    weeks: i < 8 ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16] : [1, 2, 3, 4],
    color: "sky",
  }));
  const semester = { ...mySchedule, courses: semesterCourses };
  const semesterCode = shareMod.encodeScheduleShareCode(semester, "小明");
  const legacySemesterCode = legacyCodeFor(semesterCode);
  assert.ok(semesterCode.length < legacySemesterCode.length * 0.7);
  const semesterQr = qrMod.generateQrMatrix(semesterCode);
  assert.ok(semesterQr);
  verifyQrMatrixFully(semesterQr, semesterCode);
  const decodedSemester = shareMod.decodeScheduleShareCode(semesterCode);
  assert.deepEqual(decodedSemester, shareMod.decodeScheduleShareCode(legacySemesterCode));
  assert.equal(decodedSemester.courses.length, 15);
  assert.deepEqual(decodedSemester.courses.at(-1).w, [1, 2, 3, 4]);
  console.log(`15-course semester: ${legacySemesterCode.length} -> ${semesterCode.length} characters (QR V${semesterQr.version})`);

  const largeSemester = {
    ...semester,
    courses: Array.from({ length: 400 }, (_, i) => ({
      ...semesterCourses[i % semesterCourses.length],
      id: `large-${i}`,
      name: `${courseNames[i % courseNames.length]}第${i + 1}专题`,
    })),
  };
  const largeCode = shareMod.encodeScheduleShareCode(largeSemester);
  assert.equal(qrMod.generateQrMatrix(largeCode), null);
  assert.equal(shareMod.decodeScheduleShareCode(largeCode).courses.length, 400);

  /* ---------------- 4. Multi-Peer Common Free Slot Radar Tests ---------------- */
  const peerA = {
    id: "peer-a",
    nickname: "室友A",
    color: "violet",
    scheduleName: "大二下",
    totalWeeks: 18,
    startDate: "2026-08-31",
    active: true,
    importedAt: 1000,
    courses: [
      // Mon P1-2 (busy together with me!)
      { n: "线性代数", d: 1, s: 1, e: 2, w: [1, 2, 3, 4, 5], r: "二教 101" },
      // Wed P1-4 (leaves Wed P5-8 completely free for everyone!)
      { n: "操作系统", d: 3, s: 1, e: 4, w: [5], r: "计科楼 305" },
      // Thu P1-8 (occupies all of Thursday)
      { n: "金工实习", d: 4, s: 1, e: 8, w: [5] },
    ],
  };

  const peerB = {
    id: "peer-b",
    nickname: "对象",
    color: "rose",
    scheduleName: "设计学院",
    totalWeeks: 18,
    startDate: "2026-08-31",
    active: true,
    importedAt: 2000,
    courses: [
      // Mon P3-4
      { n: "视觉传达", d: 1, s: 3, e: 4, w: [5], r: "艺设 202" },
      // Tue P1-4
      { n: "色彩构成", d: 2, s: 1, e: 4, w: [5] },
      // Fri P1-6 (with my Fri P7-8, leaves Fri 0 free slots!)
      { n: "素描实训", d: 5, s: 1, e: 6, w: [5] },
    ],
  };

  const inactivePeer = {
    id: "peer-off",
    nickname: "已隐藏好友",
    color: "amber",
    scheduleName: "隐藏课表",
    totalWeeks: 18,
    startDate: "2026-08-31",
    active: false,
    importedAt: 3000,
    courses: [
      // Would block Wed P5-8 if active, must be ignored!
      { n: "占满课", d: 3, s: 5, e: 8, w: [5] },
    ],
  };

  // In week 5:
  // Me: Mon P1-2 (高数), Tue P5-6 (大物实验, odd week!), Fri P7-8 (新生研讨课). (Mon P5-6 数据结构 skips week 5!)
  // PeerA: Mon P1-2, Wed P1-4, Thu P1-8
  // PeerB: Mon P3-4, Tue P1-4, Fri P1-6
  // Result per day (Mon-Fri, 8 periods each = 40 slots):
  // - Mon: P1-2 busy (Me + PeerA), P3-4 busy (PeerB), P5-8 ALL FREE (4 contiguous!)
  // - Tue: P1-4 busy (PeerB), P5-6 busy (Me), P7-8 ALL FREE (2 contiguous)
  // - Wed: P1-4 busy (PeerA), P5-8 ALL FREE (4 contiguous!)
  // - Thu: P1-8 busy (PeerA) -> 0 free
  // - Fri: P1-6 busy (PeerB), P7-8 busy (Me) -> 0 free
  // Total allFree slots = 4 + 2 + 4 = 10 / 40
  const radar = shareMod.computeCommonFreeSlots(
    mySchedule,
    [peerA, peerB, inactivePeer],
    5,
  );

  assert.equal(radar.totalPeople, 3, "Only active peers + me counted");
  assert.equal(radar.totalSlotCount, 40);
  assert.equal(radar.allFreeSlotCount, 10);

  // Check Mon P1 cell (both Me and PeerA busy, PeerB free)
  const monP1 = radar.cellMap["1-1"];
  assert.equal(monP1.allFree, false);
  assert.equal(monP1.freeCount, 1);
  assert.deepEqual(monP1.freePeople, ["对象"]);
  assert.equal(monP1.busy.length, 2);
  assert.equal(monP1.busy[0].isMe, true);
  assert.equal(monP1.busy[0].personName, "我");
  assert.equal(monP1.busy[0].courseName, "高等数学");
  assert.equal(monP1.busy[1].isMe, false);
  assert.equal(monP1.busy[1].personName, "室友A");
  assert.equal(monP1.busy[1].courseName, "线性代数");
  assert.equal(monP1.busy[1].classroom, "二教 101");

  // Check Wed P5 cell (all 3 free, inactivePeer ignored)
  const wedP5 = radar.cellMap["3-5"];
  assert.equal(wedP5.allFree, true);
  assert.equal(wedP5.freeCount, 3);
  assert.deepEqual(wedP5.freePeople, ["我", "室友A", "对象"]);
  assert.equal(wedP5.busy.length, 0);

  // Check recommendedBlocks sorted longest first: Mon P5-8 (4), Wed P5-8 (4), Tue P7-8 (2)
  assert.equal(radar.recommendedBlocks.length, 3);
  assert.deepEqual(radar.recommendedBlocks[0], {
    weekday: 1,
    dayLabel: "周一",
    startPeriod: 5,
    endPeriod: 8,
    startTime: "14:00",
    endTime: "17:40",
    periodCount: 4,
  });
  assert.deepEqual(radar.recommendedBlocks[1], {
    weekday: 3,
    dayLabel: "周三",
    startPeriod: 5,
    endPeriod: 8,
    startTime: "14:00",
    endTime: "17:40",
    periodCount: 4,
  });
  assert.deepEqual(radar.recommendedBlocks[2], {
    weekday: 2,
    dayLabel: "周二",
    startPeriod: 7,
    endPeriod: 8,
    startTime: "16:00",
    endTime: "17:40",
    periodCount: 2,
  });

  // Weekend toggle includes Sat/Sun (56 total slots, adding 16 free slots on Sat+Sun)
  const radarWithWeekend = shareMod.computeCommonFreeSlots(
    mySchedule,
    [peerA, peerB],
    5,
    { includeWeekend: true },
  );
  assert.equal(radarWithWeekend.weekdays.length, 7);
  assert.equal(radarWithWeekend.totalSlotCount, 56);
  assert.equal(radarWithWeekend.allFreeSlotCount, 26);
  assert.equal(radarWithWeekend.recommendedBlocks[0].periodCount, 8);

  /* ---------------- 5. Zustand Peer Store Tests ---------------- */
  const memStorage = new Map();
  const { load: loadStore } = createTsLoader({
    "react-native": { Platform: { OS: "ios" } },
    "@/utils/storage": {
      coordinatedJSONStorage: () => ({
        getItem: async (k) => memStorage.get(k) ?? null,
        setItem: async (k, v) => { memStorage.set(k, v); },
        removeItem: async (k) => { memStorage.delete(k); },
      }),
    },
  });
  const { usePeerSchedules } = loadStore("src/store/usePeerSchedules.ts");

  const imported1 = usePeerSchedules
    .getState()
    .importPeerFromCode(wrappedChat, "死党B");
  assert.equal(imported1.nickname, "死党B");
  assert.equal(imported1.active, true);
  assert.equal(usePeerSchedules.getState().peers.length, 1);

  usePeerSchedules.getState().togglePeerActive(imported1.id);
  assert.equal(usePeerSchedules.getState().peers[0].active, false);

  usePeerSchedules.getState().renamePeer(imported1.id, "室友小王");
  assert.equal(usePeerSchedules.getState().peers[0].nickname, "室友小王");

  // Invalid import throws and leaves existing peers untouched
  assert.throws(
    () => usePeerSchedules.getState().importPeerFromCode("DS1:bad.00000000"),
    /校验失败/,
  );
  assert.equal(usePeerSchedules.getState().peers.length, 1);

  usePeerSchedules.getState().removePeer(imported1.id);
  assert.equal(usePeerSchedules.getState().peers.length, 0);

  usePeerSchedules.getState().importPeerFromCode(token);
  assert.equal(usePeerSchedules.getState().peers.length, 1);
  usePeerSchedules.getState().clearPeers();
  assert.equal(usePeerSchedules.getState().peers.length, 0);

  console.log(
    "PASS: qrMatrix (V1–V20 RS/BCH/Golay and byte decode), scheduleShare (DS1 compatibility, DS2 compression, chat extraction, checksum, full semester QR, multi-peer free-slot radar), and usePeerSchedules store",
  );
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
