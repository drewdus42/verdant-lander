// Procedural Verdant Moon Sector Generator
// Generates a seamless 2D pixel-tile map featuring:
// 1. Terraced verdant surface cliffs, valleys, trees, and wind gusts
// 2. Moss-framed sinkhole cave mouths descending smoothly underground
// 3. Interconnected bioluminescent crystal caverns with skylight shafts, stalactites, and updraft vents
// 4. Guaranteed BFS-reachable Surface & Deep Cave Landing Pads + collectible Moon Crystals

import { TILE } from './palette.js';

export const TILE_SIZE = 8;
export const SEA_LEVEL_TILE = 50;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SURFACE_PAD_NAMES = [
  'CANOPY OUTPOST',
  'MESA RELAY',
  'SUNRIDGE CAMP',
  'FERN TERRACE',
  'MOSS OVERLOOK',
  'SKYROOT PAD'
];

const CAVE_PAD_NAMES = [
  'CRYSTAL GROTTO',
  'PRISM BASIN',
  'AZURE HOLLOW',
  'SPORE CAVERN',
  'GLIMMER DIG',
  'DEEP SANCTUM'
];

export function generateSector(sectorNum, seedInput) {
  let seed = seedInput;
  if (!seed) {
    const entropy = (Math.random() * 0xffffffff) >>> 0;
    const nowMix = (Date.now() ^ Math.imul(sectorNum, 0x9e3779b1)) >>> 0;
    seed = (entropy ^ nowMix ^ Math.imul(nowMix >>> 16, 0x85ebca6b)) >>> 0;
    if (seed === 0) seed = 0x12345678;
  }
  const rand = mulberry32(seed);
  // Warm up PRNG state so consecutive seeds never correlate on initial draws
  for (let w = 0; w < 6; w++) rand();

  // Progressive sector scaling: the island widens gently so the AVERAGE pad-to-pad hop tracks
  // 50 tiles in sector 1 and grows ~10 tiles per sector (50, 60, 70...). Map height stays fixed.
  const stage = Math.max(0, sectorNum - 1);
  const padSpanTiles = 50 + stage * 10;
  // The island only has to span the pad ring (~2.6 hops) plus both beaches, so it grows in
  // small, even steps instead of jumping 36 columns per sector.
  // Beaches eat ~70 columns per side, so the island always needs room for the pad ring on top.
  const cols = Math.round(Math.min(470, 146 + padSpanTiles * 2.6));
  const rows = 124;
  const tiles = new Uint8Array(cols * rows);

  const idx = (x, y) => y * cols + x;
  const inBounds = (x, y) => x >= 0 && x < cols && y >= 0 && y < rows;
  // Generation-time tile lookup (keeps caves & BFS strictly inside the island bounds)
  const get = (x, y) => (inBounds(x, y) ? tiles[idx(x, y)] : TILE.CAVE_ROCK);
  const set = (x, y, val) => {
    if (inBounds(x, y)) tiles[idx(x, y)] = val;
  };

  // 1. Generate terraced verdant island heightmap tapering smoothly to beaches & sea level at both ends!
  const surfaceY = new Int32Array(cols);

  const shorelineDist = 30;  // Waterline at distFromEdge === 30; shallow underwater sandbar across 0..29!
  const beachWidth = 30 + Math.floor(rand() * 10); // Guaranteed minimum 30 columns of sand
  const beachEnd = shorelineDist + beachWidth;
  const beachRise = 4 + rand() * 4;                // Sand tops out only 4..8 tiles above sea level
  const coastalBlendWidth = 28;                    // Wide grassy coastal plain before the inland profile takes over
  const coastalY = SEA_LEVEL_TILE - beachRise;

  // Per-run terrain DNA: random octaves, terrace size, broad tilt and optional mesa/canyon features,
  // so every sector silhouette is built from a different profile rather than the same fixed wave.
  const p1 = rand() * Math.PI * 2;
  const p2 = rand() * Math.PI * 2;
  const p3 = rand() * Math.PI * 2;
  const p4 = rand() * Math.PI * 2;
  const p5 = rand() * Math.PI * 2;

  const terraceSize = 2 + Math.floor(rand() * 3);
  const baseAltitude = 26 + rand() * 10;
  const swell = (rand() - 0.5) * 12;
  const mountainScale = 0.7 + rand() * 0.9;

  const f1 = 1.6 + rand() * 3.4;
  const f2 = 4.5 + rand() * 6.5;
  const f3 = 9 + rand() * 11;
  const f4 = 17 + rand() * 18;
  const a1 = (3.0 + rand() * 6.0) * mountainScale;
  const a2 = (1.5 + rand() * 2.5) * mountainScale;
  const a3 = (0.8 + rand() * 1.2) * mountainScale;
  const a4 = (0.3 + rand() * 0.9) * mountainScale;

  // Pick a silhouette archetype so runs don't share the same overall shape
  const archetype = Math.floor(rand() * 4);
  const featureCenter = 0.2 + rand() * 0.6;
  const featureWidth = 0.12 + rand() * 0.14;
  const featureHeight = 8 + rand() * 14;
  const featureCenter2 = 0.15 + rand() * 0.7;
  const featureWidth2 = 0.06 + rand() * 0.12;
  const featureHeight2 = 4 + rand() * 10;

  const smooth01 = (t) => {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
  };
  // Flat-topped landform with steep sides (1 inside, 0 outside)
  const mesaProfile = (nx, center, halfWidth, edge = 0.3) => {
    const d = Math.abs(nx - center) / halfWidth;
    if (d >= 1) return 0;
    if (d <= 1 - edge) return 1;
    return 1 - smooth01((d - (1 - edge)) / edge);
  };

  for (let x = 0; x < cols; x++) {
    const distFromEdge = Math.min(x, cols - 1 - x);
    if (distFromEdge < shorelineDist) {
      // Long, shallow underwater sandy slope tapering gently out into the Synthwave ocean
      const u = (shorelineDist - distFromEdge) / shorelineDist; // 0 at waterline, 1 at outer map edge
      const underwaterSlope = Math.round(SEA_LEVEL_TILE + u * 9);
      surfaceY[x] = underwaterSlope;
      continue;
    }

    const nx = x / cols;
    let h =
      baseAltitude +
      Math.sin(nx * Math.PI * f1 + p1) * a1 +
      Math.sin(nx * Math.PI * f2 + p2) * a2 +
      Math.cos(nx * Math.PI * f3 + p3) * a3 +
      Math.sin(nx * Math.PI * f4 + p4) * a4 +
      Math.sin(nx * Math.PI * 1.15 + p5) * swell;

    if (archetype === 0) {
      // Raised mesa country
      h += featureHeight * mesaProfile(nx, featureCenter, featureWidth, 0.28);
    } else if (archetype === 1) {
      // Twin peaks separated by a saddle
      h += featureHeight * mesaProfile(nx, featureCenter, featureWidth, 0.5);
      h += featureHeight2 * mesaProfile(nx, featureCenter2, featureWidth2, 0.55);
    } else if (archetype === 2) {
      // High shoulders with a deep gorge slicing through the island
      const shoulder = featureCenter === featureCenter2 ? featureCenter + 0.2 : featureCenter;
      h += featureHeight * 0.45 * mesaProfile(nx, shoulder, featureWidth * 1.2, 0.5);
      h -= (featureHeight + 4) * mesaProfile(nx, featureCenter2, featureWidth2, 0.35);
    } else {
      // Broad valley basin between rolling highlands
      h -= featureHeight * 0.85 * mesaProfile(nx, featureCenter, featureWidth, 0.55);
    }

    // Soft ceiling keeps peaks rounded and varied instead of clamping into flat-topped mesas
    if (h > 48) h = 48 + (h - 48) * 0.35;
    if (h < 27) h = 27 - (27 - h) * 0.35;
    h = Math.round(h / terraceSize) * terraceSize;

    if (distFromEdge < beachEnd) {
      // Gentle sandy ramp: sea level -> a low coastal shelf (5..10 tiles above water) only.
      // The beach never climbs to the inland profile height, so it can't become a steep sand cliff.
      const t = (distFromEdge - shorelineDist) / beachWidth; // 0 at waterline, 1 at inland edge
      const smooth = t * t * (3 - 2 * t);
      h = Math.round(SEA_LEVEL_TILE * (1 - smooth) + coastalY * smooth);
    } else if (distFromEdge < beachEnd + coastalBlendWidth) {
      // Wide coastal plain: ease from the low beach shelf into this run's inland silhouette
      // instead of slamming a cliff straight down behind the sand.
      const t = (distFromEdge - beachEnd) / coastalBlendWidth;
      const smooth = t * t * (3 - 2 * t);
      h = Math.round(coastalY * (1 - smooth) + h * smooth);
    }

    surfaceY[x] = Math.max(24, Math.min(SEA_LEVEL_TILE, Math.round(h)));
  }

  // Carve the flat Home Base plateau into whichever landform this run generated
  const baseX = Math.max(
    beachEnd + 30,
    Math.min(cols - beachEnd - 30, Math.floor(cols * (0.36 + rand() * 0.28)))
  );
  const baseHalf = 8 + Math.floor(rand() * 5);
  const baseY = Math.max(30, Math.min(46, surfaceY[baseX]));
  for (let x = baseX - baseHalf; x <= baseX + baseHalf; x++) {
    surfaceY[x] = baseY;
  }
  // Smooth slopes leading out from Base
  for (let d = 1; d <= 7; d++) {
    const t = d / 8;
    surfaceY[baseX - baseHalf - d] = Math.round(baseY * (1 - t) + surfaceY[baseX - baseHalf - d] * t);
    surfaceY[baseX + baseHalf + d] = Math.round(baseY * (1 - t) + surfaceY[baseX + baseHalf + d] * t);
  }

  // Pick sinkhole locations early and flatten a level horizontal lip around each cave entrance
  const inlandMin = beachEnd + 4;
  const interiorSpan = cols - inlandMin * 2; // Safe inland span between left & right beaches
  const sinkholeXs = [
    Math.floor(inlandMin + interiorSpan * (0.08 + rand() * 0.22)),
    Math.floor(inlandMin + interiorSpan * (0.70 + rand() * 0.22)),
    Math.floor(inlandMin + interiorSpan * (0.34 + rand() * 0.32))
  ].map((sx) => {
    // Never place a sinkhole mouth on top of central Home Base plateau
    if (Math.abs(sx - baseX) < 20) return sx < baseX ? baseX - 22 : baseX + 22;
    return Math.max(inlandMin + 10, Math.min(cols - 1 - inlandMin - 10, sx));
  });
  for (const sx of sinkholeXs) {
    const lipY = Math.max(26, Math.min(SEA_LEVEL_TILE - 4, surfaceY[sx]));
    for (let x = sx - 9; x <= sx + 9; x++) {
      if (x >= inlandMin && x < cols - inlandMin) surfaceY[x] = lipY;
    }
    for (let d = 1; d <= 3; d++) {
      const t = d / 4;
      const lx = sx - 9 - d;
      const rx = sx + 9 + d;
      if (lx >= inlandMin) surfaceY[lx] = Math.round(lipY * (1 - t) + surfaceY[lx] * t);
      if (rx < cols - inlandMin) surfaceY[rx] = Math.round(lipY * (1 - t) + surfaceY[rx] * t);
    }
  }

  // Fill terrain: thin sandy beach cap (1/3 depth = 2 tiles!), surface rock inland, cave rock below
  const BEACH_DEPTH = 2;
  for (let x = 0; x < cols; x++) {
    const distFromEdge = Math.min(x, cols - 1 - x);
    const isBeachCol = distFromEdge < beachEnd;
    for (let y = 0; y < rows; y++) {
      if (y < surfaceY[x]) {
        set(x, y, TILE.AIR);
      } else if (isBeachCol && y < surfaceY[x] + BEACH_DEPTH) {
        set(x, y, TILE.BEACH);
      } else if (distFromEdge < shorelineDist) {
        // Solid seabed below underwater sand
        set(x, y, TILE.CAVE_ROCK);
      } else if (y < surfaceY[x] + 15) {
        set(x, y, TILE.SURFACE_ROCK);
      } else {
        set(x, y, TILE.CAVE_ROCK);
      }
    }
  }

  // Carve helper: smooth rounded tunnel/chamber
  function carveCircle(cx, cy, rx, ry) {
    const x0 = Math.max(4, Math.floor(cx - rx - 1));
    const x1 = Math.min(cols - 5, Math.ceil(cx + rx + 1));
    const y0 = Math.max(8, Math.floor(cy - ry - 1));
    const y1 = Math.min(rows - 6, Math.ceil(cy + ry + 1));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = (x - cx) / rx;
        const dy = (y - cy) / ry;
        if (dx * dx + dy * dy <= 1.0) {
          set(x, y, TILE.AIR);
        }
      }
    }
  }

  // Cavern with a dead-flat floor: an ellipse whose bottom is sliced off, so the lander
  // always has a wide level shelf to settle on instead of a bowl of loose ledges.
  function carveFlatCavern(cx, cy, rx, ry, floorDrop = 0.5) {
    const x0 = Math.max(4, Math.floor(cx - rx - 1));
    const x1 = Math.min(cols - 5, Math.ceil(cx + rx + 1));
    const y0 = Math.max(8, Math.floor(cy - ry - 1));
    const floorY = Math.round(cy + ry * floorDrop);
    const y1 = Math.min(rows - 6, Math.max(Math.ceil(cy + ry + 1), floorY + 1));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = (x - cx) / rx;
        const dy = (y - cy) / ry;
        if (dx * dx + dy * dy > 1.0) continue;
        set(x, y, y <= floorY ? TILE.AIR : TILE.CAVE_ROCK);
      }
    }
    // Solid, level floor beneath the carved span (no thin plates hanging in the dark)
    for (let x = x0; x <= x1; x++) {
      const dx = (x - cx) / rx;
      if (Math.abs(dx) > 0.92) continue;
      const support = Math.round(cy + ry * Math.sqrt(Math.max(0, 1 - dx * dx)));
      const top = Math.min(floorY + 1, support);
      for (let y = top; y <= Math.min(rows - 3, floorY + 3); y++) {
        set(x, y, TILE.CAVE_ROCK);
      }
    }
    return floorY;
  }

  function carveTunnel(x0, y0, x1, y1, radiusX, radiusY) {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(12, Math.ceil(dist * 1.4));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const wobble = Math.sin(t * Math.PI * 3) * 1.4;
      const cx = x0 + (x1 - x0) * t + wobble;
      const cy = y0 + (y1 - y0) * t;
      carveCircle(cx, cy, radiusX, radiusY);
    }
  }

  // 2. Design Underground Crystal Cavern Network (spread horizontally & progressively deeper per sector!)
  const maxChamberY = rows - 18;
  const clampCaveY = (y) => Math.max(72, Math.min(maxChamberY, Math.round(y)));

  // Primary cave chambers keep the same vertical band in every sector; only their spacing grows.
  const chambers = [
    {
      x: sinkholeXs[0] + 2,
      y: clampCaveY(78 + rand() * 8),
      rx: 15,
      ry: 11,
      skylight: true,
      tier: 1
    },
    {
      x: Math.floor(inlandMin + interiorSpan * 0.34 + (rand() - 0.5) * 10),
      y: clampCaveY(88 + rand() * 10),
      rx: 17,
      ry: 12,
      skylight: true,
      tier: 1
    },
    {
      x: Math.floor(inlandMin + interiorSpan * 0.58 + (rand() - 0.5) * 10),
      y: clampCaveY(96 + rand() * 10),
      rx: 18,
      ry: 12,
      skylight: false,
      tier: 2
    },
    {
      x: sinkholeXs[1] - 2,
      y: clampCaveY(78 + rand() * 10),
      rx: 16,
      ry: 11,
      skylight: true,
      tier: 1
    },
    {
      x: Math.floor(inlandMin + interiorSpan * 0.88 + (rand() - 0.5) * 8),
      y: clampCaveY(94 + rand() * 10),
      rx: 15,
      ry: 10,
      skylight: false,
      tier: 2
    }
  ];

  // In Sector 2+, add two extra side caverns at the SAME depth band (no deeper caves, just more of them).
  if (stage >= 1) {
    chambers.push(
      {
        x: Math.floor(inlandMin + interiorSpan * 0.22 + (rand() - 0.5) * 10),
        y: clampCaveY(90 + (rand() - 0.5) * 10),
        rx: 17,
        ry: 11,
        skylight: false,
        tier: 3
      },
      {
        x: Math.floor(inlandMin + interiorSpan * 0.76 + (rand() - 0.5) * 10),
        y: clampCaveY(96 + (rand() - 0.5) * 10),
        rx: 17,
        ry: 11,
        skylight: false,
        tier: 3
      }
    );
  }

  // Clamp chamber X safely inboard from ocean beaches
  for (const ch of chambers) {
    ch.x = Math.max(inlandMin, Math.min(cols - 1 - inlandMin, Math.round(ch.x)));
  }

  // Randomize cavern proportions run-to-run so cave layouts feel different too
  for (const ch of chambers) {
    ch.rx = Math.max(11, Math.round(ch.rx * (0.8 + rand() * 0.48)));
    ch.ry = Math.max(8, Math.round(ch.ry * (0.82 + rand() * 0.42)));
  }

  // Carve sinkhole shafts: drop VERTICALLY straight down 16 tiles through the flattened lip (zero mouth overhangs!),
  // then angle smoothly into the upper cavern chamber.
  const shafts = [];
  for (let i = 0; i < sinkholeXs.length; i++) {
    const sx = sinkholeXs[i];
    const sy = surfaceY[sx];
    const targetChamber = i === 0 ? chambers[0] : i === 1 ? chambers[3] : chambers[1];
    const neckY = Math.min(targetChamber.y - 4, sy + 16);
    carveTunnel(sx, sy - 6, sx, neckY, 5.4, 5.2);
    carveTunnel(sx, neckY, targetChamber.x, targetChamber.y, 5.6, 5.2);
    shafts.push({ x: sx, topY: sy, bottomX: targetChamber.x, bottomY: targetChamber.y });
  }

  // Carve main crystal chambers as wide, flat-floored caverns
  for (const ch of chambers) {
    ch.floorY = carveFlatCavern(ch.x, ch.y, ch.rx, ch.ry, 0.55);
    carveFlatCavern(ch.x - ch.rx * 0.45, ch.y + 1, ch.rx * 0.55, ch.ry * 0.72, 0.55);
    carveFlatCavern(ch.x + ch.rx * 0.45, ch.y - 1, ch.rx * 0.55, ch.ry * 0.72, 0.55);
  }

  // Connect adjacent primary chambers with spacious tunnels
  const primaryCount = 5;
  for (let i = 0; i < primaryCount - 1; i++) {
    const a = chambers[i];
    const b = chambers[i + 1];
    carveTunnel(a.x, a.y + 1, b.x, b.y + 1, 5.4, 4.8);
  }
  // Connect the extra side chambers in Sector 2+ through winding cross-passages.
  if (stage >= 1) {
    const deepLeft = chambers[5];
    const deepRight = chambers[6];
    carveTunnel(chambers[0].x, chambers[0].y + 2, deepLeft.x, deepLeft.y, 5.4, 4.8);
    carveTunnel(chambers[1].x, chambers[1].y + 2, deepLeft.x, deepLeft.y, 5.0, 4.5);
    carveTunnel(chambers[3].x, chambers[3].y + 2, deepRight.x, deepRight.y, 5.4, 4.8);
    carveTunnel(chambers[2].x, chambers[2].y + 2, deepRight.x, deepRight.y, 5.0, 4.5);
    carveTunnel(deepLeft.x, deepLeft.y, deepRight.x, deepRight.y, 5.2, 4.6);
  }

  // Flat-floored caverns between the chambers: wide shelves the lander can actually settle on.
  const flatHallCount = 1 + (stage >= 2 ? 1 : 0);
  for (let i = 0; i < flatHallCount; i++) {
    const hx = Math.round(inlandMin + 16 + rand() * Math.max(1, interiorSpan - 32));
    if (Math.abs(hx - baseX) < 14) continue;
    const fy = Math.min(rows - 12, Math.round(92 + rand() * 8));
    carveFlatCavern(hx, fy - 8, 12 + rand() * 5, 9 + rand() * 2, 0.9);
  }

  // Smaller side-passage alcoves branching diagonally off the main vertical sinkhole shafts
  for (const sh of shafts) {
    const dirs = rand() < 0.5 ? [-1, 1] : [1, -1];
    const branchCount = rand() < 0.7 ? 2 : 1;
    for (let b = 0; b < branchCount; b++) {
      const dir = dirs[b];
      const t = 0.38 + b * 0.2 + rand() * 0.14;
      const startX = Math.round(sh.x + (sh.bottomX - sh.x) * t);
      const startY = Math.round(sh.topY + (sh.bottomY - sh.topY) * t);
      const reach = 15 + rand() * 9;
      const endX = Math.max(inlandMin + 12, Math.min(cols - 1 - inlandMin - 12, Math.round(startX + dir * reach)));
      if (Math.abs(endX - startX) < 11) continue;
      const surfAtEnd = surfaceY[endX] || 44;
      const endY = Math.max(surfAtEnd + 14, Math.min(rows - 14, Math.round(startY + 4 + rand() * 7)));
      carveTunnel(startX, startY, endX, endY, 3.4, 3.2);
      carveFlatCavern(endX, endY, 6.2 + rand() * 2.2, 5.2 + rand() * 1.4, 0.5);
    }
  }

  // Stylize Cave Floors cleanly (no blocky crystal squares on cave walls!)
  for (let x = 24; x < cols - 24; x++) {
    for (let y = 55; y < rows - 2; y++) {
      if (get(x, y) === TILE.CAVE_ROCK) {
        if (get(x, y - 1) === TILE.AIR || get(x, y - 2) === TILE.AIR) {
          set(x, y, TILE.CAVE_FLOOR);
        }
      }
    }
  }

  // 4. Place Landing Pads (1 Home Base + 3 Surface Outposts + 3 Deep Cave Pads)
  const pads = [];

  function flattenAndPlacePad(centerX, targetY, widthTiles, isCave, isBase, name) {
    const half = Math.floor(widthTiles / 2);
    const leftX = Math.max(8, Math.min(cols - 10 - widthTiles, centerX - half));
    const rightX = leftX + widthTiles - 1;

    // Pick which side has better natural ground support for the outpost dome (-1 = left, 1 = right)
    let domeSide = isBase ? -1 : 1;
    if (!isBase) {
      let leftSupport = 0;
      let rightSupport = 0;
      for (let d = 1; d <= 3; d++) {
        for (let dy = 0; dy <= 3; dy++) {
          if (get(leftX - d, targetY + dy) !== TILE.AIR) leftSupport++;
          if (get(rightX + d, targetY + dy) !== TILE.AIR) rightSupport++;
        }
      }
      domeSide = leftSupport >= rightSupport ? -1 : 1;
    }

    const shelfLeft = isBase ? leftX - 6 : (domeSide === -1 ? leftX - 5 : leftX - 1);
    const shelfRight = isBase ? rightX + 4 : (domeSide === 1 ? rightX + 5 : rightX + 1);

    // Clear generous landing space above pad & 1.5x dome shelf
    for (let x = shelfLeft; x <= shelfRight; x++) {
      const clearH = x >= leftX - 1 && x <= rightX + 1 ? 11 : 8;
      for (let y = targetY - clearH; y < targetY; y++) {
        if (y >= 4) set(x, y, TILE.AIR);
      }
    }

    // Build clean, sturdy pedestal foundation beneath both pad & dome (capped at 5 rows deep so it NEVER creates thin pillars through caves below!)
    const rockType = isCave ? TILE.CAVE_FLOOR : TILE.SURFACE_ROCK;
    const maxPedestal = 5;
    for (let x = shelfLeft; x <= shelfRight; x++) {
      // Taper outer corners gently by 1-2 rows if hanging over open cave air
      const isOuter = x === shelfLeft || x === shelfRight;
      const depthLim = isOuter ? 3 : maxPedestal;
      for (let dy = 0; dy < depthLim; dy++) {
        const y = targetY + dy;
        if (y >= rows - 2) break;
        if (x >= leftX && x <= rightX && dy === 0) {
          set(x, y, TILE.PAD);
        } else if (get(x, y) === TILE.AIR) {
          set(x, y, dy === 0 ? rockType : (isCave ? TILE.CAVE_ROCK : TILE.SURFACE_ROCK));
        }
      }
      if (!isCave && x >= 0 && x < cols) {
        surfaceY[x] = Math.min(surfaceY[x], targetY);
      }
    }

    const pad = {
      id: `pad_${pads.length}`,
      name,
      isBase,
      isCave,
      domeSide,
      tileX: leftX,
      tileY: targetY,
      tileW: widthTiles,
      shelfLeft,
      shelfRight,
      x: (leftX + widthTiles / 2) * TILE_SIZE,
      y: targetY * TILE_SIZE,
      leftPx: leftX * TILE_SIZE,
      rightPx: (rightX + 1) * TILE_SIZE,
      widthPx: widthTiles * TILE_SIZE
    };
    pads.push(pad);
    return pad;
  }

  // Pad 0: Home Base Pad
  flattenAndPlacePad(baseX, baseY, 9, false, true, 'BASE');

  // Surface Outpost Pads — always 2 surface outposts + BASE (3 surface total) + 3 cave pads = 6 pads evenly distributed!
  const inlandLo = inlandMin;
  const inlandHi = cols - 1 - inlandMin;
  const usableSpan = Math.max(40, inlandHi - inlandLo);
  const clampPadX = (x) => Math.max(inlandLo, Math.min(inlandHi, Math.round(x)));
  // Scale pad-to-pad spacing to the actual map width (never uncapped padSpanTiles) so all 6 pads always fit
  const minPadGap = Math.min(58, Math.max(20, Math.floor(usableSpan / 5)));
  const minPadGapRelaxed = Math.max(14, Math.floor(minPadGap * 0.65));
  const padGapOkAt = (cx, cy, gap) =>
    pads.every((p) => Math.hypot(cx - p.x / TILE_SIZE, cy - p.tileY) >= gap);
  const surfaceGapOkAt = (cx, cy, gap) =>
    padGapOkAt(cx, cy, gap) &&
    pads.filter((p) => !p.isCave).every((p) => Math.abs(cx - p.x / TILE_SIZE) >= gap);
  const nearSinkhole = (candX) => sinkholeXs.some((sx) => Math.abs(candX - sx) < 8);
  const surfaceYFor = (px) => {
    let py = 12;
    while (py < SEA_LEVEL_TILE - 2 && get(px, py) === TILE.AIR) py++;
    return py >= SEA_LEVEL_TILE - 2 ? 42 : py;
  };

  // Evenly distribute 2 surface outposts on the left & right flanks of the island
  const surfaceTargets = [
    inlandLo + usableSpan * (0.14 + (rand() - 0.5) * 0.08),
    inlandLo + usableSpan * (0.86 + (rand() - 0.5) * 0.08),
    inlandLo + usableSpan * 0.30,
    inlandLo + usableSpan * 0.70
  ];
  const shuffledSurfaceNames = [...SURFACE_PAD_NAMES].sort(() => rand() - 0.5);
  let surfCount = 0;

  for (const gap of [minPadGap, minPadGapRelaxed, 12]) {
    if (surfCount >= 2) break;
    for (const rawTarget of surfaceTargets) {
      if (surfCount >= 2) break;
      const target = clampPadX(rawTarget);
      for (let step = 0; step <= 24; step++) {
        const dirs = step === 0 ? [0] : [-1, 1];
        let placed = false;
        for (const dir of dirs) {
          const cand = clampPadX(target + dir * step * 4);
          if (gap > 12 && nearSinkhole(cand)) continue;
          const candY = surfaceYFor(cand);
          if (!surfaceGapOkAt(cand, candY, gap)) continue;
          flattenAndPlacePad(cand, candY, 7, false, false, shuffledSurfaceNames[surfCount]);
          surfCount++;
          placed = true;
          break;
        }
        if (placed) break;
      }
    }
  }

  // Deep Cave Pads — always 3 cave pads evenly distributed across left, center, and right thirds of the map!
  const shuffledCaveNames = [...CAVE_PAD_NAMES].sort(() => rand() - 0.5);
  const caveYFor = (ch) => {
    const px = Math.round(ch.x);
    let py = Math.round(ch.y);
    while (py < rows - 5 && get(px, py) === TILE.AIR) py++;
    if (py >= rows - 5) py = Math.min(rows - 6, Math.round(ch.y + ch.ry - 1));
    return { px, py };
  };

  const chosenChambers = [];
  const caveTargets = [
    inlandLo + usableSpan * (0.17 + (rand() - 0.5) * 0.08),
    inlandLo + usableSpan * (0.50 + (rand() - 0.5) * 0.08),
    inlandLo + usableSpan * (0.83 + (rand() - 0.5) * 0.08)
  ];
  for (const gap of [minPadGap, minPadGapRelaxed]) {
    if (chosenChambers.length >= 3) break;
    for (const targetX of caveTargets) {
      if (chosenChambers.length >= 3) break;
      const ranked = [...chambers]
        .filter((c) => !chosenChambers.includes(c))
        .sort((a, b) => Math.abs(a.x - targetX) - Math.abs(b.x - targetX));
      const cand = ranked.find((c) => {
        const { px, py } = caveYFor(c);
        return (
          padGapOkAt(px, py, gap) &&
          chosenChambers.every((k) => Math.hypot(c.x - k.x, c.y - k.y) >= gap)
        );
      });
      if (cand) chosenChambers.push(cand);
    }
  }

  // Guaranteed fallback: take whichever remaining chamber sits farthest from already-chosen pads so we always hit 6 total pads
  while (chosenChambers.length < 3) {
    let best = null;
    let bestScore = -1;
    for (const ch of chambers) {
      if (chosenChambers.includes(ch)) continue;
      const { px, py } = caveYFor(ch);
      const minDistToExisting = Math.min(
        ...pads.map((p) => Math.hypot(px - p.x / TILE_SIZE, py - p.tileY)),
        ...(chosenChambers.length ? chosenChambers.map((c) => Math.hypot(c.x - ch.x, c.y - ch.y)) : [1e6])
      );
      if (minDistToExisting > bestScore) {
        bestScore = minDistToExisting;
        best = ch;
      }
    }
    if (!best) break;
    chosenChambers.push(best);
  }

  chosenChambers.forEach((ch, idxCh) => {
    const { px, py } = caveYFor(ch);
    flattenAndPlacePad(px, py, 7, true, false, shuffledCaveNames[idxCh % shuffledCaveNames.length]);
  });

  // Repair pad decks: a deeper pad's headroom carve can graze an earlier deck's tiles
  for (const pad of pads) {
    for (let tx = pad.tileX; tx < pad.tileX + pad.tileW; tx++) {
      if (tx < 0 || tx >= cols) continue;
      if (get(tx, pad.tileY) !== TILE.PAD) set(tx, pad.tileY, TILE.PAD);
    }
  }

  // Cleanup pass: eliminate any accidental thin 1-tile-wide dangling vertical spikes/slivers!
  for (let pass = 0; pass < 2; pass++) {
    for (let x = 2; x < cols - 2; x++) {
      for (let y = 12; y < rows - 4; y++) {
        const t = get(x, y);
        if (t === TILE.AIR || t === TILE.PAD || t === TILE.BEACH) continue;
        if (get(x - 1, y) === TILE.AIR && get(x + 1, y) === TILE.AIR) {
          set(x, y, TILE.AIR);
        }
      }
    }
  }

  // 5. BFS Reachability Verification from Home Base to every Pad (guaranteed navigable!)
  const startTx = Math.floor(pads[0].x / TILE_SIZE);
  const startTy = pads[0].tileY - 3;
  const visited = new Uint8Array(cols * rows);
  const queue = [startTx, startTy];
  visited[idx(startTx, startTy)] = 1;

  // Check if a 3x3 clearance box around (x,y) is open air
  const isNavigable = (tx, ty) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (get(tx + dx, ty + dy) !== TILE.AIR) return false;
      }
    }
    return true;
  };

  let head = 0;
  while (head < queue.length) {
    const cx = queue[head++];
    const cy = queue[head++];
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx > 2 && nx < cols - 3 && ny > 2 && ny < rows - 3) {
        const k = idx(nx, ny);
        if (!visited[k] && isNavigable(nx, ny)) {
          visited[k] = 1;
          queue.push(nx, ny);
        }
      }
    }
  }

  // If any cave pad failed BFS, carve an extra direct wide tunnel to nearest sinkhole!
  for (const pad of pads) {
    const ptx = Math.floor(pad.x / TILE_SIZE);
    const pty = pad.tileY - 3;
    if (!visited[idx(ptx, pty)]) {
      carveTunnel(ptx, pty, baseX, baseY - 6, 5.5, 5.0);
    }
  }

  // Dissolve tiny disconnected terrain chunks (floating slivers left by cave/sinkhole carving).
  // The island itself is one huge connected body, so a small detached component can only be an
  // accidental floating block. Never touches components that carry a landing pad.
  const dissolveTinyChunks = () => {
    const MIN_CHUNK_TILES = 50;
    const MAX_SLIVER_TILES = 200;
    const chunkSeen = new Uint8Array(cols * rows);
    const stack = [];
    const chunk = [];

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const start = idx(x, y);
        if (chunkSeen[start] || tiles[start] === TILE.AIR) continue;

        chunk.length = 0;
        stack.length = 0;
        stack.push(start);
        chunkSeen[start] = 1;
        let hasPad = false;
        let minX = x;
        let maxX = x;
        let minY = y;
        let maxY = y;

        while (stack.length > 0) {
          const c = stack.pop();
          chunk.push(c);
          if (tiles[c] === TILE.PAD) hasPad = true;
          const cx = c % cols;
          const cy = (c - cx) / cols;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;

          if (cx > 0 && tiles[c - 1] !== TILE.AIR && !chunkSeen[c - 1]) {
            chunkSeen[c - 1] = 1;
            stack.push(c - 1);
          }
          if (cx < cols - 1 && tiles[c + 1] !== TILE.AIR && !chunkSeen[c + 1]) {
            chunkSeen[c + 1] = 1;
            stack.push(c + 1);
          }
          if (cy > 0 && tiles[c - cols] !== TILE.AIR && !chunkSeen[c - cols]) {
            chunkSeen[c - cols] = 1;
            stack.push(c - cols);
          }
          if (cy < rows - 1 && tiles[c + cols] !== TILE.AIR && !chunkSeen[c + cols]) {
            chunkSeen[c + cols] = 1;
            stack.push(c + cols);
          }
        }

        const bboxW = maxX - minX + 1;
        const bboxH = maxY - minY + 1;
        const tooSmall = chunk.length < MIN_CHUNK_TILES;
        const thinSliver = chunk.length < MAX_SLIVER_TILES && (bboxW <= 2 || bboxH <= 2);
        if (!hasPad && (tooSmall || thinSliver)) {
          for (const c of chunk) tiles[c] = TILE.AIR;
        }
      }
    }
  };

  dissolveTinyChunks();

  // Eliminate tight vertical air slits (<= 4 tiles) and thin floating rock overhangs (<= 3 tiles)
  const inPadProtectedZone = (tx, ty) =>
    pads.some(
      (p) =>
        tx >= (p.shelfLeft ?? p.tileX - 3) - 2 &&
        tx <= (p.shelfRight ?? p.tileX + p.tileW + 2) + 2 &&
        ty >= p.tileY - 8 &&
        ty <= p.tileY + 2
    );

  for (let x = 12; x < cols - 12; x++) {
    // 1. Remove thin rock shelves (1-3 tiles thick) with open air both above and below
    let y = 26;
    while (y < rows - 2) {
      if (get(x, y) !== TILE.AIR) {
        const sTop = y;
        while (y < rows - 2 && get(x, y) !== TILE.AIR) y++;
        const sBot = y; // exclusive
        const aboveAir = get(x, sTop - 1) === TILE.AIR;
        const belowAir = get(x, sBot) === TILE.AIR;
        if (aboveAir && belowAir && sBot - sTop <= 3) {
          let touchesPad = false;
          for (let sy = sTop; sy < sBot; sy++) {
            if (get(x, sy) === TILE.PAD || inPadProtectedZone(x, sy)) {
              touchesPad = true;
              break;
            }
          }
          if (!touchesPad) {
            for (let sy = sTop; sy < sBot; sy++) set(x, sy, TILE.AIR);
          }
        }
      } else {
        y++;
      }
    }

    // 2. Fill narrow vertical air slits (1-4 tiles tall) trapped between solid rock above and below
    y = 26;
    while (y < rows - 2) {
      if (get(x, y) === TILE.AIR) {
        const aTop = y;
        while (y < rows - 2 && get(x, y) === TILE.AIR) y++;
        const aBot = y; // exclusive
        const aboveSolid = get(x, aTop - 1) !== TILE.AIR;
        const belowSolid = get(x, aBot) !== TILE.AIR;
        if (aboveSolid && belowSolid && aBot - aTop <= 4) {
          let touchesPad = false;
          for (let ay = aTop; ay < aBot; ay++) {
            if (inPadProtectedZone(x, ay)) {
              touchesPad = true;
              break;
            }
          }
          if (!touchesPad) {
            for (let ay = aTop; ay < aBot; ay++) set(x, ay, TILE.CAVE_ROCK);
          }
        }
      } else {
        y++;
      }
    }

    // Refresh cave floor caps after cleanup
    for (let cy = 55; cy < rows - 2; cy++) {
      if (get(x, cy) === TILE.CAVE_ROCK && (get(x, cy - 1) === TILE.AIR || get(x, cy - 2) === TILE.AIR)) {
        set(x, cy, TILE.CAVE_FLOOR);
      } else if (get(x, cy) === TILE.CAVE_FLOOR && get(x, cy - 1) !== TILE.AIR && get(x, cy - 2) !== TILE.AIR) {
        set(x, cy, TILE.CAVE_ROCK);
      }
    }
  }

  // 5.5. Algorithmic Water: contained ponds are built first, then waterfalls are derived from
  //      real terrain above them (cave ceilings / cliff lips). No free-floating springs or flood sheets.
  // waterGrid codes:
  //   0     = dry air
  //   1..7  = horizontal flowing water (Minecraft tapered depth 7 down to 1!)
  //   8     = vertical falling waterfall column
  //   9     = contained still pond water (same Synthwave water as the ocean!)
  const waterGrid = new Uint8Array(cols * rows);
  const waterDir = new Int8Array(cols * rows); // -1 flowing left, +1 flowing right, 0 vertical/still

  const getWater = (x, y) => (inBounds(x, y) ? waterGrid[idx(x, y)] : 0);
  const setWater = (x, y, val, dir = 0) => {
    if (!inBounds(x, y)) return;
    const k = idx(x, y);
    waterGrid[k] = val;
    if (dir !== 0 || val >= 8) waterDir[k] = dir;
  };

  const isRockSolid = (tx, ty) => {
    if (!inBounds(tx, ty)) return true;
    return get(tx, ty) !== TILE.AIR;
  };

  // Never let water flow directly onto landing pads or domes — and never treat pad airspace as solid floor!
  const isPadDryZone = (tx, ty) =>
    pads.some(
      (p) =>
        tx >= (p.shelfLeft ?? p.tileX - 3) - 1 &&
        tx <= (p.shelfRight ?? p.tileX + p.tileW + 2) + 1 &&
        ty >= p.tileY - 5 &&
        ty <= p.tileY + 1
    );

  const isPadColumn = (tx, ty) =>
    pads.some(
      (p) =>
        tx >= (p.shelfLeft ?? p.tileX - 3) - 1 &&
        tx <= (p.shelfRight ?? p.tileX + p.tileW + 2) + 1 &&
        ty <= p.tileY + 1 &&
        ty >= p.tileY - 12
    );

  const isOceanCell = (tx, ty) =>
    ty >= SEA_LEVEL_TILE && (tx < shorelineDist || tx >= cols - shorelineDist);

  // Ponds are the primary water feature: find natural contained basins and fill them first.
  // Waterfalls are then derived FROM the terrain around/above each pond (a cliff lip or a rock
  // ceiling) so a fall never hangs in open sky or turns into a wide flood sheet.
  const POND_MAX_WIDTH = 24;
  const POND_MAX_DEPTH = 4;
  const ponds = [];

  const isDryCell = (tx, ty) => isPadColumn(tx, ty) || isPadDryZone(tx, ty);

  const fillStillWater = (tx, ty) => {
    if (!inBounds(tx, ty)) return false;
    if (get(tx, ty) !== TILE.AIR || isDryCell(tx, ty) || getWater(tx, ty) !== 0) return false;
    setWater(tx, ty, 9, 0);
    return true;
  };

  // Flood a walled basin from its water level down through the connected air pocket. The
  // level row must be a single contained span, and the whole pocket is mapped before any
  // water is placed so an oversized/deeply-draining pocket is simply left dry.
  const fillPondBasin = (level, lx, rx) => {
    if (lx <= 2 || rx >= cols - 3 || rx - lx + 1 > POND_MAX_WIDTH) return false;
    if (!isRockSolid(lx - 1, level) || !isRockSolid(rx + 1, level)) return false;

    const maxCells = 80;
    const maxDrop = POND_MAX_DEPTH + 1;
    const cells = [];
    const seen = new Set();
    const stack = [];
    for (let px = lx; px <= rx; px++) stack.push([px, level]);

    while (stack.length > 0) {
      const [px, row] = stack.pop();
      if (px < lx || px > rx || row < level || row >= rows - 5) continue;
      const k = row * cols + px;
      if (seen.has(k)) continue;
      seen.add(k);
      if (get(px, row) !== TILE.AIR || isDryCell(px, row)) continue;
      // A pocket that keeps draining deeper is a shaft, not a pond - leave it dry.
      if (row > level + maxDrop) return false;

      cells.push([px, row]);
      if (cells.length > maxCells) return false;
      stack.push([px - 1, row], [px + 1, row], [px, row - 1], [px, row + 1]);
    }
    if (cells.length === 0) return false;

    for (const [px, row] of cells) setWater(px, row, 9, 0);
    return true;
  };

  // Keep the airspace directly over a pond free of rock: cave ledges, arches and floor shelves
  // must never overhang the water. Only rows ABOVE the water surface are touched, so the rim
  // at the water line still contains the pond.
  const clearPondOverhang = (topTy, lx, rx, height) => {
    const clearL = Math.max(3, lx - 1);
    const clearR = Math.min(cols - 4, rx + 1);
    for (let ty = topTy - 1; ty >= Math.max(5, topTy - height); ty--) {
      for (let tx = clearL; tx <= clearR; tx++) {
        if (get(tx, ty) === TILE.AIR) continue;
        if (get(tx, ty) === TILE.PAD || isDryCell(tx, ty)) continue;
        set(tx, ty, TILE.AIR);
      }
    }
  };

  // --- A. Surface ponds: fill shallow natural valleys up to a contained water level ---
  const surfaceBasins = [];
  const seenSurfaceBasins = new Set();
  const surfaceInnerL = inlandMin + 3;
  const surfaceInnerR = cols - inlandMin - 4;

  for (let x0 = surfaceInnerL; x0 <= surfaceInnerR; x0++) {
    const floorY = surfaceY[x0];
    if (floorY <= 24 || floorY >= SEA_LEVEL_TILE - 2) continue;

    for (let depth = POND_MAX_DEPTH; depth >= 2; depth--) {
      const level = floorY - depth;
      if (level < 20) continue;

      let lx = x0;
      let rx = x0;
      while (lx > surfaceInnerL && surfaceY[lx - 1] > level) lx--;
      while (rx < surfaceInnerR && surfaceY[rx + 1] > level) rx++;
      if (lx === surfaceInnerL || rx === surfaceInnerR) continue;

      const width = rx - lx + 1;
      if (width < 3 || width > POND_MAX_WIDTH) continue;
      if (sinkholeXs.some((sx) => rx >= sx - 5 && lx <= sx + 5)) continue;
      if (pads.some((p) => !p.isCave && rx >= p.shelfLeft - 1 && lx <= p.shelfRight + 1)) continue;

      let sealedTop = true;
      for (let px = lx; px <= rx; px++) {
        if (surfaceY[px] <= level || get(px, level) !== TILE.AIR || isDryCell(px, level)) {
          sealedTop = false;
          break;
        }
      }
      // Carved sinkholes or overhangs can open the basin sideways - reject any leaky rim
      if (sealedTop) {
        let airL = x0;
        let airR = x0;
        while (airL > surfaceInnerL && get(airL - 1, level) === TILE.AIR && !isDryCell(airL - 1, level)) airL--;
        while (airR < surfaceInnerR && get(airR + 1, level) === TILE.AIR && !isDryCell(airR + 1, level)) airR++;
        if (airL !== lx || airR !== rx) sealedTop = false;
      }
      if (!sealedTop) continue;

      const key = `${level}:${lx}:${rx}`;
      if (seenSurfaceBasins.has(key)) continue;
      seenSurfaceBasins.add(key);
      surfaceBasins.push({
        x0,
        lx,
        rx,
        level,
        floorY,
        center: Math.round((lx + rx) / 2),
        score: depth * width + rand() * 3
      });
      break;
    }
  }

  surfaceBasins.sort((a, b) => b.score - a.score);
  const chosenSurfaceBasins = [];
  for (const basin of surfaceBasins) {
    if (chosenSurfaceBasins.length >= 2) break;
    if (chosenSurfaceBasins.some((b) => Math.abs(b.center - basin.center) < 26)) continue;
    chosenSurfaceBasins.push(basin);
  }

  for (const basin of chosenSurfaceBasins) {
    clearPondOverhang(basin.level, basin.lx, basin.rx, 5);
    if (fillPondBasin(basin.level, basin.lx, basin.rx)) {
      ponds.push({ isCave: false, topTy: basin.level, lx: basin.lx, rx: basin.rx });
    }
  }

  // --- B. Cave ponds: sink a shallow pool into a flat cave floor, then fill it ---
  const cavePondSites = [];
  for (const ch of [...chambers].sort(() => rand() - 0.5)) {
    if (cavePondSites.length >= 2) break;
    for (let tries = 0; tries < 20; tries++) {
      const halfW = 3 + Math.floor(rand() * 3);
      const cx = Math.round(ch.x + (rand() - 0.5) * ch.rx * 1.1);
      if (cx - halfW - 2 < inlandMin + 4 || cx + halfW + 2 > cols - inlandMin - 5) continue;
      if (cavePondSites.some((site) => Math.abs(site.cx - cx) < 18)) continue;

      let fy = Math.round(ch.y + ch.ry * 0.6);
      while (fy < rows - 10 && get(cx, fy) === TILE.AIR) fy++;
      if (fy >= rows - 10) continue;

      // Pool cavity: 3 rows deep; the top row stays dry so the water sits below the rim
      if (get(cx, fy - 1) !== TILE.AIR) continue;
      let solidCavity = true;
      for (let px = cx - halfW; px <= cx + halfW && solidCavity; px++) {
        for (let d = 0; d <= 4; d++) {
          const t = get(px, fy + d);
          if (t === TILE.AIR || t === TILE.PAD) solidCavity = false;
        }
      }
      if (!solidCavity) continue;

      // Rock rims on both sides keep the pool contained AND keep the floor slab below
      // the carved basin attached to the surrounding cave rock (no floating slivers).
      for (let d = 0; d <= 3 && solidCavity; d++) {
        if (get(cx - halfW - 1, fy + d) === TILE.AIR || get(cx + halfW + 1, fy + d) === TILE.AIR) {
          solidCavity = false;
        }
      }
      if (!solidCavity) continue;

      if (
        pads.some(
          (p) =>
            Math.abs(p.tileY - fy) < 12 &&
            cx + halfW + 2 >= (p.shelfLeft ?? p.tileX - 3) &&
            cx - halfW - 2 <= (p.shelfRight ?? p.tileX + p.tileW + 2)
        )
      ) {
        continue;
      }

      cavePondSites.push({ cx, fy, halfW });
      break;
    }
  }

  for (const site of cavePondSites) {
    const { cx, fy, halfW } = site;
    for (let px = cx - halfW; px <= cx + halfW; px++) {
      for (let d = 0; d <= 2; d++) set(px, fy + d, TILE.AIR);
    }
    clearPondOverhang(fy + 1, cx - halfW, cx + halfW, 7);
  }
  // Carving can leave a one-row sliver hanging above the new pool; clean those up before filling
  dissolveTinyChunks();

  for (const site of cavePondSites) {
    const { cx, fy, halfW } = site;
    let intact = isRockSolid(cx - halfW - 1, fy + 1) && isRockSolid(cx + halfW + 1, fy + 1);
    for (let px = cx - halfW; px <= cx + halfW && intact; px++) {
      if (get(px, fy + 1) !== TILE.AIR || get(px, fy + 2) !== TILE.AIR) intact = false;
    }
    if (!intact) continue;
    for (let px = cx - halfW; px <= cx + halfW; px++) {
      fillStillWater(px, fy + 1);
      fillStillWater(px, fy + 2);
    }
    ponds.push({ isCave: true, topTy: fy + 1, lx: cx - halfW, rx: cx + halfW });
  }

  // --- C. Waterfalls: poured from the cliff lip or rock ceiling that actually sits above the pond ---
  const canCarveFall = (tx, fromTy, toTy) => {
    if (toTy - fromTy < 3) return false;
    for (let ty = fromTy; ty < toTy; ty++) {
      if (!inBounds(tx, ty) || get(tx, ty) !== TILE.AIR || isDryCell(tx, ty)) return false;
      if (getWater(tx, ty) !== 0) return false;
    }
    return true;
  };

  const carveFall = (tx, fromTy, toTy) => {
    for (let ty = fromTy; ty < toTy; ty++) setWater(tx, ty, 8, 0);
  };

  const addCliffFall = (pond) => {
    const sides = [
      { fallX: pond.lx, wallX: pond.lx - 1 },
      { fallX: pond.rx, wallX: pond.rx + 1 }
    ];
    let best = null;
    for (const side of sides) {
      if (side.wallX < 3 || side.wallX >= cols - 3) continue;
      if (get(side.wallX, pond.topTy) === TILE.AIR) continue;
      let lipTy = pond.topTy - 1;
      while (lipTy > 12 && isRockSolid(side.wallX, lipTy)) lipTy--;
      const drop = pond.topTy - lipTy - 1;
      if (drop < 3) continue;
      if (!best || drop > best.drop) best = { fallX: side.fallX, fromTy: lipTy + 1, drop };
    }
    if (!best || !canCarveFall(best.fallX, best.fromTy, pond.topTy)) return false;
    carveFall(best.fallX, best.fromTy, pond.topTy);
    return true;
  };

  const addCeilingFall = (pond) => {
    const order = [];
    for (let x = pond.lx; x <= pond.rx; x++) order.push(x);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const swap = order[i];
      order[i] = order[j];
      order[j] = swap;
    }

    const maxRise = pond.isCave ? 48 : 18;
    for (const x of order) {
      const floorLimit = Math.max(8, pond.topTy - maxRise);
      let ceilTy = pond.topTy - 1;
      while (ceilTy > floorLimit && get(x, ceilTy) === TILE.AIR) ceilTy--;
      if (ceilTy <= floorLimit || get(x, ceilTy) === TILE.AIR) continue;
      if (!canCarveFall(x, ceilTy + 1, pond.topTy)) continue;
      carveFall(x, ceilTy + 1, pond.topTy);
      return true;
    }
    return false;
  };

  for (const pond of ponds) {
    // Surface falls read best when they pour off a cliff lip; cave falls read best from the ceiling.
    if (pond.isCave) {
      if (!addCeilingFall(pond)) addCliffFall(pond);
    } else if (!addCliffFall(pond)) {
      addCeilingFall(pond);
    } else if (rand() < 0.45) {
      addCeilingFall(pond);
    }
  }

  // Extract Fast Renderable Water Primitives from `waterGrid` ONCE per sector!
  const pondRuns = [];      // Contiguous horizontal still-pond runs (water === 9)
  const flowCells = [];     // Minecraft-style tapered horizontal flow cells (water 1..7)
  const waterfalls = [];    // Merged vertical waterfall columns (water === 8)
  const caveWaterGlows = [];

  // 1) Still Pond horizontal runs (rendered with the exact same Synthwave ocean water look!)
  for (let ty = 0; ty < rows; ty++) {
    let runStart = -1;
    let runIsTop = false;
    const flushPondRun = (tx) => {
      if (runStart < 0) return;
      pondRuns.push({
        x0: runStart * TILE_SIZE,
        x1: tx * TILE_SIZE,
        y: ty * TILE_SIZE,
        ty,
        isTop: runIsTop,
        isCave: ty >= 52
      });
      if (runIsTop && ty >= 52) {
        caveWaterGlows.push({
          x: ((runStart + tx) * 0.5) * TILE_SIZE,
          y: ty * TILE_SIZE + 4,
          r: Math.max(30, (tx - runStart) * TILE_SIZE * 0.7)
        });
      }
      runStart = -1;
    };

    for (let tx = 0; tx <= cols; tx++) {
      const w = tx < cols ? getWater(tx, ty) : 0;
      const isPond = w === 9;
      const isTop = isPond && getWater(tx, ty - 1) !== 9;
      if (isPond) {
        if (runStart < 0) {
          runStart = tx;
          runIsTop = isTop;
        } else if (isTop !== runIsTop) {
          flushPondRun(tx);
          runStart = tx;
          runIsTop = isTop;
        }
      } else {
        flushPondRun(tx);
      }
    }
  }

  // 2) Minecraft-style tapered horizontal flow cells (1..7) with neighbor levels for smooth sloped top surface!
  for (let ty = 0; ty < rows; ty++) {
    for (let tx = 0; tx < cols; tx++) {
      const lvl = getWater(tx, ty);
      if (lvl >= 1 && lvl <= 7) {
        const lw = getWater(tx - 1, ty);
        const rw = getWater(tx + 1, ty);
        const leftLvl = lw === 9 || lw === 8 ? 7 : lw;
        const rightLvl = rw === 9 || rw === 8 ? 7 : rw;
        flowCells.push({
          tx,
          ty,
          x: tx * TILE_SIZE,
          y: ty * TILE_SIZE,
          level: lvl,
          dir: waterDir[idx(tx, ty)],
          leftLvl,
          rightLvl,
          isCave: ty >= 52
        });
      }
    }
  }

  // 3) Merged vertical waterfall columns (water === 8)
  for (let tx = 0; tx < cols; tx++) {
    let startTy = -1;
    const flushFall = (endTy) => {
      if (startTy < 0) return;
      const topY = startTy * TILE_SIZE;
      const bottomY = endTy * TILE_SIZE;
      waterfalls.push({
        tx,
        x: tx * TILE_SIZE + TILE_SIZE * 0.5,
        topY,
        bottomY,
        width: TILE_SIZE * 0.88,
        phase: rand() * Math.PI * 2,
        isCave: startTy >= 50
      });
      if (startTy >= 50) {
        caveWaterGlows.push({
          x: tx * TILE_SIZE + 4,
          y: bottomY - 4,
          r: 28
        });
      }
      startTy = -1;
    };

    for (let ty = 0; ty <= rows; ty++) {
      const isFall = ty < rows && getWater(tx, ty) === 8;
      if (isFall) {
        if (startTy < 0) startTy = ty;
      } else {
        flushFall(ty);
      }
    }
  }

  // 6. Populate Scenic Props (Trees, Bushes, Ferns, Stalactites, Skylight Beams, Crystals)
  const props = [];
  const skylightBeams = [];
  const collectibles = [];

  const nearAnyPad = (tx, isCave) =>
    pads.some(
      (p) =>
        (isCave === undefined || p.isCave === isCave) &&
        tx >= (p.shelfLeft ?? p.tileX - 3) - 1 &&
        tx <= (p.shelfRight ?? p.tileX + p.tileW + 2) + 1
    );
  const inAnyPond = (tx, ty) =>
    getWater(tx, ty) > 0 || getWater(tx, ty - 1) > 0 || getWater(tx, ty + 1) > 0;

  // Vary specimens: keep minimum size at 0.74, with wider upper range for tall/giant trees.
  const treeScale = () => {
    const base = 0.74 + rand() * 0.86;
    return rand() < 0.18 ? base + 0.45 : base;
  };

  // Surface trees, bushes, AND coastal Synthwave Palm Trees along both beaches!
  // Dense scatter: sample every column so the surface reads as a lush overgrown moon.
  for (let x = shorelineDist; x < cols - shorelineDist; x += 1) {
    let y = 10;
    while (y < SEA_LEVEL_TILE + 2 && get(x, y) === TILE.AIR) y++;
    if (y >= SEA_LEVEL_TILE) continue;
    if (nearAnyPad(x, false) || inAnyPond(x, y)) continue;
    const groundTile = get(x, y);

    if (groundTile === TILE.BEACH) {
      // Place swaying synthwave palm trees along both sandy coasts!
      const isLeftBeach = x < cols / 2;
      if (rand() < 0.11) {
        props.push({
          type: isLeftBeach ? 'palm_left' : 'palm_right',
          x: x * TILE_SIZE,
          y: y * TILE_SIZE,
          scale: 0.74 + rand() * 1.05,
          wide: 0.92 + rand() * 0.18,
          flip: rand() < 0.5
        });
        x += 1;
      }
      continue;
    }

    if (groundTile !== TILE.SURFACE_ROCK) continue;
    const r = rand();
    if (r < 0.10) {
      const scale = treeScale();
      props.push({
        type: 'tree_large',
        x: x * TILE_SIZE,
        y: y * TILE_SIZE,
        scale,
        wide: 0.88 + rand() * 0.26,
        flip: rand() < 0.5
      });
      x += Math.round(2 * scale);
    } else if (r < 0.18) {
      const scale = treeScale();
      props.push({
        type: 'tree_tall',
        x: x * TILE_SIZE,
        y: y * TILE_SIZE,
        scale,
        wide: 0.92 + rand() * 0.18,
        flip: rand() < 0.5
      });
      x += Math.round(1 * scale);
    } else if (r < 0.25) {
      const scale = treeScale();
      props.push({
        type: 'tree_pine',
        x: x * TILE_SIZE,
        y: y * TILE_SIZE,
        scale,
        wide: 0.9 + rand() * 0.2,
        flip: rand() < 0.5
      });
      x += Math.round(1.5 * scale);
    } else if (r < 0.30) {
      const scale = treeScale();
      props.push({
        type: 'tree_forked',
        x: x * TILE_SIZE,
        y: y * TILE_SIZE,
        scale,
        wide: 0.95 + rand() * 0.2,
        flip: rand() < 0.5
      });
      x += Math.round(1.5 * scale);
    } else if (r < 0.345) {
      const scale = treeScale();
      props.push({
        type: 'tree_blossom',
        x: x * TILE_SIZE,
        y: y * TILE_SIZE,
        scale,
        wide: 0.9 + rand() * 0.22,
        flip: rand() < 0.5
      });
      x += Math.round(1.5 * scale);
    } else if (r < 0.56) {
      props.push({
        type: 'bush',
        x: x * TILE_SIZE,
        y: y * TILE_SIZE,
        flip: rand() < 0.5,
        berries: rand() < 0.45 ? (rand() < 0.55 ? '#ff3864' : '#ffcf54') : null
      });
    }
  }

  // Cave props: ferns, crystal clusters on floors, hanging stalactites on ceilings
  // Outcrops keep a clear standoff from each other so they read as distinct mining spots
  const OUTCROP_MIN_GAP = 8;
  const outcropSpots = [];

  // An outcrop is only minable if the lander can actually set down next to it, so require a
  // wide, unbroken floor shelf with clear headroom above (no narrow ledges or wall pockets).
  const isLandingShelf = (fx, fy) => {
    if (get(fx, fy) !== TILE.CAVE_FLOOR) return false;
    for (let dx = -2; dx <= 2; dx++) {
      if (get(fx + dx, fy) !== TILE.CAVE_FLOOR) return false;
      if (dx === 0) continue;
      if (get(fx + dx, fy - 1) !== TILE.AIR) return false;
    }
    for (let dy = 1; dy <= 6; dy++) {
      if (get(fx, fy - dy) !== TILE.AIR) return false;
    }
    return true;
  };
  for (let x = 8; x < cols - 8; x += 2) {
    for (let y = 58; y < rows - 5; y++) {
      if (get(x, y) === TILE.AIR) {
        // Cave floor prop
        if (get(x, y + 1) === TILE.CAVE_FLOOR && !nearAnyPad(x, true) && !inAnyPond(x, y + 1)) {
          const r = rand();
          if (r < 0.14) {
            props.push({ type: 'fern', x: x * TILE_SIZE, y: (y + 1) * TILE_SIZE });
          } else if (r < 0.28) {
            const fy = y + 1;
            const clearOfOutcrops =
              isLandingShelf(x, fy) &&
              outcropSpots.every((s2) => Math.hypot(s2.x - x, s2.y - fy) >= OUTCROP_MIN_GAP);
            if (clearOfOutcrops) {
              outcropSpots.push({ x, y: fy });
              props.push({
                type: 'crystal_cluster',
                x: x * TILE_SIZE,
                y: fy * TILE_SIZE,
                scale: 0.62 + rand() * 0.9,
                flip: rand() < 0.5
              });
            }
          }
        }
        // Cave ceiling stalactite (doubled density, 50/50 electric cyan & hot magenta — lethal on contact!)
        if (
          get(x, y - 1) === TILE.CAVE_ROCK &&
          get(x, y + 1) === TILE.AIR &&
          get(x, y + 2) === TILE.AIR &&
          get(x, y + 3) === TILE.AIR &&
          get(x, y + 4) === TILE.AIR &&
          get(x, y + 5) === TILE.AIR
        ) {
          if (rand() < 0.50) {
            props.push({
              type: rand() < 0.45 ? 'stalactite_lg' : 'stalactite_sm',
              colorVariant: rand() < 0.5 ? 'cyan' : 'magenta',
              x: x * TILE_SIZE,
              y: y * TILE_SIZE
            });
          }
        }
      }
    }
  }

  // Guarantee a minimum number of mineable cave outcrops, always on a landable shelf
  const MIN_CAVE_OUTCROPS = 4;
  if (outcropSpots.length < MIN_CAVE_OUTCROPS) {
    const candidates = [];
    for (let x = 8; x < cols - 8; x++) {
      for (let y = 58; y < rows - 6; y++) {
        if (!isLandingShelf(x, y + 1)) continue;
        if (nearAnyPad(x, true) || inAnyPond(x, y + 1)) continue;
        candidates.push({ x, y: y + 1 });
      }
    }
    while (outcropSpots.length < MIN_CAVE_OUTCROPS && candidates.length > 0) {
      let bestIdx = -1;
      let bestScore = -1;
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        const score = outcropSpots.length
          ? Math.min(...outcropSpots.map((s2) => Math.hypot(s2.x - c.x, s2.y - c.y)))
          : 1e6;
        if (score >= OUTCROP_MIN_GAP && score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
      if (bestIdx < 0) break;
      const spot = candidates[bestIdx];
      candidates.splice(bestIdx, 1);
      outcropSpots.push(spot);
      props.push({
        type: 'crystal_cluster',
        x: spot.x * TILE_SIZE,
        y: spot.y * TILE_SIZE,
        scale: 0.62 + rand() * 0.9,
        flip: rand() < 0.5
      });
    }
  }

  // Skylight Beams in Cave Chambers (iconic Image 2 diagonal glowing shafts!)
  for (const ch of chambers) {
    if (ch.skylight) {
      skylightBeams.push({
        x: ch.x * TILE_SIZE,
        topY: (ch.y - ch.ry - 3) * TILE_SIZE,
        bottomY: (ch.y + ch.ry + 2) * TILE_SIZE,
        widthTop: (5 + rand() * 5) * TILE_SIZE,
        widthBottom: (15 + rand() * 8) * TILE_SIZE,
        tilt: (rand() - 0.5) * 45
      });
    }
  }

  // No floating pickups any more: crystals are mined out of cave outcrops with the landing laser.
  // Meteor strikes also seed fresh outcrops on the surface (see engine meteorBlast).

  // Gentle surface breeze that intensifies slightly in later sectors
  const surfaceWind = (rand() < 0.5 ? -1 : 1) * (4 + Math.min(18, (sectorNum - 1) * 4) * rand());

  // Runtime tile lookup: infinite open sky/space above (y < 0) AND infinite ocean/seabed to the left & right!
  const leftOuterBed = surfaceY[0] || 63;
  const rightOuterBed = surfaceY[cols - 1] || 63;
  const getTile = (x, y) => {
    if (y < 0) return TILE.AIR;
    if (y >= rows) return TILE.CAVE_ROCK;
    if (x < 0) {
      if (y < leftOuterBed) return TILE.AIR;
      return y < leftOuterBed + BEACH_DEPTH ? TILE.BEACH : TILE.CAVE_ROCK;
    }
    if (x >= cols) {
      if (y < rightOuterBed) return TILE.AIR;
      return y < rightOuterBed + BEACH_DEPTH ? TILE.BEACH : TILE.CAVE_ROCK;
    }
    return tiles[idx(x, y)];
  };

  const world = {
    sectorNum,
    seed,
    cols,
    rows,
    widthPx: cols * TILE_SIZE,
    heightPx: rows * TILE_SIZE,
    seaLevelPx: SEA_LEVEL_TILE * TILE_SIZE,
    shorelineDist,
    beachEnd,
    tiles,
    surfaceY,
    pads,
    waterGrid,
    pondRuns,
    flowCells,
    waterfalls,
    caveWaterGlows,
    props,
    skyEasterEgg: null,
    oceanEasterEgg: null,
    skylightBeams,
    collectibles,
    shafts,
    chambers,
    surfaceWind,
    outcropMinGap: OUTCROP_MIN_GAP,
    getTile,
    getWater
  };

  if (rand() < 0.25) {
    spawnEasterEggOnWorld(world, rand);
  }
  return world;
}

