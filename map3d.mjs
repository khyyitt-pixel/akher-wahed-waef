// map3d.mjs — one district of the Egyptian world: streets, buildings, landmarks, props.
// Deterministic per seed, so a district is identical every time it streams back in.

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeDistrict(opts = {}) {
const MAP = { size: 240, half: 120 };

const SEED = opts.seed || 20261222;
  const TH = opts.theme || {};
  const rng = mulberry32(SEED);
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
const rr = (a, b) => a + rng() * (b - a);

const STREETS = [
  // main road east-west and north-south, plus alleys
  { x1: -120, z1: -7, x2: 120, z2: 7, type: 'road' },
  { x1: -7, z1: -120, x2: 7, z2: 120, type: 'road' },
  { x1: -120, z1: -64, x2: 120, z2: -56, type: 'alley' },
  { x1: -120, z1: 56, x2: 120, z2: 64, type: 'alley' },
  { x1: -64, z1: -120, x2: -56, z2: 120, type: 'alley' },
  { x1: 56, z1: -120, x2: 64, z2: 120, type: 'alley' },
  { x1: -120, z1: 100, x2: 120, z2: 108, type: 'alley' },
  { x1: -120, z1: -108, x2: 120, z2: -100, type: 'alley' },
];

// reserved plots (landmarks are placed by hand)
const RESERVED = [
  { x1: 8, z1: -46, x2: 54, z2: -8 },    // metro station
  { x1: -50, z1: 12, x2: -8, z2: 50 },   // mosque square
  { x1: -54, z1: -46, x2: -10, z2: -12 },// koshary corner / shops
  { x1: 68, z1: 18, x2: 94, z2: 42 },     // enterable room (east)
  { x1: -98, z1: 66, x2: -70, z2: 94 },   // enterable room (west)
  { x1: 14, z1: 64, x2: 46, z2: 94 },     // enterable shop (south)
  { x1: 58, z1: 58, x2: 114, z2: 114 },   // tourist landmark plaza
  { x1: -118, z1: -118, x2: -60, z2: -60 }, // informal quarter (عشوائيات)
];

// a site can claim its own plots (المقطم's campus and its cliff), so nothing is built
// through the buildings it puts up by hand
if (opts.reserve) for (const r of opts.reserve) RESERVED.push(r);

// the tourist landmark sits on its own paved plaza, and the informal quarter is a
// different city block altogether: unpainted red brick, unfinished top floors, alleys
// too narrow for a car. Both are reserved above so the ordinary blocks stay clear.
const INFORMAL = { x1: -116, z1: -116, x2: -62, z2: -62 };
const PLAZA = { x1: 58, z1: 58, x2: 114, z2: 114 };

const BRICK = TH.brick || ['#c08b62', '#caa079', '#a97c55', '#d2b08a', '#b58a63', '#c79771', '#9d7350', '#d8b992'];
const PAINT = TH.paint || ['#9aa8b0', '#b07a5c', '#8aa196', '#c0ad8a', '#a1735c'];
const ROOF = TH.roof || ['#7a6450', '#8a7157', '#6b5844', '#95795c'];

const BUILDINGS = [];
const PROPS = [];

function addBuilding(x1, z1, x2, z2, h, kind, opts = {}) {
  const b = {
    x1, z1, x2, z2, h, kind,
    color: opts.color || (kind === 'shop' ? pick(PAINT) : pick(BRICK)),
    roof: opts.roof || pick(ROOF),
    enterable: !!opts.enterable,
    door: opts.door || null,
    shop: opts.shop || null,
    floors: Math.max(1, Math.round(h / 3.2)),
  };
  BUILDINGS.push(b);
  return b;
}

function insideReserved(x1, z1, x2, z2) {
  return RESERVED.some((r) => x1 < r.x2 && r.x1 < x2 && z1 < r.z2 && r.z1 < z2);
}

// keeps generated blocks off the drawn street network, so alleys really connect
function clipToStreets(rect) {
  let rects = [rect];
  for (const s of STREETS) {
    const next = [];
    for (const r of rects) {
      const hit = r.x1 < s.x2 + 0.9 && s.x1 - 0.9 < r.x2 && r.z1 < s.z2 + 0.9 && s.z1 - 0.9 < r.z2;
      if (!hit) { next.push(r); continue; }
      const horiz = (s.x2 - s.x1) > (s.z2 - s.z1);
      if (horiz) {
        const a = { ...r, z2: s.z1 - 0.9 }, b = { ...r, z1: s.z2 + 0.9 };
        if (a.z2 - a.z1 >= 7.5) next.push(a);
        if (b.z2 - b.z1 >= 7.5) next.push(b);
      } else {
        const a = { ...r, x2: s.x1 - 0.9 }, b = { ...r, x1: s.x2 + 0.9 };
        if (a.x2 - a.x1 >= 7.5) next.push(a);
        if (b.x2 - b.x1 >= 7.5) next.push(b);
      }
    }
    rects = next;
  }
  return rects;
}

// ---- procedural blocks -----------------------------------------------------
// Each quadrant is filled with tight brick buildings separated by narrow alleys.
const quadrants = [
  { x: 9, z: 9, w: 108, d: 108 },
  { x: -117, z: 9, w: 108, d: 108 },
  { x: 9, z: -117, w: 108, d: 108 },
  { x: -117, z: -117, w: 108, d: 108 },
];

for (const q of quadrants) {
  const cols = 3, rows = 3;
  const cw = q.w / cols, cd = q.d / rows;
  for (let cx = 0; cx < cols; cx++) {
    for (let cz = 0; cz < rows; cz++) {
      const bx = q.x + cx * cw, bz = q.z + cz * cd;
      if (rng() < 0.1) continue; // empty lot / courtyard
      const pad = rr(2.2, 4.4);
      let x1 = bx + pad, z1 = bz + pad;
      let x2 = bx + cw - rr(2.2, 5.5), z2 = bz + cd - rr(2.2, 5.5);
      if (x2 - x1 < 9 || z2 - z1 < 9) continue;
      if (insideReserved(x1, z1, x2, z2)) continue;
      // one height band per plot so a block reads as a block, not stacked boxes
      const baseH = rr(9.5, 13.5);
      for (const piece of clipToStreets({ x1, z1, x2, z2 })) {
        const px1 = piece.x1, pz1 = piece.z1, px2 = piece.x2, pz2 = piece.z2;
        if (px2 - px1 < 7 || pz2 - pz1 < 7) continue;
        // split some plots into two narrow buildings (alleys)
        if (rng() < 0.45 && pz2 - pz1 > 18) {
          const mid = (pz1 + pz2) / 2 + rr(-2, 2);
          const h1 = baseH + rr(-1.1, 1.1), h2 = baseH + rr(-1.1, 1.1);
          addBuilding(px1, pz1, px2, mid - 1.6, h1, 'brick');
          addBuilding(px1, mid + 1.6, px2, pz2, h2, 'brick');
        } else {
          const h = rng() < 0.16 ? baseH * rr(1.45, 1.75) : baseH + rr(-1.3, 1.3);
          addBuilding(px1, pz1, px2, pz2, h, rng() < 0.25 ? 'shop' : 'brick');
        }
      }
    }
  }
}

// ---- hand-placed landmarks ------------------------------------------------
// Metro station: hall with pillars + platform + big signs, on the main road.
const METRO = {
  hall: { x1: 12, z1: -42, x2: 48, z2: -12 },
  name: TH.station || 'محطة المترو',
  lines: TH.stationLines || ['الخط الأول'],
  exits: [{ x: 18, z: -12 }, { x: 42, z: -12 }],
};
// the hall has to be enterable, otherwise the whole footprint is one solid box and the
// station is a building you can only look at from outside
addBuilding(12, -42, 48, -14, 7.5, 'metro', { color: '#c9c3b4', roof: '#8a8478', enterable: true, door: { side: 'south', pos: 0.5, w: 6 } });

// mosque with minaret and dome on the west square
const MOSQUE = { x1: -46, z1: 16, x2: -14, z2: 44, name: TH.mosque || 'الجامع' };
addBuilding(-46, 16, -14, 44, 9, 'mosque', { color: '#d8cbb0', roof: '#7e8b7a' });

// koshary shop corner (enterable room with loot)
const KOSHARY = { x1: -43, z1: -28, x2: -29, z2: -16, name: 'كشري أبو طارق' };
addBuilding(-43, -28, -29, -16, 4.5, 'shop', { color: '#a8724f', roof: '#6d5a48', enterable: true, door: { side: 'south', pos: 0.5, w: 2.4 }, shop: 'كشري أبو طارق' });
// coffee shop and bakery: same room spec, doors facing the street
const COFFEE = { x1: -57, z1: 12, x2: -43, z2: 24, name: TH.coffee || 'القهوة' };
addBuilding(-57, 12, -46.6, 24, 4.5, 'shop', { color: '#7d5a3c', roof: '#6d5a48', enterable: true, door: { side: 'north', pos: 0.5, w: 2.4 }, shop: 'قهوة الأمانة' });
const BAKERY = { x1: -71, z1: 12, x2: -57, z2: 24, name: TH.bakery || 'المخبز' };
addBuilding(-71, 12, -57, 24, 4.5, 'shop', { color: '#8a6a44', roof: '#6d5a48', enterable: true, door: { side: 'north', pos: 0.5, w: 2.4 }, shop: 'مخبز الفطير' });

// a couple of enterable rooms along the alleys — but not on a site that lays out its own
// plots by hand (المقطم's campus forecourt sits exactly here)
if (!opts.reserve) addBuilding(70, 20, 92, 40, 6, 'brick', { enterable: true, door: { side: 'west', pos: 0.5, w: 3.4 } });
addBuilding(-96, 68, -72, 92, 6.5, 'brick', { enterable: true, door: { side: 'north', pos: 0.5, w: 3.4 } });
addBuilding(16, 66, 44, 92, 7, 'shop', { enterable: true, door: { side: 'south', pos: 0.35, w: 4 } });

// ---- informal quarter (عشوائيات) -------------------------------------------
// Dense unpainted red brick, unfinished top floors with rebar, 2 m alleys, wires
// overhead. It is a real district type, so it is built as its own block: no
// pavements, no wide street, nothing aligned.
const INFO_COLS = TH.informal || ['#a8543c', '#b25f42', '#9c4c36', '#b56a48', '#a05a40'];
const REBAR = [];
if (opts.informal !== false) {
  const cell = 9.4;
  for (let gx = INFORMAL.x1 + 3; gx < INFORMAL.x2 - 6; gx += cell) {
    for (let gz = INFORMAL.z1 + 3; gz < INFORMAL.z2 - 6; gz += cell) {
      if (rng() < 0.1) continue;
      const w = cell - rr(1.6, 2.4), d = cell - rr(1.6, 2.4);
      const h = rr(6.4, 12.8) + (rng() < 0.35 ? rr(1.5, 3.2) : 0);
      const b = addBuilding(gx, gz, gx + w, gz + d, h, 'informal', { color: INFO_COLS[Math.floor(rng() * INFO_COLS.length)], roof: '#8d7b62' });
      b.informal = true;
      b.unfinished = rng() < 0.55;
      if (b.unfinished) REBAR.push({ x: (b.x1 + b.x2) / 2, z: (b.z1 + b.z2) / 2, h, sx: w * 0.72, sz: d * 0.72 });
      if (rng() < 0.5) PROPS.push({ type: 'wire', x: (b.x1 + b.x2) / 2, z: b.z2 + 1.1, rot: 0, len: w + 2 });
      if (rng() < 0.22) PROPS.push({ type: 'trash', x: b.x2 + 1.0, z: b.z1 + 1.4, rot: rng() * 3 });
    }
  }
}

// ---- collision -------------------------------------------------------------
const COLLIDERS = [];
const solid = (x1, z1, x2, z2) => COLLIDERS.push({ x1, z1, x2, z2 });

for (const b of BUILDINGS) {
  if (!b.enterable) { solid(b.x1, b.z1, b.x2, b.z2); continue; }
  const t = 0.5;
  const d = b.door || { side: 'south', pos: 0.5, w: 3.4 };
  const { x1, z1, x2, z2 } = b;
  // four walls, one with a doorway gap
  if (d.side !== 'north') solid(x1, z1, x2, z1 + t); else { const gx = x1 + (x2 - x1) * d.pos; solid(x1, z1, gx - d.w / 2, z1 + t); solid(gx + d.w / 2, z1, x2, z1 + t); }
  if (d.side !== 'south') solid(x1, z2 - t, x2, z2); else { const gx = x1 + (x2 - x1) * d.pos; solid(x1, z2 - t, gx - d.w / 2, z2); solid(gx + d.w / 2, z2 - t, x2, z2); }
  if (d.side !== 'west') solid(x1, z1, x1 + t, z2); else { const gz = z1 + (z2 - z1) * d.pos; solid(x1, z1, x1 + t, gz - d.w / 2); solid(x1, gz + d.w / 2, x1 + t, z2); }
  if (d.side !== 'east') solid(x2 - t, z1, x2, z2); else { const gz = z1 + (z2 - z1) * d.pos; solid(x2 - t, z1, x2, gz - d.w / 2); solid(x2 - t, gz + d.w / 2, x2, z2); }
}

// metro hall: pillars only, so you can run through it
for (let i = 0; i < 4; i++) {
  const px = 18 + i * 9;
  solid(px - 0.6, -30, px + 0.6, -28.8);
  solid(px - 0.6, -22, px + 0.6, -20.8);
}

// ---- props -----------------------------------------------------------------
// the landmark plaza: one paved slab with a low kerb, so the landmark reads as a
// destination square rather than a building dropped in a street
PROPS.push({ type: 'plaza', x: (PLAZA.x1 + PLAZA.x2) / 2, z: (PLAZA.z1 + PLAZA.z2) / 2,
  sx: PLAZA.x2 - PLAZA.x1, sz: PLAZA.z2 - PLAZA.z1 });

function addProp(type, x, z, rot = 0, extra = {}) {
  // nothing street-side belongs inside a room you can walk into
  if (BUILDINGS.some((b) => b.enterable && x > b.x1 - 1.8 && x < b.x2 + 1.8 && z > b.z1 - 1.8 && z < b.z2 + 1.8)) return;
  PROPS.push({ type, x, z, rot, ...extra });
}

const CAR_COLORS = ['#b8bcc0', '#8d9298', '#c2c8cc', '#6f7b86', '#a5483a', '#3f5f7a', '#d8d2c4', '#5a5f63'];
// parked cars along the main roads
for (let i = 0; i < 14; i++) {
  const side = rng() < 0.5 ? -1 : 1;
  const x = rr(-110, 110);
  addProp('car', x, side * rr(8.5, 10.5), side > 0 ? 0 : Math.PI, { color: pick(CAR_COLORS), flip: rng() < 0.12 });
}
for (let i = 0; i < 12; i++) {
  const side = rng() < 0.5 ? -1 : 1;
  const z = rr(-110, 110);
  addProp('car', side * rr(8.5, 10.5), z, side > 0 ? Math.PI / 2 : -Math.PI / 2, { color: pick(CAR_COLORS), flip: rng() < 0.12 });
}
// alley clutter
for (let i = 0; i < 46; i++) {
  const x = rr(-115, 115), z = rr(-115, 115);
  const t = rng();
  if (t < 0.3) addProp('crate', x, z, rng() * 3);
  else if (t < 0.55) addProp('barrel', x, z, 0);
  else if (t < 0.72) addProp('tire', x, z, 0);
  else if (t < 0.88) addProp('trash', x, z, rng() * 3);
  else addProp('cart', x, z, rng() * 3);
}
// palms and acacias
for (let i = 0; i < 22; i++) {
  const x = rr(-112, 112), z = rr(-112, 112);
  if (x > METRO.hall.x1 - 4 && x < METRO.hall.x2 + 4 && z > METRO.hall.z1 - 6 && z < METRO.hall.z2 + 4) continue;
  addProp(rng() < 0.6 ? 'palm' : 'tree', x, z, rng() * 6);
}
// metro platform benches and barriers
for (let i = 0; i < 6; i++) addProp('bench', 16 + i * 5, -36, 0);

// ---- street dressing: clutter hugging the kerbs, middle of the street stays open
const placed = [];
const roomFor = (x, z, r) => placed.every((q) => Math.hypot(q.x - x, q.z - z) > r + q.r);

for (const st of STREETS) {
  const horiz = (st.x2 - st.x1) > (st.z2 - st.z1);
  const along0 = horiz ? st.x1 : st.z1;
  const along1 = horiz ? st.x2 : st.z2;
  const mid = horiz ? (st.z1 + st.z2) / 2 : (st.x1 + st.x2) / 2;
  const halfW = ((horiz ? st.z2 - st.z1 : st.x2 - st.x1) / 2) - 0.9;
  const step = st.type === 'road' ? 13 : 8;
  for (let t = along0 + 3; t < along1 - 3; t += step) {
    for (const side of [-1, 1]) {
      if (rng() < 0.18) continue;
      const x = horiz ? t + rr(-2.2, 2.2) : mid + side * rr(Math.max(1.5, halfW * 0.58), halfW);
      const z = horiz ? mid + side * rr(Math.max(1.5, halfW * 0.58), halfW) : t + rr(-2.2, 2.2);
      if (Math.abs(x) > 116 || Math.abs(z) > 116) continue;
      if (blockedAt(x, z, 0.9)) continue;
      if (!roomFor(x, z, 1.9)) continue;
      const r = rng();
      if (r < 0.24 && st.type === 'road') { addProp('car', x, z, horiz ? 0 : Math.PI / 2, { color: pick(CAR_COLORS), flip: rng() < 0.1 }); placed.push({ x, z, r: 2.4 }); }
      else if (r < 0.4) { addProp('crate', x, z, rng() * 3); placed.push({ x, z, r: 0.8 }); }
      else if (r < 0.55) { addProp('barrel', x, z, 0); placed.push({ x, z, r: 0.6 }); }
      else if (r < 0.7) { addProp('tire', x, z, 0); placed.push({ x, z, r: 0.5 }); }
      else if (r < 0.85) { addProp('trash', x, z, rng() * 3); placed.push({ x, z, r: 0.6 }); }
      else { addProp('cart', x, z, rng() * 3); placed.push({ x, z, r: 1.2 }); }
    }
  }
}
// palms along the main roads
for (let i = 0; i < 16; i++) {
  const x = rr(-112, 112), z = (rng() < 0.5 ? -1 : 1) * rr(8.6, 9.6);
  if (x > METRO.hall.x1 - 4 && x < METRO.hall.x2 + 4 && z > METRO.hall.z1 - 6 && z < METRO.hall.z2 + 4) continue;
  if (!blockedAt(x, z, 1.0) && roomFor(x, z, 1.6)) { addProp(rng() < 0.75 ? 'palm' : 'tree', x, z, rng() * 6); placed.push({ x, z, r: 0.6 }); }
}
// market clutter outside the koshary corner
for (let i = 0; i < 8; i++) {
  const x = rr(-52, -20), z = rr(-14, -8);
  if (!blockedAt(x, z, 0.8) && roomFor(x, z, 1.6)) { addProp(rng() < 0.5 ? 'crate' : 'cart', x, z, rng() * 3); placed.push({ x, z, r: 1.0 }); }
}

// keep street furniture clear of every enterable doorway
const doorClear = (x, z, r = 4.5) => !BUILDINGS.some((b) => {
  if (!b.enterable || !b.door) return false;
  const gx = b.x1 + (b.x2 - b.x1) * b.door.pos, gz = b.z1 + (b.z2 - b.z1) * b.door.pos;
  const d = b.door.side === 'south' ? { x: gx, z: b.z2 } : b.door.side === 'north' ? { x: gx, z: b.z1 }
    : b.door.side === 'east' ? { x: b.x2, z: gz } : { x: b.x1, z: gz };
  return Math.hypot(x - d.x, z - d.z) < r;
});
// ---- Cairo street furniture: tuk-tuks, vendor stalls, mosque loudspeaker ---
const TUK_COLORS = ['#2f6b4f', '#8a3a2f', '#2f4f7a', '#7a6a2f', '#3f3f46'];
const tukSpots = [[0, 9.6], [0, -9.6], [30, 9.6], [-30, -9.6], [62, 9.6], [-62, 9.6],
  [9.6, 34], [-9.6, -34], [9.6, 72], [-9.6, 72], [96, -9.6], [-96, 9.6], [30, 44], [-30, 44]];
for (const [x, z] of tukSpots) {
  if (blockedAt(x, z, 1.2) || !doorClear(x, z)) continue;
  addProp('tuk', x + rr(-1.2, 1.2), z + rr(-1.2, 1.2), (x === 0 ? 0 : Math.PI / 2) + rr(-0.25, 0.25), { color: pick(TUK_COLORS) });
}
const stallSpots = [[-22, -12], [-40, -12], [-26, 12], [24, -12], [44, 12], [66, 12],
  [-8, 24], [8, -24], [-64, 12], [12, 64], [-12, 64], [88, 12]];
for (const [x, z] of stallSpots) {
  if (blockedAt(x, z, 1.2) || !doorClear(x, z)) continue;
  addProp('stall', x + rr(-1, 1), z + rr(-1, 1), rr(-0.2, 0.2), { color: pick(['#b8432f', '#2f6b8f', '#c9a13a', '#3f7d5a']) });
}
// mosque loudspeakers on the minaret and the roof corners
for (const [x, z] of [[MOSQUE.x1 + 3, MOSQUE.z1 + 3], [MOSQUE.x2 - 3, MOSQUE.z1 + 3], [MOSQUE.x1 + 3, MOSQUE.z2 - 3], [MOSQUE.x2 - 3, MOSQUE.z2 - 3]]) {
  addProp('speaker', x, z, 0);
}

// solid props block movement
for (const p of PROPS) {
  if (p.type === 'car') solid(p.x - 1.1, p.z - 2.3, p.x + 1.1, p.z + 2.3);
  else if (p.type === 'crate') solid(p.x - 0.5, p.z - 0.5, p.x + 0.5, p.z + 0.5);
  else if (p.type === 'barrel') solid(p.x - 0.35, p.z - 0.35, p.x + 0.35, p.z + 0.35);
  else if (p.type === 'cart') solid(p.x - 1, p.z - 0.6, p.x + 1, p.z + 0.6);
  else if (p.type === 'palm' || p.type === 'tree') solid(p.x - 0.35, p.z - 0.35, p.x + 0.35, p.z + 0.35);
  else if (p.type === 'tuk') solid(p.x - 1.0, p.z - 1.5, p.x + 1.0, p.z + 1.5);
  else if (p.type === 'stall') solid(p.x - 1.1, p.z - 0.8, p.x + 1.1, p.z + 0.8);
}

// ---- signage (canvas-drawn, free) -----------------------------------------
const SIGNS = [
  { text: TH.station || 'محطة المترو', x: 30, y: 6.4, z: -12.2, rot: 0, w: 20, h: 3.2, bg: '#1d4f8f', fg: '#ffffff' },
  { text: TH.stationShort || 'المحطة', x: 30, y: 5.6, z: -41.8, rot: Math.PI, w: 16, h: 2.4, bg: '#1d4f8f', fg: '#ffffff' },
  { text: TH.mosque || 'الجامع', x: -30, y: 7.2, z: 15.8, rot: 0, w: 12, h: 2.2, bg: '#1d6b4f', fg: '#f7f1d8' },
  { text: 'كشري أبو طارق', x: -36, y: 3.4, z: -15.85, rot: 0, w: 8, h: 1.6, bg: '#c0392b', fg: '#fff8e7' },
  { text: 'بقالة الحاج سيد', x: -60, y: 3.6, z: 8.4, rot: 0, w: 7, h: 1.6, bg: '#e0b23c', fg: '#3a2a10' },
  { text: 'فول وطعمية', x: 60, y: 3.6, z: -8.4, rot: Math.PI, w: 7, h: 1.6, bg: '#2e7d5b', fg: '#f4f1e0' },
  { text: 'ورشة نجارة', x: 8.4, y: 3.4, z: 40, rot: -Math.PI / 2, w: 6, h: 1.4, bg: '#3f4a56', fg: '#e8e2d0' },
  { text: 'صيدلية النور', x: -8.4, y: 3.6, z: -40, rot: Math.PI / 2, w: 7, h: 1.6, bg: '#f2f2f2', fg: '#1b6b3a' },
  { text: TH.street || 'شارع الترعة', x: 0, y: 4.6, z: 6.6, rot: Math.PI, w: 5, h: 1.2, bg: '#f7f3e6', fg: '#23405e' },
  { text: TH.juice || 'عصير قصب', x: 80, y: 3.4, z: 6.6, rot: Math.PI, w: 5.5, h: 1.3, bg: '#2f7d32', fg: '#f6f3df' },
  { text: 'تذاكر · Tickets', x: 24, y: 3.4, z: -15.4, rot: 0, w: 7, h: 1.1, bg: '#1d4f8f', fg: '#ffffff' },
  { text: TH.line || 'الخط الأول', x: 34, y: 5.4, z: -35.4, rot: 0, w: 13, h: 1.2, bg: '#1d4f8f', fg: '#ffffff' },
  { text: TH.stationShort || 'المحطة', x: 20, y: 4.6, z: -20.4, rot: Math.PI / 2, w: 6, h: 1.1, bg: '#f2f2f2', fg: '#1d4f8f' },
  { text: 'اتجاه القطار ←', x: 30, y: 2.9, z: -33.2, rot: 0, w: 6, h: 0.9, bg: '#e0b23c', fg: '#2a1b06' },
  { text: TH.coffee || 'القهوة', x: -50, y: 4.0, z: 12.2, rot: 0, w: 8, h: 1.7, bg: '#4a2c1a', fg: '#f6e3b8' , snap: true },
  { text: 'عصير مانجو · فطير', x: 44, y: 3.8, z: -12.2, rot: 0, w: 8, h: 1.6, bg: '#d4691f', fg: '#fff6e0' , snap: true },
  { text: 'ساندوتش فلافل', x: 66, y: 3.6, z: 12.2, rot: Math.PI, w: 7, h: 1.5, bg: '#2f7d32', fg: '#f7f3df' , snap: true },
  { text: 'كشري أبو طارق', x: -28.92, y: 3.6, z: -22, rot: Math.PI / 2, w: 7.0, h: 1.5, bg: '#c0392b', fg: '#fff8e7' },
  { text: 'بوفيه · Buffet', x: 24, y: 3.5, z: 12.2, rot: Math.PI, w: 7, h: 1.4, bg: '#1d4f8f', fg: '#ffffff' , snap: true },
  { text: TH.bakery || 'المخبز', x: -64, y: 3.6, z: 12.2, rot: Math.PI, w: 7, h: 1.5, bg: '#e0b23c', fg: '#3a2a10' , snap: true },
];

// mount the shop signs flat on the nearest real building wall, sized to it
function snapSign(s) {
  let best = null, bd = 1e9;
  for (const b of BUILDINGS) {
    const cx = (b.x1 + b.x2) / 2, cz = (b.z1 + b.z2) / 2;
    const d = Math.hypot(cx - s.x, cz - s.z);
    if (d < bd) { bd = d; best = b; }
  }
  if (!best) return s;
  const dx = Math.abs(s.x - (best.x1 + best.x2) / 2), dz = Math.abs(s.z - (best.z1 + best.z2) / 2);
  const horiz = (best.x2 - best.x1) > (best.z2 - best.z1);
  const wallW = horiz ? best.z2 - best.z1 : best.x2 - best.x1;
  s.w = Math.min(s.w, Math.max(3.5, wallW * 0.55));
  s.h = Math.min(s.h, s.w * 0.22);
  s.y = Math.min(best.h - 0.9, Math.max(3.1, best.h * 0.5));
  if (dx > dz) {
    // east or west face
    s.x = s.x > (best.x1 + best.x2) / 2 ? best.x2 + 0.12 : best.x1 - 0.12;
    s.z = (best.z1 + best.z2) / 2;
    s.rot = s.x > (best.x1 + best.x2) / 2 ? Math.PI / 2 : -Math.PI / 2;
  } else {
    s.z = s.z > (best.z1 + best.z2) / 2 ? best.z2 + 0.12 : best.z1 - 0.12;
    s.x = (best.x1 + best.x2) / 2;
    s.rot = s.z > (best.z1 + best.z2) / 2 ? 0 : Math.PI;
  }
  return s;
}
for (const s of SIGNS) if (s.snap && !s.hand) snapSign(s);
// keep the koshary board clear of its awning
for (const s of SIGNS) if (s.text === 'كشري أبو طارق') { s.y = 3.6; }

// ---- loot ------------------------------------------------------------------
const LOOT_SPOTS = [
  // street corners and alleys
  { x: 20, z: 10 }, { x: -20, z: -10 }, { x: 60, z: 12 }, { x: -60, z: -12 },
  { x: 12, z: 60 }, { x: -12, z: -60 }, { x: 12, z: -60 }, { x: -12, z: 60 },
  { x: 40, z: -20 }, { x: -40, z: 20 }, { x: 75, z: -30 }, { x: -75, z: 30 },
  { x: 30, z: 70 }, { x: -30, z: -70 }, { x: 85, z: 60 }, { x: -85, z: -60 },
  { x: 60, z: -60 }, { x: -60, z: 60 }, { x: 100, z: 20 }, { x: -100, z: -20 },
  { x: 20, z: -90 }, { x: -20, z: 90 }, { x: 90, z: -90 }, { x: -90, z: 90 },
  // inside rooms / station / shops
  { x: -36, z: -30 }, { x: -30, z: -24 }, { x: 81, z: 30 }, { x: -84, z: 80 }, { x: 30, z: 80 },
  { x: 22, z: -26 }, { x: 38, z: -34 }, { x: 30, z: -18 },
  { x: -30, z: 30 }, { x: -20, z: 36 },
];

const LOOT_KINDS = ['med', 'smg', 'rifle', 'shotgun', 'med', 'smg', 'rifle', 'med', 'shotgun', 'smg'];

// plane flight path across the map (from the north-east to the south-west)
const PLANE = { from: { x: 132, z: -118 }, to: { x: -132, z: 118 }, y: 110, speed: 26 };

function blockedAt(x, z, pad = 0) {
  for (const c of COLLIDERS) {
    if (x > c.x1 - pad && x < c.x2 + pad && z > c.z1 - pad && z < c.z2 + pad) return true;
  }
  return false;
}

// segment vs AABB (2D, used for bullets and line of sight)
function segmentBlocked(ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  for (const c of COLLIDERS) {
    // slab test
    let t0 = 0, t1 = 1;
    if (Math.abs(dx) < 1e-6) { if (ax < c.x1 || ax > c.x2) continue; }
    else {
      let ta = (c.x1 - ax) / dx, tb = (c.x2 - ax) / dx;
      if (ta > tb) { const t = ta; ta = tb; tb = t; }
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      if (t0 > t1) continue;
    }
    if (Math.abs(dz) < 1e-6) { if (az < c.z1 || az > c.z2) continue; }
    else {
      let ta = (c.z1 - az) / dz, tb = (c.z2 - az) / dz;
      if (ta > tb) { const t = ta; ta = tb; tb = t; }
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      if (t0 > t1) continue;
    }
    return true;
  }
  return false;
}

function freeSpot(minX, maxX, minZ, maxZ, pad = 1.2, avoid = []) {
  for (let i = 0; i < 200; i++) {
    const x = rr(minX, maxX), z = rr(minZ, maxZ);
    if (blockedAt(x, z, pad)) continue;
    if (avoid.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 64)) continue;
    return { x, z };
  }
  return { x: rr(minX, maxX), z: rr(minZ, maxZ) };
}

// keep loot reachable: nudge any spot that ended up inside a wall (deterministic)
for (const l of LOOT_SPOTS) {
  if (!blockedAt(l.x, l.z, 0.9)) continue;
  outer: for (let r = 1; r <= 14; r += 1) {
    for (let a = 0; a < 24; a++) {
      const ang = (a / 24) * Math.PI * 2;
      const nx = l.x + Math.cos(ang) * r, nz = l.z + Math.sin(ang) * r;
      if (Math.abs(nx) > MAP.half - 3 || Math.abs(nz) > MAP.half - 3) continue;
      if (!blockedAt(nx, nz, 0.9)) { l.x = +nx.toFixed(1); l.z = +nz.toFixed(1); break outer; }
    }
  }
}

  return {
    id: opts.id || 'district',
    seed: SEED,
    MAP, STREETS, BUILDINGS, PROPS, SIGNS, COLLIDERS, METRO, MOSQUE, KOSHARY, COFFEE, BAKERY,
    INFORMAL, PLAZA, REBAR, PLANE, LOOT_SPOTS, LOOT_KINDS,
    landmark: opts.landmark || null,
    theme: TH,
    blockedAt, segmentBlocked, freeSpot,
  };
}
