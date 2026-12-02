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
  const seed = seedInput || (Date.now() ^ (sectorNum * 2654435761));
  const rand = mulberry32(seed);

  // Progressive sector scaling: wider island, deeper caves, and greater min distance between pads!
  const stage = Math.max(0, sectorNum - 1);
  const cols = Math.min(340, 192 + stage * 36);
  const rows = Math.min(220, 124 + stage * 22);
  const minPadHorizDist = Math.min(82, 24 + stage * 14);
  const caveDepthShift = Math.min(78, stage * 18);
  const tiles = new Uint8Array(cols * rows);

  const idx = (x, y) => y * cols + x;
  const inBounds = (x, y) => x >= 0 && x < cols && y >= 0 && y < rows;
  const get = (x, y) => (inBounds(x, y) ? tiles[idx(x, y)] : TILE.CAVE_ROCK);
  const set = (x, y, val) => {
    if (inBounds(x, y)) tiles[idx(x, y)] = val;
  };

  // 1. Generate terraced verdant island heightmap tapering smoothly to beaches & sea level at both ends!
  const surfaceY = new Int32Array(cols);
  const p1 = rand() * Math.PI * 2;
  const p2 = rand() * Math.PI * 2;
  const p3 = rand() * Math.PI * 2;

  const shorelineDist = 16;  // Waterline at distFromEdge === 16; extends gently underwater across 0..15!
  const beachEnd = 28;       // Gentle sandy beach with palm trees across 16..28

  for (let x = 0; x < cols; x++) {
    const distFromEdge = Math.min(x, cols - 1 - x);
    if (distFromEdge < shorelineDist) {
      // Smoothly slope sandy beach floor UNDER the ocean water all the way to the map edges (no sheer drop-off!)
      const u = (shorelineDist - distFromEdge) / shorelineDist; // 0 at waterline, 1 at outer map edge
      const underwaterSlope = Math.round(SEA_LEVEL_TILE + u * 13);
      surfaceY[x] = underwaterSlope;
      continue;
    }

    const nx = x / cols;
    let h =
      38 +
      Math.sin(nx * Math.PI * 4.5 + p1) * 7.0 +
      Math.sin(nx * Math.PI * 10 + p2) * 3.2 +
      Math.cos(nx * Math.PI * 19 + p3) * 1.5;
    h = Math.round(h / 2) * 2;

    if (distFromEdge < beachEnd) {
      // Gentle sandy beach slope tapering gracefully down into sea level
      const t = (distFromEdge - shorelineDist) / (beachEnd - shorelineDist); // 0 at waterline, 1 at inland edge
      const smooth = t * t * (3 - 2 * t);
      h = Math.round(SEA_LEVEL_TILE - smooth * 9);
    } else if (distFromEdge < beachEnd + 8) {
      const t = (distFromEdge - beachEnd) / 8;
      const coastalY = SEA_LEVEL_TILE - 9;
      h = Math.round(coastalY * (1 - t) + h * t);
    }

    surfaceY[x] = Math.max(24, Math.min(SEA_LEVEL_TILE, Math.round(h)));
  }

  // Reserve flat central Home Base plateau (x: 88..104)
  const baseX = Math.floor(cols / 2);
  const baseY = 38;
  for (let x = baseX - 10; x <= baseX + 10; x++) {
    surfaceY[x] = baseY;
  }
  // Smooth slopes leading out from Base
  for (let d = 1; d <= 6; d++) {
    const t = d / 7;
    surfaceY[baseX - 10 - d] = Math.round(baseY * (1 - t) + surfaceY[baseX - 10 - d] * t);
    surfaceY[baseX + 10 + d] = Math.round(baseY * (1 - t) + surfaceY[baseX + 10 + d] * t);
  }

  // Fill terrain: sandy beach (above AND extending smoothly underwater!), surface rock inland, cave rock below
  for (let x = 0; x < cols; x++) {
    const distFromEdge = Math.min(x, cols - 1 - x);
    const isBeachCol = distFromEdge < beachEnd;
    for (let y = 0; y < rows; y++) {
      if (y < surfaceY[x]) {
        set(x, y, TILE.AIR);
      } else if (isBeachCol && y < surfaceY[x] + 7) {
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
  const interiorSpan = cols - 68; // Safe inland span between left & right beaches
  const sinkholeXs = [
    Math.floor(36 + interiorSpan * 0.14 + (rand() - 0.5) * 10),
    Math.floor(36 + interiorSpan * 0.84 + (rand() - 0.5) * 10),
    Math.floor(36 + interiorSpan * 0.36 + (rand() - 0.5) * 10)
  ].map((sx) => {
    // Never place a sinkhole mouth on top of central Home Base plateau
    if (Math.abs(sx - baseX) < 18) return sx < baseX ? baseX - 20 : baseX + 20;
    return Math.max(34, Math.min(cols - 35, sx));
  });

  const maxChamberY = rows - 18;
  const clampCaveY = (y) => Math.max(72, Math.min(maxChamberY, Math.round(y)));

  // Primary cave chambers shift progressively deeper and wider apart with higher sectors!
  const chambers = [
    {
      x: sinkholeXs[0] + 2,
      y: clampCaveY(78 + caveDepthShift * 0.55 + rand() * 8),
      rx: 15,
      ry: 11,
      skylight: true,
      tier: 1
    },
    {
      x: Math.floor(36 + interiorSpan * 0.34 + (rand() - 0.5) * 10),
      y: clampCaveY(88 + caveDepthShift * 0.8 + rand() * 10),
      rx: 17,
      ry: 12,
      skylight: true,
      tier: 1
    },
    {
      x: Math.floor(36 + interiorSpan * 0.58 + (rand() - 0.5) * 10),
      y: clampCaveY(96 + caveDepthShift * 1.0 + rand() * 10),
      rx: 18,
      ry: 12,
      skylight: false,
      tier: 2
    },
    {
      x: sinkholeXs[1] - 2,
      y: clampCaveY(78 + caveDepthShift * 0.55 + rand() * 10),
      rx: 16,
      ry: 11,
      skylight: true,
      tier: 1
    },
    {
      x: Math.floor(36 + interiorSpan * 0.88 + (rand() - 0.5) * 8),
      y: clampCaveY(94 + caveDepthShift * 0.95 + rand() * 10),
      rx: 15,
      ry: 10,
      skylight: false,
      tier: 2
    }
  ];

  // In Sector 2+, carve an additional deep abyssal cavern tier near the bottom of the expanded map!
  if (stage >= 1) {
    chambers.push(
      {
        x: Math.floor(36 + interiorSpan * 0.22 + (rand() - 0.5) * 10),
        y: clampCaveY(rows - 22 + (rand() - 0.5) * 6),
        rx: 17,
        ry: 11,
        skylight: false,
        tier: 3
      },
      {
        x: Math.floor(36 + interiorSpan * 0.76 + (rand() - 0.5) * 10),
        y: clampCaveY(rows - 20 + (rand() - 0.5) * 6),
        rx: 17,
        ry: 11,
        skylight: false,
        tier: 3
      }
    );
  }

  // Clamp chamber X safely inboard from ocean beaches
  for (const ch of chambers) {
    ch.x = Math.max(36, Math.min(cols - 37, Math.round(ch.x)));
  }

  // Carve sinkhole shafts down to upper chambers
  const shafts = [];
  for (let i = 0; i < sinkholeXs.length; i++) {
    const sx = sinkholeXs[i];
    const sy = surfaceY[sx];
    const targetChamber = i === 0 ? chambers[0] : i === 1 ? chambers[3] : chambers[1];
    carveTunnel(sx, sy - 4, targetChamber.x, targetChamber.y, 5.8, 5.2);
    shafts.push({ x: sx, topY: sy, bottomX: targetChamber.x, bottomY: targetChamber.y });
  }

  // Carve main crystal chambers
  for (const ch of chambers) {
    carveCircle(ch.x, ch.y, ch.rx, ch.ry);
    carveCircle(ch.x - ch.rx * 0.45, ch.y + 1, ch.rx * 0.55, ch.ry * 0.72);
    carveCircle(ch.x + ch.rx * 0.45, ch.y - 1, ch.rx * 0.55, ch.ry * 0.72);
  }

  // Connect adjacent primary chambers with spacious tunnels
  const primaryCount = 5;
  for (let i = 0; i < primaryCount - 1; i++) {
    const a = chambers[i];
    const b = chambers[i + 1];
    carveTunnel(a.x, a.y + 1, b.x, b.y + 1, 5.4, 4.8);
  }
  // Connect deep abyssal chambers in Sector 2+ via dramatic winding shafts!
  if (stage >= 1) {
    const deepLeft = chambers[5];
    const deepRight = chambers[6];
    carveTunnel(chambers[0].x, chambers[0].y + 2, deepLeft.x, deepLeft.y, 5.4, 4.8);
    carveTunnel(chambers[1].x, chambers[1].y + 2, deepLeft.x, deepLeft.y, 5.0, 4.5);
    carveTunnel(chambers[3].x, chambers[3].y + 2, deepRight.x, deepRight.y, 5.4, 4.8);
    carveTunnel(chambers[2].x, chambers[2].y + 2, deepRight.x, deepRight.y, 5.0, 4.5);
    carveTunnel(deepLeft.x, deepLeft.y, deepRight.x, deepRight.y, 5.2, 4.6);
  }

  // 3. Stylize Cave Floors & Crystal Walls (strictly inboard from ocean seabed!)
  for (let x = 24; x < cols - 24; x++) {
    for (let y = 55; y < rows - 2; y++) {
      if (get(x, y) === TILE.CAVE_ROCK) {
        // If directly below cave AIR -> earthen grassy cave floor!
        if (get(x, y - 1) === TILE.AIR || get(x, y - 2) === TILE.AIR) {
          set(x, y, TILE.CAVE_FLOOR);
        } else if (
          // Exposed vertical crystal wall edges or ceiling
          get(x - 1, y) === TILE.AIR ||
          get(x + 1, y) === TILE.AIR ||
          get(x, y + 1) === TILE.AIR
        ) {
          if (rand() < 0.58) {
            set(x, y, TILE.CAVE_CRYSTAL);
          }
        }
      }
    }
  }

  // Add scenic mossy crystal pillars inside spacious chambers (off-center so flight lanes stay open)
  const pillars = [];
  for (const ch of chambers) {
    if (rand() < 0.75) {
      const side = rand() < 0.5 ? -1 : 1;
      const px = Math.round(ch.x + side * (ch.rx * 0.62));
      // Find cave floor at px
      let fy = ch.y;
      while (fy < rows - 4 && get(px, fy) === TILE.AIR) fy++;
      const pillarH = Math.floor(4 + rand() * 5);
      if (fy - pillarH > ch.y - ch.ry + 6) {
        for (let py = fy - pillarH; py < fy; py++) {
          set(px, py, TILE.CAVE_CRYSTAL);
          set(px + 1, py, TILE.CAVE_CRYSTAL);
        }
        pillars.push({ x: px, topY: fy - pillarH, bottomY: fy });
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

    const shelfLeft = domeSide === -1 ? leftX - 4 : leftX - 1;
    const shelfRight = domeSide === 1 ? rightX + 4 : rightX + 1;

    // Clear generous landing space above pad & dome shelf
    for (let x = shelfLeft; x <= shelfRight; x++) {
      const clearH = x >= leftX - 1 && x <= rightX + 1 ? 11 : 6;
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

  // Surface Outpost Pads — spread progressively farther horizontally in higher sectors!
  const minSurfaceDist = minPadHorizDist;
  const surfaceFracs = [0.16, 0.84, 0.29, 0.71];
  const shuffledSurfaceNames = [...SURFACE_PAD_NAMES].sort(() => rand() - 0.5);
  let surfCount = 0;
  for (const frac of surfaceFracs) {
    if (surfCount >= 3) break;
    let px = Math.round(cols * frac);
    // Nudge clear of sinkhole mouths
    for (const sx of sinkholeXs) {
      if (Math.abs(px - sx) < 15) px += px < sx ? -15 : 15;
    }
    px = Math.max(30, Math.min(cols - 31, px));

    // Enforce progressive minimum horizontal distance from Base AND all existing surface pads!
    const tooCloseToSurfacePad = (candX) =>
      pads.some((p) => !p.isCave && Math.abs(candX - Math.round(p.x / TILE_SIZE)) < minSurfaceDist);

    if (tooCloseToSurfacePad(px)) {
      const dir = px < baseX ? -1 : 1;
      let shifted = px;
      for (let step = 0; step < 30; step++) {
        shifted += dir * 3;
        if (shifted < 30 || shifted > cols - 31) break;
        if (!tooCloseToSurfacePad(shifted) && !sinkholeXs.some((sx) => Math.abs(shifted - sx) < 12)) {
          px = shifted;
          break;
        }
      }
    }

    if (tooCloseToSurfacePad(px)) continue;
    if (sinkholeXs.some((sx) => Math.abs(px - sx) < 11)) continue;

    let py = 12;
    while (py < SEA_LEVEL_TILE - 2 && get(px, py) === TILE.AIR) py++;
    if (py >= SEA_LEVEL_TILE - 2) py = 42;
    flattenAndPlacePad(px, py, 7, false, false, shuffledSurfaceNames[surfCount]);
    surfCount++;
  }

  // Deep Cave Pads — prioritize deeper chambers AND wider horizontal separation in higher sectors!
  const shuffledCaveNames = [...CAVE_PAD_NAMES].sort(() => rand() - 0.5);
  const deepFirst = [...chambers].sort((a, b) => (b.y - a.y) + (Math.abs(b.x - baseX) - Math.abs(a.x - baseX)) * 0.35);
  const chosenChambers = [];
  for (const ch of deepFirst) {
    if (chosenChambers.length >= 3) break;
    if (chosenChambers.every((c) => Math.abs(c.x - ch.x) >= minPadHorizDist * 0.72)) {
      chosenChambers.push(ch);
    }
  }
  // Fallback if sector spacing was tight
  for (const ch of deepFirst) {
    if (chosenChambers.length >= 3) break;
    if (!chosenChambers.includes(ch)) chosenChambers.push(ch);
  }

  chosenChambers.forEach((ch, idxCh) => {
    const px = Math.round(ch.x);
    let py = Math.round(ch.y);
    while (py < rows - 5 && get(px, py) === TILE.AIR) py++;
    if (py >= rows - 5) py = Math.min(rows - 6, Math.round(ch.y + ch.ry - 1));
    flattenAndPlacePad(px, py, 7, true, false, shuffledCaveNames[idxCh % shuffledCaveNames.length]);
  });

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

  // 6. Populate Scenic Props (Trees, Bushes, Ferns, Stalactites, Skylight Beams, Crystals, Updrafts)
  const props = [];
  const skylightBeams = [];
  const collectibles = [];
  const updrafts = [];

  const nearAnyPad = (tx) =>
    pads.some((p) => tx >= (p.shelfLeft ?? p.tileX - 3) - 1 && tx <= (p.shelfRight ?? p.tileX + p.tileW + 2) + 1);

  // Surface trees, bushes, AND coastal Synthwave Palm Trees along both beaches!
  for (let x = shorelineDist; x < cols - shorelineDist; x += 3) {
    let y = 10;
    while (y < SEA_LEVEL_TILE + 2 && get(x, y) === TILE.AIR) y++;
    if (y >= SEA_LEVEL_TILE) continue;
    if (nearAnyPad(x)) continue;
    const groundTile = get(x, y);

    if (groundTile === TILE.BEACH) {
      // Place swaying synthwave palm trees along both sandy coasts!
      const isLeftBeach = x < cols / 2;
      if (rand() < 0.85) {
        props.push({
          type: isLeftBeach ? 'palm_left' : 'palm_right',
          x: x * TILE_SIZE,
          y: y * TILE_SIZE
        });
      }
      continue;
    }

    if (groundTile !== TILE.SURFACE_ROCK) continue;
    const r = rand();
    if (r < 0.24) {
      props.push({ type: 'tree_large', x: x * TILE_SIZE, y: y * TILE_SIZE });
      x += 2;
    } else if (r < 0.44) {
      props.push({ type: 'tree_tall', x: x * TILE_SIZE, y: y * TILE_SIZE });
      x += 1;
    } else if (r < 0.68) {
      props.push({ type: 'bush', x: x * TILE_SIZE, y: y * TILE_SIZE });
    }
  }

  // Cave props: ferns, crystal clusters on floors, hanging stalactites on ceilings
  for (let x = 8; x < cols - 8; x += 2) {
    for (let y = 58; y < rows - 5; y++) {
      if (get(x, y) === TILE.AIR) {
        // Cave floor prop
        if (get(x, y + 1) === TILE.CAVE_FLOOR && !nearAnyPad(x)) {
          const r = rand();
          if (r < 0.16) {
            props.push({ type: 'fern', x: x * TILE_SIZE, y: (y + 1) * TILE_SIZE });
          } else if (r < 0.27) {
            props.push({ type: 'crystal_cluster', x: x * TILE_SIZE, y: (y + 1) * TILE_SIZE });
          }
        }
        // Cave ceiling stalactite (only if plenty of vertical air below so it looks awesome without unfair traps)
        if (
          (get(x, y - 1) === TILE.CAVE_ROCK || get(x, y - 1) === TILE.CAVE_CRYSTAL) &&
          get(x, y + 1) === TILE.AIR &&
          get(x, y + 2) === TILE.AIR &&
          get(x, y + 3) === TILE.AIR &&
          get(x, y + 4) === TILE.AIR &&
          get(x, y + 5) === TILE.AIR
        ) {
          if (rand() < 0.11) {
            props.push({
              type: rand() < 0.4 ? 'stalactite_lg' : 'stalactite_sm',
              x: x * TILE_SIZE,
              y: y * TILE_SIZE
            });
          }
        }
      }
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

  // Collectible Moon Crystals tucked in cave alcoves & high surface cliffs
  let crystalId = 0;
  for (const ch of chambers) {
    const count = 2 + (sectorNum > 1 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const cx = Math.round(ch.x + (rand() - 0.5) * ch.rx * 1.4);
      const cy = Math.round(ch.y + (rand() - 0.5) * ch.ry * 1.0);
      if (get(cx, cy) === TILE.AIR) {
        collectibles.push({
          id: crystalId++,
          x: cx * TILE_SIZE + 4,
          y: cy * TILE_SIZE + 4,
          value: 25 + sectorNum * 10,
          collected: false,
          bobPhase: rand() * Math.PI * 2
        });
      }
    }
  }
  // A few surface sky-crystals above high ridges
  for (let i = 0; i < 4; i++) {
    const cx = Math.floor(18 + rand() * (cols - 36));
    if (Math.abs(cx - baseX) < 14) continue;
    const cy = Math.max(12, surfaceY[cx] - Math.floor(4 + rand() * 6));
    if (get(cx, cy) === TILE.AIR) {
      collectibles.push({
        id: crystalId++,
        x: cx * TILE_SIZE + 4,
        y: cy * TILE_SIZE + 4,
        value: 20 + sectorNum * 8,
        collected: false,
        bobPhase: rand() * Math.PI * 2
      });
    }
  }

  // Bioluminescent Spore Updraft Vents in Caves (strictly clear of ALL landing pads & domes!)
  const maxUpdrafts = Math.min(3, 1 + Math.floor(sectorNum / 2));
  for (let i = 0; i < chambers.length && updrafts.length < maxUpdrafts; i++) {
    // Prefer chambers without a landing pad first, then try open edges well clear of any pad/dome
    const ch = chambers[(i + 1) % chambers.length];
    const offsets = [0, -10, 10, -13, 13, -7, 7];
    let placed = false;
    for (const off of offsets) {
      const ux = Math.round(ch.x + off);
      if (ux < 32 || ux > cols - 32) continue;
      // Ensure vent column (width ~4 tiles) never touches any pad or dome!
      if (nearAnyPad(ux) || nearAnyPad(ux - 2) || nearAnyPad(ux + 2)) continue;
      let fy = Math.round(ch.y);
      while (fy < rows - 4 && get(ux, fy) === TILE.AIR) fy++;
      if (fy >= rows - 4) continue;
      // Check there's open headroom above the floor
      if (get(ux, fy - 4) !== TILE.AIR || get(ux, fy - 7) !== TILE.AIR) continue;
      updrafts.push({
        x: ux * TILE_SIZE,
        bottomY: fy * TILE_SIZE,
        height: 96 + rand() * 36,
        width: 26,
        strength: 52 + sectorNum * 5
      });
      placed = true;
      break;
    }
    if (placed) continue;
  }

  // Gentle surface breeze that intensifies slightly in later sectors
  const surfaceWind = (rand() < 0.5 ? -1 : 1) * (4 + Math.min(18, (sectorNum - 1) * 4) * rand());

  return {
    sectorNum,
    seed,
    cols,
    rows,
    widthPx: cols * TILE_SIZE,
    heightPx: rows * TILE_SIZE,
    seaLevelPx: SEA_LEVEL_TILE * TILE_SIZE,
    tiles,
    surfaceY,
    pads,
    props,
    skylightBeams,
    collectibles,
    updrafts,
    shafts,
    chambers,
    surfaceWind,
    getTile: get
  };
}