export const EASTER_EGG_LABELS = {
  enterprise: 'USS ENTERPRISE (SKY)',
  millennium_falcon: 'MILLENNIUM FALCON (SKY)',
  star_destroyer: 'STAR DESTROYER (SKY)',
  tardis: 'TARDIS (SKY)',
  serenity: 'SERENITY (SKY)',
  rocinante: 'ROCINANTE (SKY)',
  viper_raider: 'VIPER & RAIDER (SKY)',
  statue_liberty: 'STATUE OF LIBERTY (BEACH)',
  stargate: 'STARGATE (SURFACE)',
  monolith: '2001 MONOLITH',
  delorean: 'DELOREAN TIME MACHINE',
  walle: 'WALL-E',
  r2d2: 'R2-D2',
  portal_cube: 'COMPANION CUBE & TURRET',
  xeno_egg: 'XENOMORPH EGG (CAVE)',
  xwing_pond: 'SUNKEN X-WING (POND)',
  nautilus: 'NAUTILUS (OCEAN)',
  yellow_submarine: 'YELLOW SUBMARINE (OCEAN)',
  rapture_lighthouse: 'RAPTURE LIGHTHOUSE (OCEAN)',
  titanic: 'SUNKEN TITANIC (OCEAN)',
  kraken: 'KRAKEN (OCEAN)',
  jaws_shark: 'JAWS GREAT WHITE (OCEAN)'
};

const PROP_EGG_TYPES = new Set([
  'statue_liberty',
  'stargate',
  'monolith',
  'delorean',
  'walle',
  'r2d2',
  'portal_cube',
  'xeno_egg',
  'xwing_pond'
]);

export function spawnEasterEggOnWorld(world, randFn = Math.random, excludeType = null) {
  if (!world) return null;

  world.skyEasterEgg = null;
  world.oceanEasterEgg = null;
  world.props = (world.props || []).filter((p) => !PROP_EGG_TYPES.has(p.type));

  const beachCandidates = [];
  const surfaceCandidates = [];
  const caveCandidates = [];
  const nearPad = (tx) => (world.pads || []).some((p) => Math.abs(tx - p.tx) <= (p.halfW || 4) + 3);
  const seaTileY = Math.round((world.seaLevelPx || 52 * TILE_SIZE) / TILE_SIZE);

  for (let x = 6; x < world.cols - 6; x++) {
    let y = 0;
    while (y < world.rows - 1 && world.getTile(x, y) === TILE.AIR) y++;
    if (y < seaTileY && !nearPad(x)) {
      const inWater = world.getWater && (world.getWater(x, y) > 0 || world.getWater(x, y - 1) > 0);
      const g = world.getTile(x, y);
      const flatAir = world.getTile(x - 1, y - 1) === TILE.AIR && world.getTile(x + 1, y - 1) === TILE.AIR;
      if (!inWater && flatAir) {
        if (g === TILE.BEACH && world.getTile(x - 1, y) === TILE.BEACH && world.getTile(x + 1, y) === TILE.BEACH) {
          beachCandidates.push({ x, y });
        } else if (g === TILE.SURFACE_ROCK && world.getTile(x - 1, y) === TILE.SURFACE_ROCK && world.getTile(x + 1, y) === TILE.SURFACE_ROCK) {
          surfaceCandidates.push({ x, y });
        }
      }
    }
    for (let cy = 54; cy < world.rows - 6; cy++) {
      if (
        world.getTile(x, cy) === TILE.CAVE_FLOOR &&
        world.getTile(x - 1, cy) === TILE.CAVE_FLOOR &&
        world.getTile(x + 1, cy) === TILE.CAVE_FLOOR &&
        world.getTile(x, cy - 1) === TILE.AIR &&
        world.getTile(x, cy - 2) === TILE.AIR &&
        !nearPad(x) &&
        !(world.getWater && world.getWater(x, cy - 1) > 0)
      ) {
        caveCandidates.push({ x, y: cy });
      }
    }
  }

  const pondCandidates = (world.pondRuns || []).filter((r) => r.isTop && !r.isCave && r.x1 - r.x0 >= 24);

  const skyEggs = [
    'enterprise',
    'millennium_falcon',
    'star_destroyer',
    'tardis',
    'serenity',
    'rocinante',
    'viper_raider'
  ];
  const oceanEggs = [
    'nautilus',
    'yellow_submarine',
    'rapture_lighthouse',
    'titanic',
    'kraken',
    'jaws_shark'
  ];
  const available = [...skyEggs, ...oceanEggs];
  if (beachCandidates.length > 0) available.push('statue_liberty');
  if (surfaceCandidates.length > 0) {
    available.push('stargate', 'monolith', 'delorean', 'walle', 'r2d2', 'portal_cube');
  }
  if (caveCandidates.length > 0) {
    available.push('xeno_egg', 'monolith', 'portal_cube');
  }
  if (pondCandidates.length > 0) {
    available.push('xwing_pond');
  }

  const uniqueAvail = [...new Set(available)];
  const pool = uniqueAvail.length > 1 && excludeType ? uniqueAvail.filter((t) => t !== excludeType) : uniqueAvail;
  const chosen = pool[Math.floor(randFn() * pool.length)];

  if (skyEggs.includes(chosen)) {
    const dir = randFn() < 0.5 ? 1 : -1;
    world.skyEasterEgg = {
      type: chosen,
      startX: randFn() * world.widthPx,
      yFrac: 0.14 + randFn() * 0.22,
      speed: (6 + randFn() * 6) * dir,
      dir,
      scale: 0.9 + randFn() * 0.3
    };
  } else if (oceanEggs.includes(chosen)) {
    const leftSide = randFn() < 0.5;
    const shorePx = (world.shorelineDist || 30) * TILE_SIZE;
    const x = leftSide ? shorePx - 70 - randFn() * 65 : world.widthPx - shorePx + 70 + randFn() * 65;
    const seaY = world.seaLevelPx || 52 * TILE_SIZE;
    world.oceanEasterEgg = {
      type: chosen,
      x,
      y: chosen === 'rapture_lighthouse' ? seaY + 12 : seaY + 26 + randFn() * 28,
      dir: leftSide ? 1 : -1,
      speed: chosen === 'nautilus' || chosen === 'yellow_submarine' || chosen === 'jaws_shark' ? (leftSide ? 9 : -9) : 0,
      baseX: x
    };
  } else if (chosen === 'statue_liberty') {
    const spot = beachCandidates[Math.floor(randFn() * beachCandidates.length)];
    world.props.push({
      type: 'statue_liberty',
      x: spot.x * TILE_SIZE + TILE_SIZE * 0.5,
      y: spot.y * TILE_SIZE,
      flip: spot.x >= world.cols / 2
    });
  } else if (chosen === 'xwing_pond') {
    const pond = pondCandidates[Math.floor(randFn() * pondCandidates.length)];
    world.props.push({
      type: 'xwing_pond',
      x: (pond.x0 + pond.x1) * 0.5,
      y: pond.y + 1.5,
      flip: randFn() < 0.5
    });
  } else if (chosen === 'xeno_egg') {
    const spot = caveCandidates[Math.floor(randFn() * caveCandidates.length)];
    world.props.push({
      type: 'xeno_egg',
      x: spot.x * TILE_SIZE + TILE_SIZE * 0.5,
      y: spot.y * TILE_SIZE,
      flip: randFn() < 0.5
    });
  } else if ((chosen === 'monolith' || chosen === 'portal_cube') && caveCandidates.length > 0 && (surfaceCandidates.length === 0 || randFn() < 0.4)) {
    const spot = caveCandidates[Math.floor(randFn() * caveCandidates.length)];
    world.props.push({
      type: chosen,
      x: spot.x * TILE_SIZE + TILE_SIZE * 0.5,
      y: spot.y * TILE_SIZE,
      flip: randFn() < 0.5
    });
  } else {
    const spot = surfaceCandidates[Math.floor(randFn() * surfaceCandidates.length)];
    world.props.push({
      type: chosen,
      x: spot.x * TILE_SIZE + TILE_SIZE * 0.5,
      y: spot.y * TILE_SIZE,
      flip: randFn() < 0.5
    });
  }

  return chosen;
}
