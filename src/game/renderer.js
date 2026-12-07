// Native High-DPI Synthwave 2D Vector Art Renderer for Verdant Lander
// Iconic sliced Outrun sunset, starry purple zenith, neon-rimmed mountains & synth grid,
// bioluminescent synth-emerald turf over obsidian-violet cliffs, and glowing neon crystal caverns.

import { PALETTE, TILE } from './palette.js';
import { TILE_SIZE } from './worldGen.js';
import { getWorldTheme } from './worldThemes.js';


function hash2d(x, y) {
  let n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) ^ 0x5bf03635;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export class PixelRenderer {
  constructor(canvas, sprites) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.sprites = sprites;

    this.lightCanvas = document.createElement('canvas');
    this.lctx = this.lightCanvas.getContext('2d');

    this.caveBgCanvas = document.createElement('canvas');
    this.cbctx = this.caveBgCanvas.getContext('2d');

    // Cached radial glow sprite reused by every crystal outcrop (zero per-frame gradient allocations)
    this.crystalGlow = this.makeGlowSprite(96);

    // Pre-computed lightweight vector terrain metadata (rendered live at native DPI for infinite zoom crispness!)
    this.terrainCache = null;

    this.cssW = 800;
    this.cssH = 600;
    this.dpr = 1;
    this.vw = 320;
    this.vh = 240;
    this.pixelScale = 3;
    this.layoutMode = 'landscape';

    this.resize();
  }

  makeGlowSprite(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    const half = size / 2;
    const grd = g.createRadialGradient(half, half, 0, half, half, half);
    grd.addColorStop(0, 'rgba(255, 138, 228, 0.78)');
    grd.addColorStop(0.3, 'rgba(228, 78, 214, 0.40)');
    grd.addColorStop(0.6, 'rgba(124, 62, 240, 0.16)');
    grd.addColorStop(1, 'rgba(60, 0, 120, 0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    return c;
  }

  resize() {
    this.cssW = Math.max(240, window.innerWidth);
    this.cssH = Math.max(240, window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.0);

    this.canvas.width = Math.floor(this.cssW * this.dpr);
    this.canvas.height = Math.floor(this.cssH * this.dpr);

    const aspect = this.cssW / this.cssH;
    if (aspect < 0.82) {
      this.layoutMode = 'portrait';
    } else if (aspect > 1.28) {
      this.layoutMode = 'landscape';
    } else {
      this.layoutMode = 'foldable';
    }

    let targetShort = 236;
    if (this.layoutMode === 'foldable') {
      targetShort = 280;
    } else if (this.layoutMode === 'portrait') {
      targetShort = 220;
    }

    const shortCss = Math.min(this.cssW, this.cssH);
    this.pixelScale = Math.max(1.4, shortCss / targetShort);

    this.vw = this.cssW / this.pixelScale;
    this.vh = this.cssH / this.pixelScale;

    this.lightCanvas.width = Math.max(160, Math.round(this.cssW * 0.5));
    this.lightCanvas.height = Math.max(160, Math.round(this.cssH * 0.5));
    this.caveBgCanvas.width = Math.max(160, Math.round(this.cssW * 0.5));
    this.caveBgCanvas.height = Math.max(160, Math.round(this.cssH * 0.5));

    this.ctx.imageSmoothingEnabled = true;
    this.lctx.imageSmoothingEnabled = true;
    this.cbctx.imageSmoothingEnabled = true;
  }

  // Precompute merged horizontal vector runs, cap runs, edge highlights & cached gradients
  // so terrain renders LIVE in pure native-DPI vector at 60 FPS on both Chrome AND Firefox!
  bakeWorldTerrain(world, themeId = 'verdant') {
    const theme = getWorldTheme(themeId);
    const { cols, rows, getTile } = world;
    const S = TILE_SIZE;
    const seaTile = Math.round(world.seaLevelPx / S);
    const ctx = this.ctx;

    // 1. Horizontal run-length merged solid spans + merged exposed cap runs per row
    const rowRuns = new Array(rows);
    const turfCaps = [];
    const beachCaps = [];
    const beachSubCaps = [];
    const mossCaps = [];
    const wallLeftSurf = [];
    const wallRightSurf = [];
    const wallLeftCave = [];
    const wallRightCave = [];
    const caveCeilRuns = [];

    for (let ty = 0; ty < rows; ty++) {
      const runs = [];
      let runType = 0;
      let runStart = 0;

      // Track contiguous horizontal top caps & cave ceiling runs on this row
      let capKind = 0; // 1=turf, 2=beach, 3=beachSub, 4=moss
      let capStart = 0;
      let ceilOn = false;
      let ceilStart = 0;

      const flushCap = (tx) => {
        if (!capKind) return;
        const rec = { x: capStart * S, y: ty * S, w: (tx - capStart) * S };
        if (capKind === 1) turfCaps.push(rec);
        else if (capKind === 2) beachCaps.push(rec);
        else if (capKind === 3) beachSubCaps.push(rec);
        else if (capKind === 4) mossCaps.push(rec);
        capKind = 0;
      };

      for (let tx = 0; tx <= cols; tx++) {
        const raw = tx < cols ? getTile(tx, ty) : TILE.AIR;
        const fillType = raw === TILE.AIR || raw === TILE.PAD ? 0 : raw;

        if (fillType !== runType) {
          if (runType !== 0) {
            runs.push({ type: runType, x0: runStart * S, x1: tx * S });
          }
          runType = fillType;
          runStart = tx;
        }

        let nextCap = 0;
        let nextCeil = false;

        if (tx < cols && raw !== TILE.AIR && raw !== TILE.PAD) {
          // Submerged tiles must not get bright turf/moss caps - they'd read as dry steps
          // poking through the pond instead of a pool floor.
          const underWater = world.getWater && world.getWater(tx, ty - 1) > 0;
          const aboveAir = getTile(tx, ty - 1) === TILE.AIR && !underWater;
          const belowAir = getTile(tx, ty + 1) === TILE.AIR;
          const leftAir = getTile(tx - 1, ty) === TILE.AIR;
          const rightAir = getTile(tx + 1, ty) === TILE.AIR;

          if (aboveAir) {
            if (raw === TILE.SURFACE_ROCK) nextCap = 1;
            else if (raw === TILE.BEACH) nextCap = ty >= seaTile ? 3 : 2;
            else if (raw === TILE.CAVE_FLOOR) nextCap = 4;
          }
          if (raw === TILE.CAVE_ROCK && belowAir) {
            nextCeil = true;
          }
          if (raw === TILE.SURFACE_ROCK) {
            if (leftAir) wallLeftSurf.push({ x: tx * S, y: ty * S });
            if (rightAir) wallRightSurf.push({ x: tx * S + S - 1.8, y: ty * S });
          } else if (raw === TILE.CAVE_ROCK) {
            if (leftAir) wallLeftCave.push({ x: tx * S, y: ty * S });
            if (rightAir) wallRightCave.push({ x: tx * S + S - 1.2, y: ty * S });
          }
        }

        if (nextCap !== capKind) {
          flushCap(tx);
          capKind = nextCap;
          capStart = tx;
        }
        if (nextCeil !== ceilOn) {
          if (ceilOn) {
            caveCeilRuns.push({ x: ceilStart * S, y: ty * S + S - 1.2, w: (tx - ceilStart) * S });
          }
          ceilOn = nextCeil;
          ceilStart = tx;
        }
      }
      rowRuns[ty] = runs;
    }

    // 1b. Collect contiguous beach regions with stepped tops and smoothed bottom bed curves
    const beachRegions = [];
    let curBeach = null;
    for (let tx = 0; tx <= cols; tx++) {
      let topTy = -1;
      let botTy = -1;
      if (tx < cols) {
        for (let ty = 0; ty < rows; ty++) {
          if (getTile(tx, ty) === TILE.BEACH) {
            if (topTy < 0) topTy = ty;
            botTy = ty;
          }
        }
      }
      if (topTy >= 0) {
        if (!curBeach) curBeach = { x0: tx * S, cols: [] };
        curBeach.cols.push({ x0: tx * S, x1: (tx + 1) * S, topY: topTy * S, botY: (botTy + 1) * S });
      } else if (curBeach) {
        beachRegions.push(curBeach);
        curBeach = null;
      }
    }
    for (const reg of beachRegions) {
      let bots = reg.cols.map((c) => c.botY);
      for (let pass = 0; pass < 3; pass++) {
        bots = bots.map((v, idx) => {
          const prev = idx > 0 ? bots[idx - 1] : v;
          const next = idx < bots.length - 1 ? bots[idx + 1] : v;
          return prev * 0.25 + v * 0.5 + next * 0.25;
        });
      }
      reg.cols.forEach((c, idx) => {
        c.smoothBotY = bots[idx];
      });
      reg.x1 = reg.cols[reg.cols.length - 1].x1;
    }

    // Smooth wavy sedimentary strata parameters (rendered as continuous vector curves clipped to rock)
    const STRATE_BAND_H = 18;
    const STRATE_FREQ = 0.015;
    const STRATE_PHASE = ((world.seed ?? 1) % 977) * 0.041;

    // Depth-graded striation tints: bands fade toward violet near the surface and deepen to
    // near-black sediment as the rock goes down, so caves read darker than cliff tops.
    const STRATE_STEPS = 9;
    const strateLightTints = [];
    const strateDarkTints = [];
    const strateSeamTints = [];
    for (let i = 0; i < STRATE_STEPS; i++) {
      const t = i / (STRATE_STEPS - 1);
      strateLightTints.push(`rgba(${theme.strataLightRgb}, ${(0.115 * (1 - 0.6 * t)).toFixed(3)})`);
      strateDarkTints.push(`rgba(${theme.strataDarkRgb}, ${(0.17 + 0.37 * t).toFixed(3)})`);
      strateSeamTints.push(`rgba(${theme.strataSeamRgb}, ${(0.125 * (1 - 0.7 * t)).toFixed(3)})`);
    }

    // 2. Precompute vertical rock grid segments every 3 columns (zero clip path needed!)
    const vertGridSegs = [];
    for (let tx = 0; tx < cols; tx += 3) {
      let inSolid = false;
      let segStart = 0;
      for (let ty = 24; ty <= rows; ty++) {
        const raw = ty < rows ? getTile(tx, ty) : TILE.AIR;
        const isRock = raw !== TILE.AIR && raw !== TILE.PAD && raw !== TILE.BEACH;
        if (isRock !== inSolid) {
          if (inSolid) {
            vertGridSegs.push({ x: tx * S, y0: segStart * S, y1: ty * S });
          }
          inSolid = isRock;
          segStart = ty;
        }
      }
    }

    // 3. Cache world-space terrain gradients ONCE per sector (zero per-frame gradient allocations!)
    const rockGrad = ctx.createLinearGradient(0, 20 * S, 0, rows * S);
    for (const [stop, col] of theme.rockGrad) rockGrad.addColorStop(stop, col);
    const surfGrad = rockGrad;
    const caveGrad = rockGrad;

    const floorGrad = ctx.createLinearGradient(0, 60 * S, 0, rows * S);
    floorGrad.addColorStop(0, theme.floorGrad[0]);
    floorGrad.addColorStop(1, theme.floorGrad[1]);

    const beachGrad = ctx.createLinearGradient(0, 38 * S, 0, 56 * S);
    for (const [stop, col] of theme.beachGrad) beachGrad.addColorStop(stop, col);

    // 3b. Precompute exact per-column final surface mask height (hugs every terrain step & pad, bridges sinkhole mouths horizontally!)
    const rawTopSolid = new Int32Array(cols);
    const isSinkholeCol = new Uint8Array(cols);
    for (let tx = 0; tx < cols; tx++) {
      let top = rows - 1;
      for (let ty = 0; ty < rows; ty++) {
        if (getTile(tx, ty) !== TILE.AIR) {
          top = ty;
          break;
        }
      }
      rawTopSolid[tx] = top;
      const origSurf = world.surfaceY ? (world.surfaceY[tx] ?? top) : top;
      if (top - origSurf > 7) {
        isSinkholeCol[tx] = 1;
      }
    }
    const surfaceMaskY = new Int32Array(cols);
    const dustMaskY = new Int32Array(cols);
    const sinkholeLips = [];
    let lipStart = -1;
    let lipYVal = 0;
    for (let tx = 0; tx <= cols; tx++) {
      const inSink = tx < cols && isSinkholeCol[tx];
      if (inSink) {
        let lCol = tx;
        while (lCol > 0 && isSinkholeCol[lCol]) lCol--;
        let rCol = tx;
        while (rCol < cols - 1 && isSinkholeCol[rCol]) rCol++;
        const ly = Math.max(rawTopSolid[lCol], rawTopSolid[rCol]);
        surfaceMaskY[tx] = ly;
        dustMaskY[tx] = ly;
        if (lipStart < 0) {
          lipStart = tx;
          lipYVal = ly;
        }
      } else {
        if (tx < cols) {
          surfaceMaskY[tx] = rawTopSolid[tx];
          let topWaterOrSolid = rawTopSolid[tx];
          if (world.getWater) {
            for (let ty = 0; ty < rawTopSolid[tx]; ty++) {
              if (world.getWater(tx, ty) > 0) {
                topWaterOrSolid = ty;
                break;
              }
            }
          }
          dustMaskY[tx] = Math.min(topWaterOrSolid, seaTile);
        }
        if (lipStart >= 0) {
          sinkholeLips.push({ x: lipStart * S, y: lipYVal * S, w: (tx - lipStart) * S });
          lipStart = -1;
        }
      }
    }

    this.terrainCache = {
      themeId: theme.id,
      surfaceMaskY,
      dustMaskY,
      sinkholeLips,
      rowRuns,
      beachRegions,
      turfCaps,
      beachCaps,
      beachSubCaps,
      mossCaps,
      wallLeftSurf,
      wallRightSurf,
      wallLeftCave,
      wallRightCave,
      caveCeilRuns,
      vertGridSegs,
      strateLightTints,
      strateDarkTints,
      strateSeamTints,
      strateSteps: STRATE_STEPS,
      strateBandH: STRATE_BAND_H,
      strateFreq: STRATE_FREQ,
      stratePhase: STRATE_PHASE,
      surfGrad,
      caveGrad,
      floorGrad,
      beachGrad,
      cols,
      rows
    };
  }

  // Render visible terrain LIVE in native high-DPI vector — razor-sharp at EVERY zoom & buttery smooth in Firefox!
  drawVectorTerrain(ctx, world, camX, camY, viewW, viewH, theme) {
    const cache = this.terrainCache;
    if (!cache) return;
    const S = TILE_SIZE;
    const {
      rows,
      rowRuns,
      beachRegions,
      turfCaps,
      beachCaps,
      beachSubCaps,
      mossCaps,
      wallLeftSurf,
      wallRightSurf,
      wallLeftCave,
      wallRightCave,
      caveCeilRuns,
      vertGridSegs,
      strateLightTints,
      strateDarkTints,
      strateSteps,
      strateBandH,
      strateFreq,
      stratePhase,
      surfGrad,
      caveGrad,
      floorGrad,
      beachGrad
    } = cache;

    const minTy = Math.max(0, Math.floor(camY / S) - 1);
    const maxTy = Math.min(rows - 1, Math.ceil((camY + viewH) / S) + 1);
    const minX = camX - 16;
    const maxX = camX + viewW + 16;
    const minY = camY - 18;
    const maxY = camY + viewH + 18;

    // 1. Solid rock horizontal runs (cached gradients) + build clip mask for smooth wavy strata
    const rockClipRects = [];
    for (let ty = minTy; ty <= maxTy; ty++) {
      const runs = rowRuns[ty];
      const py = ty * S;
      for (let i = 0; i < runs.length; i++) {
        const r = runs[i];
        if (r.x1 < minX || r.x0 > maxX) continue;
        const sx = Math.max(minX, r.x0);
        const ex = Math.min(maxX, r.x1);
        const rw = ex - sx;
        if (rw <= 0) continue;

        if (r.type === TILE.CAVE_FLOOR) ctx.fillStyle = floorGrad;
        else if (r.type === TILE.CAVE_CRYSTAL) ctx.fillStyle = '#5c1aa8';
        else ctx.fillStyle = surfGrad;

        ctx.fillRect(sx - 0.15, py - 0.15, rw + 0.3, S + 0.3);

        if (r.type === TILE.SURFACE_ROCK || r.type === TILE.CAVE_ROCK || r.type === TILE.BEACH) {
          rockClipRects.push(sx - 0.15, py - 0.15, rw + 0.3, S + 0.3);
        }
      }
    }

    // 1b. Smooth flowing sedimentary strata curves (World of Goo style), clipped to visible rock!
    if (rockClipRects.length > 0 && strateBandH) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < rockClipRects.length; i += 4) {
        ctx.rect(rockClipRects[i], rockClipRects[i + 1], rockClipRects[i + 2], rockClipRects[i + 3]);
      }
      ctx.clip();

      const waveY = (wx) =>
        Math.sin(wx * strateFreq + stratePhase) * 6.5 +
        Math.sin(wx * strateFreq * 2.4 + stratePhase * 1.7) * 2.6;
      const stepX = Math.max(10, Math.min(24, (maxX - minX) / 48));
      const xs = [];
      for (let x = minX; x < maxX; x += stepX) xs.push(x);
      xs.push(maxX);
      const waves = xs.map((x) => waveY(x));

      const kMin = Math.floor((minY - 14) / strateBandH);
      const kMax = Math.ceil((maxY + 14) / strateBandH);
      for (let k = kMin; k <= kMax; k++) {
        const mod = ((k % 3) + 3) % 3;
        if (mod === 0) continue;
        const y0 = k * strateBandH;
        const y1 = (k + 1) * strateBandH;
        const depthRaw = Math.min(1, Math.max(0, (y0 / S - 42) / Math.max(1, rows - 52)));
        const di = Math.min(strateSteps - 1, Math.round(Math.pow(depthRaw, 0.62) * (strateSteps - 1)));
        ctx.fillStyle = mod === 1 ? strateLightTints[di] : strateDarkTints[di];
        ctx.beginPath();
        ctx.moveTo(xs[0], y0 - waves[0]);
        for (let j = 1; j < xs.length; j++) {
          ctx.lineTo(xs[j], y0 - waves[j]);
        }
        for (let j = xs.length - 1; j >= 0; j--) {
          ctx.lineTo(xs[j], y1 - waves[j]);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 1c. Beach sand with stepped top and smooth curved bottom bed
    if (beachRegions && beachRegions.length > 0) {
      ctx.fillStyle = beachGrad;
      for (const reg of beachRegions) {
        if (reg.x1 < minX || reg.x0 > maxX) continue;
        const colsList = reg.cols;
        if (!colsList.length) continue;
        ctx.beginPath();
        ctx.moveTo(colsList[0].x0, colsList[0].topY);
        for (let i = 0; i < colsList.length; i++) {
          const c = colsList[i];
          ctx.lineTo(c.x0, c.topY);
          ctx.lineTo(c.x1, c.topY);
        }
        const last = colsList[colsList.length - 1];
        ctx.lineTo(last.x1, last.smoothBotY);
        for (let i = colsList.length - 1; i >= 1; i--) {
          const cur = colsList[i];
          const prev = colsList[i - 1];
          const midX = (cur.x0 + cur.x1) * 0.5;
          const prevMidX = (prev.x0 + prev.x1) * 0.5;
          const cpX = cur.x0;
          const cpY = (cur.smoothBotY + prev.smoothBotY) * 0.5;
          if (i === colsList.length - 1) ctx.lineTo(midX, cur.smoothBotY);
          ctx.quadraticCurveTo(cpX, cpY, prevMidX, prev.smoothBotY);
        }
        ctx.lineTo(colsList[0].x0, colsList[0].smoothBotY);
        ctx.closePath();
        ctx.fill();
      }
    }

    // 2. Batched Vertical Edge Rim Highlights
    ctx.fillStyle = theme.wallLeftSurf;
    for (let i = 0; i < wallLeftSurf.length; i++) {
      const e = wallLeftSurf[i];
      if (e.x < minX || e.x > maxX || e.y < minY || e.y > maxY) continue;
      ctx.fillRect(e.x, e.y, 2.0, S);
    }
    ctx.fillStyle = theme.wallRightSurf;
    for (let i = 0; i < wallRightSurf.length; i++) {
      const e = wallRightSurf[i];
      if (e.x < minX || e.x > maxX || e.y < minY || e.y > maxY) continue;
      ctx.fillRect(e.x, e.y, 1.8, S);
    }
    ctx.fillStyle = theme.wallLeftCave;
    for (let i = 0; i < wallLeftCave.length; i++) {
      const e = wallLeftCave[i];
      if (e.x < minX || e.x > maxX || e.y < minY || e.y > maxY) continue;
      ctx.fillRect(e.x, e.y, 1.2, S);
    }
    ctx.fillStyle = theme.wallRightCave;
    for (let i = 0; i < wallRightCave.length; i++) {
      const e = wallRightCave[i];
      if (e.x < minX || e.x > maxX || e.y < minY || e.y > maxY) continue;
      ctx.fillRect(e.x, e.y, 1.2, S);
    }
    ctx.fillStyle = theme.caveCeil;
    for (let i = 0; i < caveCeilRuns.length; i++) {
      const c = caveCeilRuns[i];
      if (c.x + c.w < minX || c.x > maxX || c.y < minY || c.y > maxY) continue;
      ctx.fillRect(c.x, c.y, c.w, 1.2);
    }

    // 4. Merged Horizontal Top Turf, Beach & Cave Moss Caps (layered flat vector — crisp & zero per-tile gradients!)
    for (let i = 0; i < turfCaps.length; i++) {
      const c = turfCaps[i];
      if (c.x + c.w < minX || c.x > maxX || c.y < minY || c.y > maxY) continue;
      ctx.fillStyle = theme.turfCap.shadow;
      ctx.fillRect(c.x - 0.5, c.y + 2.5, c.w + 1, 2.4);
      ctx.fillStyle = theme.turfCap.deep;
      ctx.fillRect(c.x - 0.6, c.y + 1.5, c.w + 1.2, 2.2);
      ctx.fillStyle = theme.turfCap.mid;
      ctx.fillRect(c.x - 0.6, c.y - 0.6, c.w + 1.2, 2.5);
      ctx.fillStyle = theme.turfCap.hi;
      ctx.fillRect(c.x, c.y - 0.8, c.w, 1.0);
    }
    for (let i = 0; i < beachCaps.length; i++) {
      const c = beachCaps[i];
      if (c.x + c.w < minX || c.x > maxX || c.y < minY || c.y > maxY) continue;
      ctx.fillStyle = theme.beachCap.mid;
      ctx.fillRect(c.x - 0.4, c.y + 0.8, c.w + 0.8, 2.0);
      ctx.fillStyle = theme.beachCap.hi;
      ctx.fillRect(c.x - 0.4, c.y - 0.6, c.w + 0.8, 1.5);
    }
    for (let i = 0; i < beachSubCaps.length; i++) {
      const c = beachSubCaps[i];
      if (c.x + c.w < minX || c.x > maxX || c.y < minY || c.y > maxY) continue;
      ctx.fillStyle = theme.beachSubCap.mid;
      ctx.fillRect(c.x - 0.4, c.y + 0.8, c.w + 0.8, 2.0);
      ctx.fillStyle = theme.beachSubCap.hi;
      ctx.fillRect(c.x - 0.4, c.y - 0.6, c.w + 0.8, 1.5);
    }
    for (let i = 0; i < mossCaps.length; i++) {
      const c = mossCaps[i];
      if (c.x + c.w < minX || c.x > maxX || c.y < minY || c.y > maxY) continue;
      ctx.fillStyle = theme.mossCap.deep;
      ctx.fillRect(c.x - 0.5, c.y + 1.4, c.w + 1.0, 2.0);
      ctx.fillStyle = theme.mossCap.mid;
      ctx.fillRect(c.x - 0.5, c.y - 0.6, c.w + 1.0, 2.2);
      ctx.fillStyle = theme.mossCap.hi;
      ctx.fillRect(c.x, c.y - 0.7, c.w, 0.9);
    }

    // 5. Sleek Cyber-Chrome Landing Pads drawn LIVE in pure native vector (zero blur at any zoom!)
    for (const pad of world.pads) {
      if (pad.rightPx < minX - 8 || pad.leftPx > maxX + 8 || pad.y < minY - 12 || pad.y > maxY + 12) continue;
      const px = pad.leftPx;
      const py = pad.y;
      const pw = pad.widthPx;

      ctx.fillStyle = '#130829';
      ctx.fillRect(px - 1, py + 1, pw + 2, 7.2);

      ctx.fillStyle = '#765aa8';
      ctx.fillRect(px - 1.5, py - 0.5, pw + 3, 4.8);
      ctx.fillStyle = '#e8dbff';
      ctx.fillRect(px - 1.5, py - 0.5, pw + 3, 1.6);

      ctx.fillStyle = pad.isBase ? '#00ffaa' : '#00f5ff';
      ctx.fillRect(px, py - 0.6, pw, 1.1);

      ctx.fillStyle = '#14082b';
      ctx.fillRect(px + 1, py + 4.2, pw - 2, 2.4);
      ctx.fillStyle = '#ff2e97';
      for (let sx = px + 2; sx < px + pw - 3; sx += 7) {
        ctx.fillRect(sx, py + 4.4, 3.5, 2.0);
      }
    }
  }

  render(state) {
    const ctx = this.ctx;
    const { cssW, cssH, dpr, vw, vh, pixelScale } = this;
    const { world, lander, camera, particles, time, activeMission, runStats } = state;

    const theme = getWorldTheme(state.worldThemeId);
    if (world && (!this.terrainCache || this.terrainCache.themeId !== theme.id)) {
      this.bakeWorldTerrain(world, theme.id);
    }

    const zoom = camera.zoom || 1.0;
    const viewW = vw / zoom;
    const viewH = vh / zoom;
    const camX = camera.x - viewW / 2;
    const camY = camera.y - viewH / 2;

    const surfaceLinePx = (world?.seaLevelPx || 52 * TILE_SIZE) + 4 * TILE_SIZE;
    const caveBlend = Math.max(0, Math.min(1, (camera.y - surfaceLinePx) / 150));

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.imageSmoothingEnabled = true;

    // 1. Iconic Synthwave Sunset Sky, Starfield, Sliced Sun, Grid & Rim-Lit Mountains
    this.drawBackground(ctx, cssW, cssH, camera.x, camera.y, caveBlend, time, world, theme);

    // --- WORLD-SPACE HIGH-DPI VECTOR PASS ---
    ctx.save();
    const worldToCss = pixelScale * zoom;
    ctx.scale(worldToCss, worldToCss);
    ctx.translate(-camX, -camY);

    // 1b. Masked Underground Cavern Parallax Backdrop (replaces sky behind sinkholes & caves!)
    if (this.terrainCache?.surfaceMaskY && camY + viewH > 24 * TILE_SIZE) {
      this.drawUndergroundParallax(ctx, cssW, cssH, world, camX, camY, viewW, viewH, worldToCss, time, theme);
    }

    if (camY + viewH > 28 * TILE_SIZE) {
      this.drawSkylightBeams(ctx, world, camX, camY, viewW, viewH, time);
    }

    // Infinite Shimmering Synthwave Ocean & Algorithmic Ponds (deep water base pass)
    this.drawInfiniteOcean(ctx, world, camX, camY, viewW, viewH, time, false, theme);
    if (state.castawayIsland) {
      this.drawCastawayIsland(ctx, state.castawayIsland, time);
    }
    if (world.oceanEasterEgg) {
      this.drawOceanEasterEgg(ctx, world, world.oceanEasterEgg, camX, camY, viewW, viewH, time);
    }
    this.drawPonds(ctx, world, camX, camY, viewW, viewH, time, false);

    // Crystal outcrop bloom, half-buried Statue of Liberty & squirming pad tentacles sit under terrain
    this.drawPropGlows(ctx, world, camX, camY, viewW, viewH, time);
    for (const p of world.props) {
      if (p.type !== 'statue_liberty') continue;
      if (p.x < camX - 48 || p.x > camX + viewW + 48 || p.y < camY - 48 || p.y > camY + viewH + 48) continue;
      this.sprites.drawProp(ctx, p, time, theme);
    }
    if (state.padTentacles && state.padTentacles.length > 0) {
      this.drawPadTentacles(ctx, state.padTentacles, time);
    }

    // Live Native-DPI Vector Terrain & Landing Pads (infinitely sharp at any zoom!)
    this.drawVectorTerrain(ctx, world, camX, camY, viewW, viewH, theme);

    // Cascading Synthwave Waterfalls pouring down cliffs & cave walls!
    this.drawWaterfalls(ctx, world, camX, camY, viewW, viewH, time);

    this.drawProps(ctx, world, camX, camY, viewW, viewH, time, theme);
    if (state.oreNodes && state.oreNodes.length > 0) {
      this.drawOreNodes(ctx, state.oreNodes, time);
    }
    if (state.alienPods && state.alienPods.length > 0) {
      this.drawAlienPods(ctx, state.alienPods, time);
    }
    this.drawPads(ctx, world, camX, camY, viewW, viewH, time, activeMission, state.activeEvent);
    if (state.worldObjects && state.worldObjects.length > 0) {
      this.drawWorldObjects(ctx, state, camX, camY, viewW, viewH, time);
    }
    this.drawHarvestBeams(ctx, state.harvestBeams, time);
    if (state.defenseBeams && state.defenseBeams.length > 0) {
      this.drawHarvestBeams(ctx, state.defenseBeams, time);
    }
    if (state.alienBolts && state.alienBolts.length > 0) {
      this.drawAlienBolts(ctx, state.alienBolts);
    }
    this.drawCollectibles(ctx, world, camX, camY, viewW, viewH, time);
    this.drawParticles(ctx, particles, world);
    if (state.meteors && state.meteors.length > 0) {
      this.drawMeteors(ctx, state.meteors);
    }
    if (state.lightningBolts && state.lightningBolts.length > 0) {
      this.drawLightningBolts(ctx, state.lightningBolts);
    }

    if (state.activeEvent?.type === 'reality_fracture') {
      this.drawRealityFracturePortal(ctx, state.activeEvent, time);
    }

    if (!lander.crashed) {
      this.drawHangingCargo(ctx, state, time);
      this.drawLander(ctx, lander, time, activeMission);
      if (state.reentryIntensity > 0.02) {
        this.drawReentryEffect(ctx, lander, state.reentryIntensity, time);
      }
    }
    if (state.launchedSatellite) {
      this.drawLaunchedSatellite(ctx, state.launchedSatellite, time);
    }

    // Translucent ocean & pond surface shimmer + neon wave crests over submerged lander!
    this.drawInfiniteOcean(ctx, world, camX, camY, viewW, viewH, time, true, theme);
    this.drawPonds(ctx, world, camX, camY, viewW, viewH, time, true);

    // Surface Dust Storm atmospheric haze & blowing sand (strictly above terrain surface!)
    if (state.activeEvent?.type === 'dust_storm' && (state.activeEvent.intensity || 0) > 0.01) {
      this.drawDustStorm(ctx, world, lander, camX, camY, viewW, viewH, state.activeEvent, time, runStats);
    }

    ctx.restore();

    const caveDarkActive = !state.debugNoCaveDarkness && camY + viewH > 24 * TILE_SIZE;
    if (caveDarkActive) {
      this.drawCaveLighting(ctx, cssW, cssH, lander, camX, camY, viewW, viewH, worldToCss, surfaceLinePx, runStats, world, time, state);
    }

    // Emissive world-space pass AFTER cave darkness: popups, glowing ore clusters, atomic mushroom clouds & glowing lasers!
    const hasBeams = (state.harvestBeams && state.harvestBeams.length > 0) || (state.defenseBeams && state.defenseBeams.length > 0);
    const hasOreNodes = state.oreNodes && state.oreNodes.some((o) => !o.mined);
    const hasAtomicBlasts = state.atomicBlasts && state.atomicBlasts.length > 0;
    if ((state.popups && state.popups.length > 0) || (caveDarkActive && (hasBeams || hasOreNodes)) || hasAtomicBlasts) {
      ctx.save();
      ctx.scale(worldToCss, worldToCss);
      ctx.translate(-camX, -camY);
      if (caveDarkActive) {
        if (hasOreNodes) this.drawOreNodes(ctx, state.oreNodes, time);
        if (state.harvestBeams?.length) this.drawHarvestBeams(ctx, state.harvestBeams, time);
        if (state.defenseBeams?.length) this.drawHarvestBeams(ctx, state.defenseBeams, time);
      }
      if (hasAtomicBlasts) {
        this.drawAtomicBlasts(ctx, state.atomicBlasts, time);
      }
      if (state.popups && state.popups.length > 0) {
        this.drawPopups(ctx, state.popups);
      }
      ctx.restore();
    }

    // Full-screen chromatic rift flash during Reality Fracture portal transition
    if (state.activeEvent?.type === 'reality_fracture' && state.activeEvent.flashAlpha > 0.01) {
      const a = Math.min(1, state.activeEvent.flashAlpha);
      const fg = ctx.createRadialGradient(cssW * 0.5, cssH * 0.5, 10, cssW * 0.5, cssH * 0.5, Math.max(cssW, cssH) * 0.72);
      fg.addColorStop(0, `rgba(245, 255, 235, ${(a * 0.98).toFixed(3)})`);
      fg.addColorStop(0.55, `rgba(163, 255, 71, ${(a * 0.65).toFixed(3)})`);
      fg.addColorStop(1, `rgba(180, 30, 220, ${(a * 0.85).toFixed(3)})`);
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, cssW, cssH);
    }

    // Blinding screen-space atomic flash on warhead detonation
    if (hasAtomicBlasts) {
      this.drawAtomicFlash(ctx, cssW, cssH, state.atomicBlasts, camX, camY, worldToCss);
    }

    if (state.mode === 'playing') {
      this.drawVectorHUD(ctx, cssW, cssH, state, camX, camY, worldToCss);
    }

    ctx.restore();
  }

  drawBackground(ctx, w, h, camX, camY, caveBlend, time, world, theme = getWorldTheme('verdant')) {
    // Smooth sky transition into deep starry space as altitude increases (infinite sky!)
    const spaceBlend = Math.max(0, Math.min(1, (120 - camY) / 520));

    // Deep Space / Cavern Base Backdrop
    const baseBg = ctx.createLinearGradient(0, 0, 0, h);
    if (caveBlend < 0.5 && spaceBlend > 0.01) {
      baseBg.addColorStop(0, theme.spaceBg[0]);
      baseBg.addColorStop(0.6, theme.spaceBg[1]);
      baseBg.addColorStop(1, theme.spaceBg[2]);
    } else {
      baseBg.addColorStop(0, theme.caveBg[0]);
      baseBg.addColorStop(1, theme.caveBg[1]);
    }
    ctx.fillStyle = baseBg;
    ctx.fillRect(0, 0, w, h);

    if (caveBlend < 0.99) {
      const surfaceAlpha = 1 - caveBlend;
      const skyAlpha = surfaceAlpha * (1 - spaceBlend);

      // 1. Sky Gradient (transitions smoothly into dark starry space as you climb!)
      if (skyAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = skyAlpha;
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        for (const [stop, col] of theme.skyStops) sky.addColorStop(stop, col);
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }

      // 2. Infinite Full-Height Parallax Starfield
      ctx.save();
      ctx.globalAlpha = surfaceAlpha;
      const starCount = 140;
      for (let i = 0; i < starCount; i++) {
        const isDeepStar = i >= 50;
        const speed = i % 3 === 0 ? 0.09 : i % 3 === 1 ? 0.05 : 0.025;
        const sx = (((i * 97.3 - camX * speed) % w) + w) % w;
        const baseY = hash2d(i, isDeepStar ? 19 : 7) * h;
        const sy = (((baseY - camY * speed * 1.15) % h) + h) % h;
        const tw = 0.5 + Math.sin(time * (1.8 + (i % 4) * 0.45) + i * 1.9) * 0.48;
        const verticalFade = isDeepStar
          ? Math.min(1, spaceBlend * 1.45)
          : Math.max(spaceBlend, 1 - (sy / Math.max(1, h)) * 0.65);
        const alpha = verticalFade * (isDeepStar ? 0.92 : 0.72 + spaceBlend * 0.28) * tw;
        if (alpha <= 0.04) continue;
        ctx.fillStyle =
          i % 7 === 0
            ? `rgba(${theme.starColors[0]}, ${alpha.toFixed(2)})`
            : i % 11 === 0
              ? `rgba(${theme.starColors[1]}, ${alpha.toFixed(2)})`
              : `rgba(${theme.starColors[2]}, ${alpha.toFixed(2)})`;
        const r = i % 9 === 0 ? 2.1 : i % 4 === 0 ? 1.5 : 1.05;
        ctx.fillRect(sx - r * 0.5, sy - r * 0.5, r, r);
      }

      // 3. Sliced Synthwave Sun OR Alien Ringed Planet
      const sunX = Math.max(w * 0.25, Math.min(w * 0.85, w * 0.56 - (camX - 760) * 0.018));
      const sunY = h * 0.28 - (camY - 270) * 0.16;
      const sunR = Math.min(w, h) * 0.21;

      if (sunY - sunR * 2.4 < h) {
        const halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.65, sunX, sunY, sunR * 2.4);
        halo.addColorStop(0, theme.sunHalo[0]);
        halo.addColorStop(0.5, theme.sunHalo[1]);
        halo.addColorStop(1, theme.sunHalo[2]);
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(sunX, sunY, sunR * 2.4, 0, Math.PI * 2);
        ctx.fill();

        if (theme.celestialKind === 'ringed_planet') {
          // Back half of planetary ring
          ctx.save();
          ctx.translate(sunX, sunY);
          ctx.rotate(-0.26);
          ctx.strokeStyle = theme.planetRingInner;
          ctx.lineWidth = Math.max(2, sunR * 0.11);
          ctx.beginPath();
          ctx.ellipse(0, 0, sunR * 1.65, sunR * 0.38, 0, Math.PI, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        ctx.beginPath();
        ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
        ctx.clip();

        const sunGrad = ctx.createLinearGradient(sunX, sunY - sunR, sunX, sunY + sunR);
        for (const [stop, col] of theme.sunGrad) sunGrad.addColorStop(stop, col);
        ctx.fillStyle = sunGrad;
        ctx.fillRect(sunX - sunR, sunY - sunR, sunR * 2, sunR * 2);

        if (theme.celestialKind === 'ringed_planet') {
          // Alien atmospheric cloud bands
          ctx.fillStyle = 'rgba(10, 30, 40, 0.35)';
          for (const bf of [-0.45, -0.1, 0.28, 0.6]) {
            ctx.fillRect(sunX - sunR - 2, sunY + sunR * bf, sunR * 2 + 4, Math.max(2, sunR * 0.08));
          }
        } else if (theme.celestialKind === 'eclipse_sun') {
          // Blazing volcanic eclipse: dark charcoal occulting disc inside fiery corona
          ctx.fillStyle = '#120406';
          ctx.beginPath();
          ctx.arc(sunX, sunY, sunR * 0.84, 0, Math.PI * 2);
          ctx.fill();
        } else if (theme.celestialKind === 'twin_moons') {
          // Frosted ice craters on primary moon
          ctx.fillStyle = 'rgba(14, 77, 122, 0.24)';
          ctx.beginPath();
          ctx.arc(sunX - sunR * 0.28, sunY - sunR * 0.22, sunR * 0.18, 0, Math.PI * 2);
          ctx.arc(sunX + sunR * 0.32, sunY + sunR * 0.18, sunR * 0.14, 0, Math.PI * 2);
          ctx.fill();
        } else if (theme.celestialKind === 'astrolabe_sun') {
          // Concentric golden astrolabe arcs inside the sun
          ctx.strokeStyle = 'rgba(120, 53, 15, 0.45)';
          ctx.lineWidth = Math.max(1.5, sunR * 0.035);
          ctx.beginPath();
          ctx.arc(sunX, sunY, sunR * 0.65, 0, Math.PI * 2);
          ctx.arc(sunX, sunY, sunR * 0.35, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = theme.sunSlice;
          const slices = [0.06, 0.22, 0.38, 0.53, 0.67, 0.80];
          slices.forEach((frac, idx) => {
            const sy = sunY + sunR * frac;
            const sh = Math.max(2, sunR * (0.025 + idx * 0.015));
            ctx.fillRect(sunX - sunR - 2, sy, sunR * 2 + 4, sh);
          });
        }
        ctx.restore();

        if (theme.celestialKind === 'twin_moons') {
          // Companion smaller ice moon
          const m2x = sunX + sunR * 1.38;
          const m2y = sunY - sunR * 0.42;
          const m2r = sunR * 0.34;
          const m2g = ctx.createRadialGradient(m2x - m2r * 0.3, m2y - m2r * 0.3, m2r * 0.1, m2x, m2y, m2r);
          m2g.addColorStop(0, '#ffffff');
          m2g.addColorStop(0.6, '#7dd3fc');
          m2g.addColorStop(1, '#0369a1');
          ctx.fillStyle = m2g;
          ctx.beginPath();
          ctx.arc(m2x, m2y, m2r, 0, Math.PI * 2);
          ctx.fill();
        } else if (theme.celestialKind === 'astrolabe_sun') {
          // Outer golden astrolabe ring
          ctx.save();
          ctx.translate(sunX, sunY);
          ctx.rotate(time * 0.08);
          ctx.strokeStyle = 'rgba(254, 240, 138, 0.52)';
          ctx.lineWidth = Math.max(1.8, sunR * 0.03);
          ctx.beginPath();
          ctx.arc(0, 0, sunR * 1.24, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        if (theme.celestialKind === 'ringed_planet') {
          // Front half of planetary ring
          ctx.save();
          ctx.translate(sunX, sunY);
          ctx.rotate(-0.26);
          ctx.strokeStyle = theme.planetRing;
          ctx.lineWidth = Math.max(2.5, sunR * 0.13);
          ctx.beginPath();
          ctx.ellipse(0, 0, sunR * 1.65, sunR * 0.38, 0, 0, Math.PI);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 3b. Background Sky Easter Egg gliding behind the cloud layer!
      if (world?.skyEasterEgg) {
        this.drawSkyEasterEgg(ctx, w, h, camX, camY, time, world.skyEasterEgg);
      }

      // 4. Clouds
      const cloudDrift = time * 11;
      for (let i = 0; i < 5; i++) {
        const span = w + 340;
        const cx = (((i * 255 + cloudDrift - camX * 0.22) % span) + span) % span - 170;
        const cy = h * (0.14 + (i % 3) * 0.12) - (camY - 270) * 0.32;
        if (cy > h + 60 || cy < -60) continue;
        const s = Math.min(w, h) * (0.0013 + (i % 3) * 0.0003);
        this.drawSynthCloud(ctx, cx, cy, Math.max(0.55, s * 1.1), theme);
      }

      // 5. Far Jagged Mountain Peaks
      const farY = h * 0.67 - (camY - 270) * 0.38;
      if (farY - 150 < h) {
        ctx.beginPath();
        ctx.moveTo(0, h);
        const farPts = [];
        for (let x = 0; x <= w + 28; x += 28) {
          const wx = x * 0.45 + camX * 0.2;
          const peak = 52 + Math.abs(Math.sin(wx * 0.014)) * 68 + Math.abs(Math.cos(wx * 0.026)) * 26;
          const py = farY - peak;
          farPts.push([x, py]);
          ctx.lineTo(x, py);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        const farGrad = ctx.createLinearGradient(0, farY - 140, 0, Math.max(farY, h));
        farGrad.addColorStop(0, theme.farMtnGrad[0]);
        farGrad.addColorStop(1, theme.farMtnGrad[1]);
        ctx.fillStyle = farGrad;
        ctx.fill();

        ctx.strokeStyle = theme.farMtnRim;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        farPts.forEach(([x, py], idx) => (idx === 0 ? ctx.moveTo(x, py) : ctx.lineTo(x, py)));
        ctx.stroke();
      }

      // 6. Midground Mesas with Rim Glow + Horizon Grid
      const midY = h * 0.79 - (camY - 270) * 0.56;
      if (midY - 90 < h) {
        ctx.beginPath();
        ctx.moveTo(0, h);
        const midPts = [];
        for (let x = 0; x <= w + 20; x += 20) {
          const wx = x * 0.5 + camX * 0.4;
          const hill = 30 + Math.sin(wx * 0.015) * 28 + Math.cos(wx * 0.032) * 14;
          const py = midY - hill;
          midPts.push([x, py]);
          ctx.lineTo(x, py);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        const midGrad = ctx.createLinearGradient(0, midY - 90, 0, Math.max(midY, h));
        midGrad.addColorStop(0, theme.midMesaGrad[0]);
        midGrad.addColorStop(1, theme.midMesaGrad[1]);
        ctx.fillStyle = midGrad;
        ctx.fill();

        ctx.strokeStyle = theme.midMesaRim;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        midPts.forEach(([x, py], idx) => (idx === 0 ? ctx.moveTo(x, py) : ctx.lineTo(x, py)));
        ctx.stroke();

        ctx.save();
        ctx.beginPath();
        midPts.forEach(([x, py], idx) => (idx === 0 ? ctx.moveTo(x, py) : ctx.lineTo(x, py)));
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        ctx.clip();
        ctx.strokeStyle = theme.midMesaGrid;
        ctx.lineWidth = 1;
        for (let gy = midY - 20; gy < h; gy += 18) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(w, gy);
          ctx.stroke();
        }
        const vanishX = w * 0.5;
        const vanishY = midY - 80;
        const gridStep = w * 0.12;
        const gridShift = (((camX * 0.35) % gridStep) + gridStep) % gridStep;
        for (let i = -9; i <= 9; i++) {
          const bx = vanishX + i * gridStep - gridShift;
          ctx.beginPath();
          ctx.moveTo(vanishX, vanishY);
          ctx.lineTo(bx, h + 20);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.restore();
    }

    // Deep Cavern Parallax Silhouettes & Neon Bokeh
    if (caveBlend > 0.05) {
      ctx.save();
      ctx.globalAlpha = caveBlend;
      ctx.fillStyle = '#12072b';
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w + 28; x += 28) {
        const wx = x * 0.45 + camX * 0.3;
        const ridge = 45 + Math.sin(wx * 0.02) * 35 + Math.cos(wx * 0.05) * 16;
        ctx.lineTo(x, h - ridge);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();

      for (let i = 0; i < 18; i++) {
        const bx = (((i * 137 - camX * 0.25) % w) + w) % w;
        const by = (((i * 93 - camY * 0.25) % h) + h) % h;
        const r = 1.8 + (i % 3) * 1.2;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(0, 245, 255, 0.22)' : 'rgba(255, 46, 151, 0.20)';
        ctx.beginPath();
        ctx.arc(bx, by, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Neon wind streaks (only in lower atmosphere, fade out cleanly as you climb into space!)
    if (caveBlend < 0.4 && spaceBlend < 0.7 && Math.abs(world.surfaceWind) > 5) {
      ctx.save();
      ctx.globalAlpha = (1 - caveBlend) * (1 - spaceBlend / 0.7) * 0.28;
      ctx.strokeStyle = '#ff94d4';
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const span = w + 160;
        const wx = (((time * world.surfaceWind * 11 + i * 185) % span) + span) % span - 80;
        const wy = h * (0.14 + (i * 0.12) % 0.65);
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.quadraticCurveTo(wx + 24, wy - 3, wx + 48, wy);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawSynthCloud(ctx, x, y, scale, theme = getWorldTheme('verdant')) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    ctx.fillStyle = theme.cloudRim;
    ctx.beginPath();
    ctx.roundRect(-50, 7, 100, 16, 8);
    ctx.fill();

    const cg = ctx.createLinearGradient(0, -24, 0, 20);
    for (const [stop, col] of theme.cloudGrad) cg.addColorStop(stop, col);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(-26, 4, 18, 0, Math.PI * 2);
    ctx.arc(-4, -6, 25, 0, Math.PI * 2);
    ctx.arc(24, 2, 20, 0, Math.PI * 2);
    ctx.roundRect(-48, 2, 96, 18, 9);
    ctx.fill();

    ctx.restore();
  }

  drawOceanLife(ctx, world, leftX, rightX, leftShoreX, rightShoreX, leftOuterY, rightOuterY, seaY, time) {
    const seed = world.seed || 1;
    const hash = (n) => {
      const s = Math.sin(n * 12.9898 + seed * 0.137) * 43758.5453;
      return s - Math.floor(s);
    };
    const getBedY = (wx) => {
      if (wx < 0) return leftOuterY;
      if (wx >= world.widthPx) return rightOuterY;
      const tx = Math.max(0, Math.min(world.cols - 1, Math.floor(wx / TILE_SIZE)));
      return (world.surfaceY[tx] || 63) * TILE_SIZE;
    };

    const drawSpanLife = (xStart, xEnd) => {
      if (xEnd <= xStart) return;

      // 1. Seaweed & Coral rooted along the seabed
      const step = 18;
      const firstSlot = Math.floor(xStart / step) * step;
      for (let wx = firstSlot; wx <= xEnd; wx += step) {
        const h = hash(wx * 0.37);
        const cx = wx + (hash(wx * 0.91) - 0.5) * 10;
        const bedY = getBedY(cx);
        if (bedY <= seaY + 7) continue;

        if (h < 0.36) {
          // Swaying synth-emerald seaweed blades
          const blades = h < 0.18 ? 3 : 2;
          for (let b = 0; b < blades; b++) {
            const bx = cx + (b - (blades - 1) * 0.5) * 2.6;
            const bh = 10 + hash(wx + b * 7) * Math.min(16, bedY - seaY - 5);
            const sway = Math.sin(time * 2.1 + bx * 0.12 + b) * 3.2;
            ctx.strokeStyle = b % 2 === 0 ? '#00d9a6' : '#0b9e8a';
            ctx.lineWidth = 1.5;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(bx, bedY + 0.5);
            ctx.quadraticCurveTo(bx + sway * 0.4, bedY - bh * 0.55, bx + sway, bedY - bh);
            ctx.stroke();
          }
        } else if (h < 0.66) {
          // Neon coral clusters (branching staghorn or glowing tubes)
          const coralCols = ['#ff42b3', '#ff7a59', '#00f5ff', '#b45cff'];
          const col = coralCols[Math.floor(hash(wx * 1.7) * coralCols.length)];
          const ch = 6 + hash(wx * 2.3) * 7;
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(cx, bedY + 0.5);
          ctx.lineTo(cx, bedY - ch);
          ctx.moveTo(cx, bedY - ch * 0.45);
          ctx.lineTo(cx - 3.2, bedY - ch * 0.85);
          ctx.moveTo(cx, bedY - ch * 0.6);
          ctx.lineTo(cx + 3.4, bedY - ch * 0.95);
          ctx.stroke();
        }
      }

      // 2. Swimming fish & tiny schools
      const fStep = 48;
      const firstFish = Math.floor(xStart / fStep) * fStep;
      const fishCols = ['#ffcf54', '#00f5ff', '#ff59a3', '#7dffdf'];
      for (let wx = firstFish; wx <= xEnd; wx += fStep) {
        const fh = hash(wx * 0.53 + 99);
        if (fh > 0.72) continue;
        const bedY = getBedY(wx);
        if (bedY <= seaY + 14) continue;

        const speed = 0.35 + fh * 0.45;
        const phase = fh * 25;
        const fx = wx + Math.sin(time * speed + phase) * 20;
        const fBed = getBedY(fx);
        if (fBed <= seaY + 12) continue;
        const dir = Math.cos(time * speed + phase) >= 0 ? 1 : -1;
        const fy = seaY + 8 + hash(wx * 1.3) * (fBed - seaY - 13) + Math.sin(time * 2.4 + phase) * 1.6;
        const col = fishCols[Math.floor(hash(wx * 2.9) * fishCols.length)];

        ctx.save();
        ctx.translate(fx, fy);
        ctx.scale(dir, 1);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(0, 0, 2.8, 1.3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-2.4, 0);
        ctx.lineTo(-4.4, -1.4);
        ctx.lineTo(-4.4, 1.4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    };

    drawSpanLife(leftX, Math.min(rightX, leftShoreX));
    drawSpanLife(Math.max(leftX, rightShoreX), rightX);
  }

  drawInfiniteOcean(ctx, world, camX, camY, viewW, viewH, time, isSurfaceGlaze, theme = getWorldTheme('verdant')) {
    const seaY = world.seaLevelPx;
    if (seaY > camY + viewH + 40) return;

    const leftX = camX - 40;
    const rightX = camX + viewW + 40;
    const bottomY = Math.max(seaY + 260, camY + viewH + 80);
    const depth = bottomY - seaY;

    // Exact shoreline tile matches worldGen.js (world.shorelineDist)
    const shoreDist = world.shorelineDist || 30;
    const leftShoreX = shoreDist * TILE_SIZE;
    const rightShoreX = world.widthPx - shoreDist * TILE_SIZE;
    // Exact outer seabed top matches surfaceY[0] / surfaceY[cols - 1]
    const leftOuterY = (world.surfaceY[0] || 63) * TILE_SIZE;
    const rightOuterY = (world.surfaceY[world.cols - 1] || 63) * TILE_SIZE;

    ctx.save();
    if (!isSurfaceGlaze) {
      const og = ctx.createLinearGradient(0, seaY, 0, seaY + 180);
      for (const [stop, col] of theme.oceanGrad) og.addColorStop(stop, col);

      const drawDeepSpan = (x0, x1) => {
        if (x1 <= leftX || x0 >= rightX) return;
        const sx = Math.max(leftX, x0);
        const ex = Math.min(rightX, x1);
        ctx.fillStyle = og;
        ctx.fillRect(sx, seaY, ex - sx, depth);

        ctx.strokeStyle = theme.oceanPerspectiveLine;
        ctx.lineWidth = 0.7;
        for (let i = 1; i <= 7; i++) {
          const wy = seaY + i * i * 2.1;
          ctx.beginPath();
          ctx.moveTo(sx, wy);
          ctx.lineTo(ex, wy);
          ctx.stroke();
        }
      };

      drawDeepSpan(leftX, leftShoreX + 2);
      drawDeepSpan(rightShoreX - 2, rightX);

      // 2. Seamless sandy seabed (2 tiles thick matching BEACH_DEPTH) + dark bedrock beyond x < 0 and x > world.widthPx
      const drawOuterSeabed = (x0, x1, bedTopY) => {
        if (x1 <= x0) return;
        const sandH = 2 * TILE_SIZE;
        const sandGrad = ctx.createLinearGradient(0, 38 * TILE_SIZE, 0, 56 * TILE_SIZE);
        for (const [stop, col] of theme.beachGrad) sandGrad.addColorStop(stop, col);
        ctx.fillStyle = sandGrad;
        ctx.fillRect(x0, bedTopY, x1 - x0, sandH);

        // Soft underwater sandy top rim matching submerged TILE.BEACH
        const rimGrad = ctx.createLinearGradient(0, bedTopY - 1, 0, bedTopY + 3.5);
        rimGrad.addColorStop(0, '#c48ea6');
        rimGrad.addColorStop(0.55, '#8a4c78');
        rimGrad.addColorStop(1, '#4a2159');
        ctx.fillStyle = rimGrad;
        ctx.fillRect(x0, bedTopY - 0.5, x1 - x0, 3.0);

        // Deep dark ocean bedrock matching TILE.CAVE_ROCK below sand
        const rockGrad = ctx.createLinearGradient(0, 52 * TILE_SIZE, 0, world.heightPx);
        rockGrad.addColorStop(0, '#160930');
        rockGrad.addColorStop(0.5, '#0f0524');
        rockGrad.addColorStop(1, '#070214');
        ctx.fillStyle = rockGrad;
        ctx.fillRect(x0, bedTopY + sandH - 1, x1 - x0, Math.max(0, bottomY - (bedTopY + sandH - 1)));
      };

      if (leftX < 0) drawOuterSeabed(leftX, Math.min(1, rightX), leftOuterY);
      if (rightX > world.widthPx) drawOuterSeabed(Math.max(world.widthPx - 1, leftX), rightX, rightOuterY);

      this.drawOceanLife(ctx, world, leftX, rightX, leftShoreX, rightShoreX, leftOuterY, rightOuterY, seaY, time);
    } else {
      // Translucent shimmering water glaze & waves clipped STRICTLY along the exact stepped seabed contour (zero gaps or diagonal lines!)
      const drawCoastalSurface = (isLeft) => {
        const x0 = isLeft ? leftX : rightShoreX;
        const x1 = isLeft ? leftShoreX : rightX;
        if (x1 <= leftX || x0 >= rightX) return;
        const sx = Math.max(leftX, x0);
        const ex = Math.min(rightX, x1);
        if (ex <= sx) return;

        ctx.save();
        ctx.beginPath();
        if (isLeft) {
          if (ex <= 0) {
            // Pure infinite open ocean beyond the left coastline!
            ctx.rect(sx, seaY - 2, ex - sx, leftOuterY - (seaY - 2));
          } else {
            ctx.moveTo(sx, seaY - 2);
            ctx.lineTo(ex, seaY - 2);
            // Trace exact stepped surfaceY contour from shoreline outward to x=0
            for (let tx = shoreDist - 1; tx >= 0; tx--) {
              const stepY = Math.max(seaY, world.surfaceY[tx] * TILE_SIZE);
              ctx.lineTo((tx + 1) * TILE_SIZE, stepY);
              ctx.lineTo(tx * TILE_SIZE, stepY);
            }
            ctx.lineTo(sx, leftOuterY);
            ctx.closePath();
          }
        } else {
          if (sx >= world.widthPx) {
            // Pure infinite open ocean beyond the right coastline!
            ctx.rect(sx, seaY - 2, ex - sx, rightOuterY - (seaY - 2));
          } else {
            ctx.moveTo(sx, seaY - 2);
            ctx.lineTo(ex, seaY - 2);
            ctx.lineTo(ex, rightOuterY);
            // Trace exact stepped surfaceY contour from outer edge back to shoreline
            for (let tx = world.cols - 1; tx >= world.cols - shoreDist; tx--) {
              const stepY = Math.max(seaY, world.surfaceY[tx] * TILE_SIZE);
              ctx.lineTo((tx + 1) * TILE_SIZE, stepY);
              ctx.lineTo(tx * TILE_SIZE, stepY);
            }
            ctx.closePath();
          }
        }
        ctx.clip();

        // Smooth translucent water tint strictly inside the open water volume above the sand
        const wg = ctx.createLinearGradient(0, seaY, 0, seaY + 120);
        wg.addColorStop(0, 'rgba(0, 245, 255, 0.24)');
        wg.addColorStop(0.28, 'rgba(255, 46, 151, 0.14)');
        wg.addColorStop(0.7, 'rgba(12, 16, 56, 0.36)');
        wg.addColorStop(1, 'rgba(7, 2, 20, 0.50)');
        ctx.fillStyle = wg;
        ctx.fillRect(sx, seaY, ex - sx, 140);

        // Animated glowing sunset/cyan wave reflection ribbons
        for (let r = 0; r < 6; r++) {
          const ry = seaY + 3 + r * 5.2;
          const waveShift = Math.sin(time * 2.2 + r * 1.4) * 9;
          ctx.fillStyle = r % 2 === 0 ? 'rgba(0, 245, 255, 0.48)' : 'rgba(255, 82, 175, 0.42)';
          for (let wx = Math.floor(sx / 28) * 28 - 28; wx < ex + 28; wx += 28) {
            const segW = 10 + (r % 3) * 4;
            ctx.fillRect(wx + waveShift, ry, segW, 1.2);
          }
        }

        // Crisp neon cyan waterline wave crest
        ctx.strokeStyle = 'rgba(125, 255, 230, 0.88)';
        ctx.lineWidth = 1.35;
        ctx.beginPath();
        for (let wx = sx; wx <= ex; wx += 8) {
          const wy = seaY + Math.sin(wx * 0.12 + time * 3.4) * 0.85;
          if (wx === sx) ctx.moveTo(wx, wy);
          else ctx.lineTo(wx, wy);
        }
        ctx.stroke();

        ctx.restore();
      };

      drawCoastalSurface(true);
      drawCoastalSurface(false);
    }
    ctx.restore();
  }

  // Render Algorithmic Contained Ponds (identical Synthwave ocean water!) + Minecraft-style Tapered Horizontal Flows!
  drawPonds(ctx, world, camX, camY, viewW, viewH, time, isSurfaceGlaze) {
    const S = TILE_SIZE;
    const minX = camX - 24;
    const maxX = camX + viewW + 24;
    const minY = camY - 24;
    const maxY = camY + viewH + 24;

    // 1. Contained Still Ponds (`world.pondRuns`) — exact same Synthwave ocean water shader!
    if (world.pondRuns && world.pondRuns.length > 0) {
      for (let i = 0; i < world.pondRuns.length; i++) {
        const r = world.pondRuns[i];
        if (r.x1 < minX || r.x0 > maxX || r.y + S < minY || r.y > maxY) continue;
        const topOffset = r.isTop ? 1.5 : 0;
        const py = r.y + topOffset;
        const h = S - topOffset + 0.35;
        const w = r.x1 - r.x0;

        if (!isSurfaceGlaze) {
          ctx.fillStyle = r.isTop ? '#241459' : '#121d4d';
          ctx.fillRect(r.x0 - 0.15, py, w + 0.3, h);

          // Subtle glowing ocean depth line
          ctx.fillStyle = 'rgba(0, 245, 255, 0.13)';
          ctx.fillRect(r.x0, py + h * 0.55, w, 0.7);
        } else {
          // Translucent ocean shimmer glaze over submerged lander/cargo
          ctx.fillStyle = r.isTop ? 'rgba(0, 245, 255, 0.22)' : 'rgba(18, 22, 68, 0.34)';
          ctx.fillRect(r.x0 - 0.15, py, w + 0.3, h);

          // Animated cyan & hot-pink ocean wave reflection ribbons
          const waveShift = Math.sin(time * 2.2 + r.ty * 1.4) * 5;
          ctx.fillStyle = (r.ty & 1) === 0 ? 'rgba(0, 245, 255, 0.45)' : 'rgba(255, 82, 175, 0.38)';
          for (let wx = Math.floor(r.x0 / 18) * 18; wx < r.x1; wx += 18) {
            const sx = Math.max(r.x0, wx + waveShift);
            const ex = Math.min(r.x1, sx + 8);
            if (ex > sx) ctx.fillRect(sx, py + 3.2, ex - sx, 1.1);
          }

          // Crisp animated neon-cyan surface wave crest on pond top rows!
          if (r.isTop) {
            ctx.strokeStyle = 'rgba(125, 255, 230, 0.90)';
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            for (let wx = r.x0; wx <= r.x1; wx += 4) {
              const wy = py + Math.sin(wx * 0.2 + time * 3.4) * 0.6;
              if (wx === r.x0) ctx.moveTo(wx, wy);
              else ctx.lineTo(wx, wy);
            }
            ctx.stroke();
          }
        }
      }
    }

    // 2. Minecraft-Style Tapered Horizontal Flows (`world.flowCells`, levels 7 -> 1)
    if (isSurfaceGlaze && world.flowCells && world.flowCells.length > 0) {
      const lvlToH = (lvl) => (lvl <= 0 ? 0.6 : (lvl / 7) * 0.78 * S);
      for (let i = 0; i < world.flowCells.length; i++) {
        const fc = world.flowCells[i];
        if (fc.x + S < minX || fc.x > maxX || fc.y + S < minY || fc.y > maxY) continue;

        const hMid = lvlToH(fc.level);
        const hLeft = fc.leftLvl > 0 ? (hMid + lvlToH(fc.leftLvl)) * 0.5 : (fc.dir < 0 ? 0.6 : hMid * 0.75);
        const hRight = fc.rightLvl > 0 ? (hMid + lvlToH(fc.rightLvl)) * 0.5 : (fc.dir > 0 ? 0.6 : hMid * 0.75);
        const botY = fc.y + S + 0.2;
        const topLY = botY - hLeft;
        const topRY = botY - hRight;

        // Sloped translucent Synthwave water trapezoid
        ctx.fillStyle = 'rgba(20, 42, 108, 0.76)';
        ctx.beginPath();
        ctx.moveTo(fc.x - 0.15, botY);
        ctx.lineTo(fc.x - 0.15, topLY);
        ctx.lineTo(fc.x + S + 0.15, topRY);
        ctx.lineTo(fc.x + S + 0.15, botY);
        ctx.closePath();
        ctx.fill();

        // Subtle cyan/pink animated flow tint
        ctx.fillStyle = 'rgba(0, 235, 255, 0.26)';
        ctx.fill();

        // Animated directional shimmer dash scrolling in the flow direction!
        const flowPhase = (((time * 26 * (fc.dir || 1) + fc.tx * 5) % S) + S) % S;
        const dashX = fc.x + flowPhase * 0.65;
        const dashY = (topLY + topRY) * 0.5 + Math.min(hLeft, hRight) * 0.35;
        ctx.fillStyle = 'rgba(255, 110, 200, 0.45)';
        ctx.fillRect(dashX, dashY, 2.8, 0.9);

        // Crisp glowing neon-cyan tapered top surface line
        ctx.strokeStyle = 'rgba(135, 255, 240, 0.88)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(fc.x, topLY);
        ctx.lineTo(fc.x + S, topRY);
        ctx.stroke();
      }
    }
  }

  // Animated Synthwave Waterfalls pouring down cliffs & cave walls with foam spray at the base!
  drawWaterfalls(ctx, world, camX, camY, viewW, viewH, time) {
    if (!world.waterfalls || world.waterfalls.length === 0) return;

    for (const wf of world.waterfalls) {
      if (wf.x < camX - 30 || wf.x > camX + viewW + 30) continue;
      if (wf.bottomY < camY - 30 || wf.topY > camY + viewH + 30) continue;

      const h = Math.max(8, wf.bottomY - wf.topY);
      const halfW = wf.width * 0.5;
      const x0 = wf.x - halfW;

      ctx.save();
      // Main translucent neon cyan-to-magenta water column
      const colGrad = ctx.createLinearGradient(x0, wf.topY, x0 + wf.width, wf.bottomY);
      colGrad.addColorStop(0, 'rgba(125, 255, 235, 0.58)');
      colGrad.addColorStop(0.35, 'rgba(0, 230, 255, 0.44)');
      colGrad.addColorStop(0.75, 'rgba(115, 70, 235, 0.36)');
      colGrad.addColorStop(1, 'rgba(255, 82, 185, 0.42)');
      ctx.fillStyle = colGrad;
      ctx.fillRect(x0, wf.topY, wf.width, h);

      // Crisp bright outer edge streams
      ctx.fillStyle = 'rgba(165, 255, 248, 0.65)';
      ctx.fillRect(x0, wf.topY, 1.1, h);
      ctx.fillStyle = 'rgba(255, 110, 210, 0.45)';
      ctx.fillRect(x0 + wf.width - 1.1, wf.topY, 1.1, h);

      // Animated fast-falling foam & light streaks scrolling continuously downward!
      const streakStep = 14;
      const scroll = (time * 54 + wf.phase * 12) % streakStep;
      ctx.fillStyle = 'rgba(225, 255, 255, 0.72)';
      for (let sy = wf.topY + scroll - streakStep; sy < wf.bottomY - 2; sy += streakStep) {
        const yStart = Math.max(wf.topY, sy);
        const yEnd = Math.min(wf.bottomY, sy + 6.5);
        if (yEnd > yStart) {
          ctx.fillRect(wf.x - halfW * 0.55, yStart, 1.2, yEnd - yStart);
        }
        const yStart2 = Math.max(wf.topY, sy + 7);
        const yEnd2 = Math.min(wf.bottomY, sy + 12.5);
        if (yEnd2 > yStart2) {
          ctx.fillRect(wf.x + halfW * 0.2, yStart2, 1.0, yEnd2 - yStart2);
        }
      }

      // Glowing splash foam & rising mist puffs at the base of the waterfall!
      const pulse = 0.85 + Math.sin(time * 9 + wf.phase) * 0.15;
      ctx.fillStyle = 'rgba(0, 245, 255, 0.32)';
      ctx.beginPath();
      ctx.ellipse(wf.x, wf.bottomY, halfW * 2.1 * pulse, 4.2 * pulse, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(225, 255, 252, 0.85)';
      for (let i = -1; i <= 1; i++) {
        const bx = wf.x + i * (halfW * 0.85) + Math.sin(time * 7 + i * 2.3 + wf.phase) * 1.4;
        const by = wf.bottomY - 1.2 - Math.abs(Math.sin(time * 8 + i * 1.9 + wf.phase)) * 2.4;
        ctx.beginPath();
        ctx.arc(bx, by, 1.8 - Math.abs(i) * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawSkylightBeams(ctx, world, camX, camY, viewW, viewH, time) {
    ctx.save();
    for (const beam of world.skylightBeams) {
      if (beam.x < camX - 180 || beam.x > camX + viewW + 180) continue;
      if (beam.bottomY < camY - 60 || beam.topY > camY + viewH + 60) continue;

      const shimmer = 0.86 + Math.sin(time * 1.4 + beam.x) * 0.12;
      const g = ctx.createLinearGradient(beam.x, beam.topY, beam.x + beam.tilt, beam.bottomY);
      g.addColorStop(0, 'rgba(255, 66, 179, 0)');
      g.addColorStop(0.2, `rgba(255, 66, 179, ${(0.28 * shimmer).toFixed(3)})`);
      g.addColorStop(0.62, `rgba(0, 240, 255, ${(0.18 * shimmer).toFixed(3)})`);
      g.addColorStop(1, 'rgba(0, 240, 255, 0)');

      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(beam.x - beam.widthTop * 0.5, beam.topY);
      ctx.lineTo(beam.x + beam.widthTop * 0.5, beam.topY);
      ctx.lineTo(beam.x + beam.widthBottom * 0.5 + beam.tilt, beam.bottomY);
      ctx.lineTo(beam.x - beam.widthBottom * 0.5 + beam.tilt, beam.bottomY);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Additive bloom around crystal outcrops. Drawn before the terrain pass so solid rock
  // occludes the light instead of the halo painting over cliff faces.
  drawPropGlows(ctx, world, camX, camY, viewW, viewH, time) {
    const glow = this.crystalGlow;
    if (!glow) return;
    const gl = ctx.globalAlpha;
    ctx.globalCompositeOperation = 'lighter';
    for (const p of world.props) {
      if (p.type !== 'crystal_cluster' || p.harvested) continue;
      if (p.x < camX - 90 || p.x > camX + viewW + 90 || p.y < camY - 90 || p.y > camY + viewH + 90) continue;
      const sc = p.scale ?? 1;
      const rad = 32 + 24 * sc;
      const pulse = 0.86 + Math.sin(time * 2.1 + p.x * 0.037) * 0.14;
      // Centre the bloom on the shard tips, not under the outcrop base
      const gx = p.x + 4;
      const gy = p.y - 9 * sc;
      ctx.globalAlpha = Math.min(1, 0.62 * pulse + 0.18 * sc);
      ctx.drawImage(glow, gx - rad, gy - rad, rad * 2, rad * 2);
    }
    ctx.globalAlpha = gl;
    ctx.globalCompositeOperation = 'source-over';
  }

  // Cutting laser fired from a landed lander into a crystal outcrop
  drawHarvestBeams(ctx, beams, time) {
    if (!beams || beams.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const b of beams) {
      const prog = Math.min(1, b.t / b.life);
      const flicker = 0.82 + Math.sin(time * 62 + b.x0 * 0.05) * 0.18;
      const alpha = (1 - prog * 0.35) * flicker;

      const isCombat = !!b.isCombat;
      const isDefense = !!b.isDefense;
      ctx.strokeStyle = isDefense
        ? `rgba(0, 245, 255, ${(0.78 * alpha).toFixed(3)})`
        : isCombat
          ? `rgba(255, 56, 80, ${(0.72 * alpha).toFixed(3)})`
          : `rgba(255, 70, 190, ${(0.5 * alpha).toFixed(3)})`;
      ctx.lineWidth = isCombat ? 4.4 : isDefense ? 4.0 : 3.6;
      ctx.beginPath();
      ctx.moveTo(b.x0, b.y0);
      ctx.lineTo(b.x1, b.y1);
      ctx.stroke();

      ctx.strokeStyle = isCombat
        ? `rgba(255, 244, 176, ${(0.98 * alpha).toFixed(3)})`
        : `rgba(190, 245, 255, ${(0.95 * alpha).toFixed(3)})`;
      ctx.lineWidth = isCombat ? 1.8 : 1.4;
      ctx.beginPath();
      ctx.moveTo(b.x0, b.y0);
      ctx.lineTo(b.x1, b.y1);
      ctx.stroke();

      // Impact flare on target
      const flare = (isCombat ? 6.5 : 5) + Math.sin(time * 40 + b.x1) * 1.6 + prog * 3;
      const grad = ctx.createRadialGradient(b.x1, b.y1, 0.5, b.x1, b.y1, flare * 2.6);
      grad.addColorStop(0, `rgba(255, 255, 255, ${(0.95 * alpha).toFixed(3)})`);
      grad.addColorStop(0.4, isCombat
        ? `rgba(255, 110, 48, ${(0.68 * alpha).toFixed(3)})`
        : `rgba(255, 92, 220, ${(0.55 * alpha).toFixed(3)})`);
      grad.addColorStop(1, isCombat ? 'rgba(255, 30, 70, 0)' : 'rgba(120, 60, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(b.x1, b.y1, flare * 2.6, 0, Math.PI * 2);
      ctx.fill();

      // Continuous mining progress bar above crystal outcrop
      if (!isCombat && b.progress > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        const bw = 13;
        const bh = 2.2;
        const bx = b.x1 - bw * 0.5;
        const by = b.y1 - 12;
        ctx.fillStyle = 'rgba(10, 4, 24, 0.85)';
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = '#00f5ff';
        ctx.fillRect(bx, by, bw * Math.min(1, b.progress), bh);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  drawSkyEasterEgg(ctx, w, h, camX, camY, time, egg) {
    const span = w + 260;
    const drift = egg.startX + time * (egg.speed * 1.35) - camX * 0.05;
    const x = (((drift % span) + span) % span) - 130;
    const y = h * (egg.yFrac || 0.24) - (camY - 270) * 0.14 + Math.sin(time * 0.45) * 4;
    if (y > h + 40 || y < -40) return;

    const s = Math.max(1.1, Math.min(w, h) * 0.0022) * (egg.scale || 1);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale((egg.dir < 0 ? -1 : 1) * s, s);
    ctx.globalAlpha = 0.8;

    if (egg.type === 'enterprise') {
      ctx.strokeStyle = '#8b9bb8';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-6, 1.5);
      ctx.lineTo(-10, -4.5);
      ctx.stroke();

      ctx.fillStyle = '#c9d6ea';
      ctx.beginPath();
      ctx.roundRect(-21, -6.5, 17, 2.8, 1.4);
      ctx.fill();
      ctx.fillStyle = '#00f5ff';
      ctx.fillRect(-19, -5.6, 11, 1.0);
      ctx.fillStyle = '#ff4d6d';
      ctx.beginPath();
      ctx.arc(-4.2, -5.1, 1.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#b4c2d8';
      ctx.beginPath();
      ctx.roundRect(-12, 1.2, 14, 3.2, 1.2);
      ctx.fill();
      ctx.fillStyle = '#ffcf54';
      ctx.beginPath();
      ctx.arc(2.0, 2.8, 1.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#9aaac4';
      ctx.beginPath();
      ctx.moveTo(-2, 1.4);
      ctx.lineTo(3, -2.5);
      ctx.lineTo(6.5, -2.5);
      ctx.lineTo(1.5, 1.4);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#dce6f5';
      ctx.beginPath();
      ctx.ellipse(8.5, -2.6, 11.5, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#eef4ff';
      ctx.beginPath();
      ctx.ellipse(8.5, -4.4, 3.6, 1.1, 0, 0, Math.PI * 2);
      ctx.fill();

      if (Math.sin(time * 4.5) > 0.65) {
        ctx.fillStyle = '#00f5ff';
        ctx.beginPath();
        ctx.arc(19.5, -2.6, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (egg.type === 'millennium_falcon') {
      // Glowing cyan sublight engine strip at rear
      ctx.fillStyle = '#00f5ff';
      ctx.fillRect(-13.5, -1.3, 3.2, 2.6);
      // Saucer disc
      ctx.fillStyle = '#bcc6d6';
      ctx.beginPath();
      ctx.ellipse(-2, 0, 11.5, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      // Forward mandibles
      ctx.fillStyle = '#aeb9ca';
      ctx.beginPath();
      ctx.moveTo(6, -3.2);
      ctx.lineTo(15, -1.7);
      ctx.lineTo(15, -0.5);
      ctx.lineTo(7, -0.6);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(6, 3.2);
      ctx.lineTo(15, 1.7);
      ctx.lineTo(15, 0.5);
      ctx.lineTo(7, 0.6);
      ctx.closePath();
      ctx.fill();
      // Side cockpit pod & radar dish
      ctx.fillStyle = '#cfd9e8';
      ctx.beginPath();
      ctx.roundRect(1, 3.2, 7.5, 2.0, 0.9);
      ctx.fill();
      ctx.fillStyle = '#7e8da6';
      ctx.beginPath();
      ctx.arc(-2, -3.6, 1.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (egg.type === 'star_destroyer') {
      // Wedge hull
      ctx.fillStyle = '#9aa8be';
      ctx.beginPath();
      ctx.moveTo(19, 1.5);
      ctx.lineTo(-17, -4.5);
      ctx.lineTo(-17, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#bcc8dc';
      ctx.beginPath();
      ctx.moveTo(19, 1.5);
      ctx.lineTo(-17, -4.5);
      ctx.lineTo(-15, 0.5);
      ctx.closePath();
      ctx.fill();
      // Command bridge tower
      ctx.fillStyle = '#7e8ca3';
      ctx.fillRect(-14, -8.2, 4.5, 4.0);
      ctx.fillRect(-15.5, -9.8, 7.5, 1.8);
      // 3 blue ion engines
      ctx.fillStyle = '#48d9ff';
      for (const ey of [-2.4, 0, 2.4]) {
        ctx.beginPath();
        ctx.arc(-17.4, ey, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (egg.type === 'tardis') {
      ctx.rotate(Math.sin(time * 1.4) * 0.16);
      const spin = Math.abs(Math.cos(time * 1.8));
      const bw = Math.max(3.5, 10 * spin);
      ctx.fillStyle = '#14448c';
      ctx.fillRect(-bw * 0.5, -9, bw, 18);
      ctx.fillStyle = '#1e5cb8';
      ctx.fillRect(-bw * 0.56, -10.5, bw * 1.12, 1.8);
      ctx.fillRect(-bw * 0.56, 8.2, bw * 1.12, 1.8);
      // White window panes
      ctx.fillStyle = '#eef7ff';
      ctx.fillRect(-bw * 0.36, -6.5, bw * 0.3, 3.2);
      ctx.fillRect(bw * 0.06, -6.5, bw * 0.3, 3.2);
      // Pulsing roof lamp
      const lamp = 0.55 + 0.45 * Math.sin(time * 5.2);
      ctx.fillStyle = `rgba(185, 245, 255, ${lamp})`;
      ctx.beginPath();
      ctx.arc(0, -12.2, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (egg.type === 'serenity') {
      // Firefly glowing amber tail reactor
      const glow = 0.75 + 0.25 * Math.sin(time * 6);
      ctx.fillStyle = `rgba(255, 168, 56, ${glow})`;
      ctx.beginPath();
      ctx.ellipse(-12.5, 1.5, 4.5, 3.0, 0, 0, Math.PI * 2);
      ctx.fill();
      // Main cargo hull & arched neck
      ctx.fillStyle = '#9aa1ad';
      ctx.beginPath();
      ctx.ellipse(-2, 0.5, 10, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(5, -1.5);
      ctx.quadraticCurveTo(11, -5.5, 15.5, -2.5);
      ctx.lineTo(13, 1.2);
      ctx.closePath();
      ctx.fill();
      // Side engine nacelle
      ctx.fillStyle = '#757c87';
      ctx.beginPath();
      ctx.roundRect(-5, -5.8, 8, 2.4, 1);
      ctx.fill();
    } else if (egg.type === 'rocinante') {
      // Bright blue Epstein drive cone
      ctx.fillStyle = 'rgba(0, 225, 255, 0.78)';
      ctx.beginPath();
      ctx.moveTo(-13, -1.5);
      ctx.lineTo(-24 - Math.sin(time * 18) * 2, 0);
      ctx.lineTo(-13, 1.5);
      ctx.closePath();
      ctx.fill();
      // Sleek MCRN hull
      ctx.fillStyle = '#525b6e';
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.lineTo(7, -2.8);
      ctx.lineTo(-13, -2.4);
      ctx.lineTo(-13, 2.4);
      ctx.lineTo(7, 2.8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#d9534f';
      ctx.fillRect(-3, -2.4, 7, 1.2);
    } else if (egg.type === 'viper_raider') {
      // Colonial Viper Mk II leading
      ctx.fillStyle = '#dce4f0';
      ctx.beginPath();
      ctx.moveTo(18, -3);
      ctx.lineTo(4, -5.5);
      ctx.lineTo(4, -0.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ff4d6d';
      ctx.fillRect(6, -3.5, 5, 0.9);
      ctx.fillStyle = '#00f5ff';
      ctx.fillRect(1.5, -3.6, 2.5, 1.2);
      // Cylon Raider chasing behind
      const bob = Math.sin(time * 3.5) * 2.2;
      ctx.fillStyle = '#6c7484';
      ctx.beginPath();
      ctx.ellipse(-10, 2.5 + bob, 6.5, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff2e55';
      ctx.beginPath();
      ctx.arc(-4.5, 2.5 + bob, 1.0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  drawCastawayIsland(ctx, isl, time) {
    ctx.save();
    ctx.translate(isl.x, isl.y);
    // Sandy island mound rising out of the ocean
    const g = ctx.createLinearGradient(0, -2, 0, 14);
    g.addColorStop(0, '#f5ba84');
    g.addColorStop(0.55, '#cc7678');
    g.addColorStop(1, '#58255c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-isl.halfW - 6, 14);
    ctx.quadraticCurveTo(-isl.halfW, 0, -isl.halfW + 6, 0);
    ctx.lineTo(isl.halfW - 6, 0);
    ctx.quadraticCurveTo(isl.halfW, 0, isl.halfW + 6, 14);
    ctx.closePath();
    ctx.fill();
    // Bright sand top rim
    ctx.fillStyle = '#ffe1a8';
    ctx.fillRect(-isl.halfW + 4, -0.5, (isl.halfW - 4) * 2, 1.8);
    // Palm tree on left side of island
    this.sprites.drawProp(ctx, { type: 'palm_left', x: -12, y: 0, scale: 0.95, flip: false }, time);
    ctx.restore();
  }

  drawOceanEasterEgg(ctx, world, egg, camX, camY, viewW, viewH, time) {
    let x = egg.x;
    if (egg.speed) {
      const patrol = 46;
      x = egg.baseX + Math.sin(time * 0.28) * patrol;
      egg.dir = Math.cos(time * 0.28) >= 0 ? 1 : -1;
    }
    const y = egg.y + Math.sin(time * 1.1) * 1.8;
    if (x < camX - 60 || x > camX + viewW + 60 || y < camY - 60 || y > camY + viewH + 60) return;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(egg.dir < 0 ? -1 : 1, 1);

    if (egg.type === 'nautilus') {
      ctx.fillStyle = '#3d4f5c';
      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 5.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#26343d';
      ctx.fillRect(-4, -8.5, 7, 4.2);
      // Sawtooth dorsal ridge
      ctx.fillStyle = '#647d8c';
      for (let rx = -10; rx <= 8; rx += 4) {
        ctx.fillRect(rx, -6.2, 2.2, 1.5);
      }
      // Glowing amber porthole
      ctx.fillStyle = '#ffcf54';
      ctx.beginPath();
      ctx.arc(6, -0.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (egg.type === 'yellow_submarine') {
      ctx.fillStyle = '#ffd633';
      ctx.beginPath();
      ctx.ellipse(0, 0, 15, 5.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff4d6d';
      ctx.fillRect(-15, -1.0, 30, 1.8);
      // Conning tower & periscope
      ctx.fillStyle = '#ffd633';
      ctx.fillRect(-3, -9, 6, 4.5);
      ctx.strokeStyle = '#ff4d6d';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(0, -13);
      ctx.lineTo(3, -13);
      ctx.stroke();
      ctx.fillStyle = '#00f5ff';
      for (const px of [-6, 0, 6]) {
        ctx.beginPath();
        ctx.arc(px, 1.2, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (egg.type === 'rapture_lighthouse') {
      ctx.fillStyle = '#3c4352';
      ctx.beginPath();
      ctx.moveTo(-8, 22);
      ctx.lineTo(-5, -22);
      ctx.lineTo(5, -22);
      ctx.lineTo(8, 22);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#252a36';
      ctx.fillRect(-6, -24, 12, 2.5);
      // Glowing Art-Deco beacon lantern
      const pulse = 0.7 + 0.3 * Math.sin(time * 3.5);
      ctx.fillStyle = `rgba(255, 207, 84, ${pulse})`;
      ctx.beginPath();
      ctx.arc(0, -27.5, 3.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (egg.type === 'titanic') {
      ctx.save();
      ctx.rotate(-0.22);
      // Sunken ocean liner hull
      ctx.fillStyle = '#262b38';
      ctx.beginPath();
      ctx.moveTo(-26, -3);
      ctx.lineTo(26, -4);
      ctx.lineTo(20, 6);
      ctx.lineTo(-24, 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#dce4f0';
      ctx.fillRect(-18, -6.5, 34, 3.0);
      // 4 tilted funnels (amber/black)
      for (let f = -13; f <= 11; f += 8) {
        ctx.fillStyle = '#d98a3c';
        ctx.fillRect(f, -12.5, 3.2, 6.2);
        ctx.fillStyle = '#171921';
        ctx.fillRect(f, -13.2, 3.2, 1.8);
      }
      // Faint warm portholes
      ctx.fillStyle = 'rgba(255, 207, 84, 0.65)';
      for (let px = -16; px <= 14; px += 5) {
        ctx.fillRect(px, -5.4, 1.4, 1.2);
      }
      ctx.restore();
    } else if (egg.type === 'kraken') {
      // Giant Kraken mantle & glowing eyes
      ctx.fillStyle = '#5c1f4d';
      ctx.beginPath();
      ctx.ellipse(0, -8, 7.5, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffcf54';
      ctx.beginPath();
      ctx.arc(-2.6, -3, 1.4, 0, Math.PI * 2);
      ctx.arc(2.6, -3, 1.4, 0, Math.PI * 2);
      ctx.fill();
      // 6 undulating tentacles
      ctx.strokeStyle = '#7a2966';
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      for (let t = -2.5; t <= 2.5; t += 1) {
        const wave = Math.sin(time * 2.6 + t * 1.4) * 4;
        ctx.beginPath();
        ctx.moveTo(t * 2.5, 1);
        ctx.quadraticCurveTo(t * 5 + wave, 11, t * 6.5 - wave * 0.7, 20);
        ctx.stroke();
      }
    } else if (egg.type === 'jaws_shark') {
      // Great White Shark silhouette with dorsal fin & teeth
      ctx.fillStyle = '#4a5a70';
      ctx.beginPath();
      ctx.ellipse(0, 0, 17, 4.6, 0, 0, Math.PI * 2);
      ctx.fill();
      // White underbelly
      ctx.fillStyle = '#c9d6e8';
      ctx.beginPath();
      ctx.ellipse(1, 2.2, 13, 2.1, 0, 0, Math.PI);
      ctx.fill();
      // Iconic tall dorsal fin & tail fin
      ctx.fillStyle = '#4a5a70';
      ctx.beginPath();
      ctx.moveTo(-2, -4);
      ctx.lineTo(3, -12);
      ctx.lineTo(5, -3.5);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-15, 0);
      ctx.lineTo(-22, -6);
      ctx.lineTo(-19, 0);
      ctx.lineTo(-22, 5);
      ctx.closePath();
      ctx.fill();
      // Eye & toothy grin
      ctx.fillStyle = '#141824';
      ctx.beginPath();
      ctx.arc(11, -1.2, 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(10.5, 1.3, 4.5, 1.0);
    }

    ctx.restore();
  }

  drawProps(ctx, world, camX, camY, viewW, viewH, time, theme = getWorldTheme('verdant')) {
    for (const p of world.props) {
      if (p.harvested || p.type === 'statue_liberty') continue;
      if (p.x < camX - 36 || p.x > camX + viewW + 36 || p.y < camY - 40 || p.y > camY + viewH + 40) continue;
      this.sprites.drawProp(ctx, p, time, theme);
    }
  }

  drawPads(ctx, world, camX, camY, viewW, viewH, time, activeMission, activeEvent = null) {
    const pulse = Math.sin(time * 5.5) > 0;
    for (const pad of world.pads) {
      const padMargin = pad.isBase ? 95 : 50;
      if (pad.rightPx < camX - padMargin || pad.leftPx > camX + viewW + padMargin) continue;
      if (pad.y < camY - padMargin || pad.y > camY + viewH + padMargin) continue;

      if (pad.isBase) {
        this.sprites.drawBaseComplex(ctx, pad, time);
      } else {
        const domeX = pad.domeSide === -1 ? pad.leftPx - 29 : pad.rightPx + 9;
        this.sprites.drawDome(ctx, domeX, pad.y, time);
      }

      let glowCol = pad.isBase ? PALETTE.padGlowBase : '#00f5ff';
      let label = '';
      let isTarget = false;

      let isPickupPad = false;
      if (activeEvent && activeEvent.type === 'tentacle_infestation' && activeEvent.padId === pad.id) {
        glowCol = '#ff3864';
        label = 'INFESTED';
        isTarget = true;
      } else if (activeMission) {
        if (activeMission.type === 'multi_pickup') {
          const delivered = activeMission.deliveredPadIds || [];
          const sources = activeMission.sourcePadIds || [];
          if (!activeMission.pickedUp && sources.includes(pad.id) && !delivered.includes(pad.id)) {
            glowCol = PALETTE.padGlowActive;
            label = 'PICKUP';
            isTarget = true;
            isPickupPad = true;
          } else if (activeMission.pickedUp && activeMission.toPadId === pad.id) {
            glowCol = PALETTE.padGlowDest;
            label = 'DROP';
            isTarget = true;
          }
        } else if (!activeMission.pickedUp && activeMission.fromPadId === pad.id) {
          glowCol = PALETTE.padGlowActive;
          label = 'PICKUP';
          isTarget = true;
          isPickupPad = true;
        } else if (activeMission.pickedUp && activeMission.toPadId === pad.id) {
          glowCol = PALETTE.padGlowDest;
          label = 'DROP';
          isTarget = true;
        }
      }

      this.sprites.drawBeacon(ctx, pad.leftPx - 1.5, pad.y, glowCol, pulse || isTarget);
      this.sprites.drawBeacon(ctx, pad.rightPx + 1.5, pad.y, glowCol, pulse || isTarget);

      if (isTarget) {
        ctx.save();
        const beam = ctx.createLinearGradient(pad.x, pad.y, pad.x, pad.y - 34);
        beam.addColorStop(0, !isPickupPad ? 'rgba(255, 207, 84, 0.36)' : 'rgba(0, 245, 255, 0.38)');
        beam.addColorStop(1, 'rgba(255, 46, 151, 0)');
        ctx.fillStyle = beam;
        ctx.fillRect(pad.leftPx + 2, pad.y - 34, pad.widthPx - 4, 34);

        const bob = (time * 12) % 8;
        ctx.strokeStyle = glowCol;
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(pad.x - 4, pad.y - 20 + bob);
        ctx.lineTo(pad.x, pad.y - 16 + bob);
        ctx.lineTo(pad.x + 4, pad.y - 20 + bob);
        ctx.stroke();
        ctx.restore();
      }

      if (label) {
        this.drawWorldLabel(ctx, label, pad.x, pad.y + 13.5, glowCol, 5.2);
      }
    }
  }

  drawCollectibles(ctx, world, camX, camY, viewW, viewH, time) {
    for (const c of world.collectibles) {
      if (c.collected) continue;
      if (c.x < camX - 24 || c.x > camX + viewW + 24 || c.y < camY - 24 || c.y > camY + viewH + 24) continue;
      this.sprites.drawCollectibleCrystal(ctx, c.x, c.y, time, c.bobPhase);
    }
  }

  isCrateObject(obj) {
    return Boolean(obj && !obj.destroyed && (obj.kind === 'relic_crate' || (obj.kind === 'mission_cargo' && !obj.isPassenger)));
  }

  drawCrateHalo(ctx, x, y, phase, col, time) {
    const blink = Math.sin(time * 5.2 + phase) > 0;
    const r = blink ? 11.5 : 5.5;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, 0.5, x, y, r);
    g.addColorStop(0, blink ? col : 'rgba(0,0,0,0)');
    g.addColorStop(0.55, blink ? `${col}66` : 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawWorldObjects(ctx, state, camX, camY, viewW, viewH, time) {
    const l = state.lander;
    const nearAttach = state.getNearbyAttachable ? state.getNearbyAttachable() : null;
    for (const obj of state.worldObjects) {
      if (obj.destroyed || obj.attached) continue;
      if (obj.x < camX - 30 || obj.x > camX + viewW + 30 || obj.y < camY - 30 || obj.y > camY + viewH + 30) continue;

      if (this.isCrateObject(obj)) {
        const col = obj.kind === 'relic_crate' ? '#ffcf54' : obj.explosive ? '#ff3864' : '#00f5ff';
        this.drawCrateHalo(ctx, obj.x, obj.y, obj.x * 0.15, col, time);
      }

      if (obj.kind === 'relic_crate') {
        this.drawMysteryCrate(ctx, obj, time);
      } else if (obj.isPassenger) {
        this.sprites.drawColonist(ctx, obj.x, obj.y + 4.2, time);
      } else {
        this.sprites.drawCargo(ctx, obj.x, obj.y, obj.cargoStyle, obj.oreColor, obj.oreHiColor);
      }

      // Highlight ring when lander is within winch attach range!
      if (nearAttach && nearAttach.id === obj.id && !l.crashed) {
        const pulse = 0.6 + Math.sin(time * 8) * 0.35;
        ctx.save();
        ctx.strokeStyle = `rgba(0, 245, 255, ${pulse.toFixed(2)})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(obj.x, obj.y, (obj.r || 4.5) + 4.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  drawHangingCargo(ctx, state, time = 0) {
    const cb = state.cargoBody;
    const att = state.attachedObj;
    if (!cb || !cb.active || !att || att.destroyed || att.isPassenger) return;
    const style = att.cargoStyle || 'standard';

    const ax = cb.ax;
    const ay = cb.ay;
    // Attach rope cleanly to top hook of the swinging cargo package
    const hookX = cb.x + Math.sin(cb.angle) * 2.5;
    const hookY = cb.y - Math.cos(cb.angle) * 2.5;
    const dist = Math.hypot(hookX - ax, hookY - ay);
    const slack = Math.max(0, 10.5 - dist);
    const midX = (ax + hookX) * 0.5;
    const midY = (ay + hookY) * 0.5 + slack * 0.35;

    ctx.save();
    // Outer soft cyan tether glow
    ctx.strokeStyle = 'rgba(0, 245, 255, 0.45)';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(midX, midY, hookX, hookY);
    ctx.stroke();

    // Crisp synth-chrome core rope cable
    ctx.strokeStyle = '#e8f8ff';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(midX, midY, hookX, hookY);
    ctx.stroke();

    // Small glowing anchor ring under the lander belly
    ctx.fillStyle = '#00f5ff';
    ctx.beginPath();
    ctx.arc(ax, ay, 1.15, 0, Math.PI * 2);
    ctx.fill();

    // Swinging delivery package suspended from the short rope!
    ctx.translate(cb.x, cb.y);
    ctx.rotate(cb.angle);
    if (this.isCrateObject(att)) {
      const col = att.kind === 'relic_crate' ? '#ffcf54' : att.explosive ? '#ff3864' : '#00f5ff';
      this.drawCrateHalo(ctx, 0, 0, 0.7, col, time);
    }
    this.sprites.drawCargo(ctx, 0, 0, style, att.oreColor, att.oreHiColor);
    ctx.restore();
  }

  drawSatellitePayload(ctx, x, y, deployed = false) {
    ctx.save();
    ctx.translate(x, y);
    // Solar wings (folded on top of lander, deployed once detached!)
    const wingW = deployed ? 7.5 : 3.2;
    ctx.fillStyle = '#1f4e8c';
    ctx.strokeStyle = '#00f5ff';
    ctx.lineWidth = 0.65;
    ctx.fillRect(-3.4 - wingW, -1.6, wingW, 3.2);
    ctx.strokeRect(-3.4 - wingW, -1.6, wingW, 3.2);
    ctx.fillRect(3.4, -1.6, wingW, 3.2);
    ctx.strokeRect(3.4, -1.6, wingW, 3.2);
    // Gold foil payload bus
    ctx.fillStyle = '#ffcf54';
    ctx.strokeStyle = '#14082b';
    ctx.lineWidth = 0.85;
    ctx.fillRect(-3.2, -3.2, 6.4, 6.4);
    ctx.strokeRect(-3.2, -3.2, 6.4, 6.4);
    // Top telemetry dish
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(0, -4.0, 2.2, Math.PI, 0);
    ctx.fill();
    ctx.restore();
  }

  drawLaunchedSatellite(ctx, sat, time) {
    ctx.save();
    ctx.translate(sat.x, sat.y);
    ctx.rotate(sat.angle);
    if (sat.success) {
      // Glowing cyan orbital thruster plume
      const flame = 6 + Math.sin(time * 40) * 2;
      ctx.fillStyle = '#00f5ff';
      ctx.beginPath();
      ctx.moveTo(-1.8, 3.4);
      ctx.lineTo(0, 3.4 + flame);
      ctx.lineTo(1.8, 3.4);
      ctx.closePath();
      ctx.fill();
    }
    this.drawSatellitePayload(ctx, 0, 0, true);
    ctx.restore();
  }

  drawLander(ctx, lander, time, activeMission) {
    // Deployed Drogue Parachute Canopy above the lander
    if (lander.chuteOpen) {
      const sway = Math.max(-0.28, Math.min(0.28, -lander.vx * 0.004 + Math.sin(time * 3.5) * 0.05));
      ctx.save();
      ctx.translate(lander.x, lander.y - 3);
      ctx.rotate(sway);

      // Shroud lines
      ctx.strokeStyle = 'rgba(210, 245, 255, 0.78)';
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(-2.5, 0);
      ctx.lineTo(-12.5, -16);
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -17.5);
      ctx.moveTo(2.5, 0);
      ctx.lineTo(12.5, -16);
      ctx.stroke();

      // Synthwave emerald-cyan parachute canopy
      const canopyG = ctx.createLinearGradient(-13, -25, 13, -15);
      canopyG.addColorStop(0, '#00f5ff');
      canopyG.addColorStop(0.5, '#00ffaa');
      canopyG.addColorStop(1, '#ff2e97');
      ctx.fillStyle = canopyG;
      ctx.strokeStyle = '#14082b';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(0, -15.5, 13, Math.PI, 0);
      ctx.quadraticCurveTo(6.5, -17.5, 0, -15.5);
      ctx.quadraticCurveTo(-6.5, -17.5, -13, -15.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    ctx.save();
    ctx.translate(lander.x, lander.y);
    ctx.rotate(lander.angle);

    if (lander.hurtTimer > 0 && Math.floor(time * 24) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }

    // Delivery package now hangs dynamically on a short rope (drawn in drawHangingCargo)
    this.sprites.drawLander(ctx, lander.chassisId, lander.leftFlame, lander.rightFlame, time, null, Boolean(lander.boosting));

    // Stowed Orbital Satellite mounted on TOP of the lander until detached!
    if (activeMission && activeMission.type === 'satellite_launch' && !activeMission.launched) {
      this.drawSatellitePayload(ctx, 0, -10.5, false);
    }

    // Twin Side-Mounted Solid Rocket Boosters during Satellite Launch stage 1
    if (lander.boosterActive) {
      ctx.save();
      for (const sx of [-8.8, 8.8]) {
        const dir = sx < 0 ? -1 : 1;
        // Strut connecting SRB to lander hull
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(sx - dir * 1.4, -2);
        ctx.lineTo(sx - dir * 4.2, -2);
        ctx.moveTo(sx - dir * 1.4, 3);
        ctx.lineTo(sx - dir * 4.2, 3);
        ctx.stroke();

        // SRB cylinder
        ctx.fillStyle = '#e2e8f0';
        ctx.strokeStyle = '#14082b';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.roundRect(sx - 1.8, -5.0, 3.6, 10.5, 0.8);
        ctx.fill();
        ctx.stroke();

        // Nosecone
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath();
        ctx.moveTo(sx - 1.8, -5.0);
        ctx.lineTo(sx, -8.2);
        ctx.lineTo(sx + 1.8, -5.0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Orange hazard stripe & exhaust nozzle
        ctx.fillStyle = '#ff6d2e';
        ctx.fillRect(sx - 1.5, -1.2, 3.0, 1.5);
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.moveTo(sx - 1.3, 5.5);
        ctx.lineTo(sx + 1.3, 5.5);
        ctx.lineTo(sx + 1.9, 7.6);
        ctx.lineTo(sx - 1.9, 7.6);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Crackling EMP electrical outage arcs when hit by an Electrical Storm lightning bolt
    if (lander.empTimer > 0) {
      ctx.save();
      ctx.strokeStyle = Math.floor(time * 30) % 2 === 0 ? '#00f5ff' : '#c26bff';
      ctx.lineWidth = 1.05;
      ctx.lineCap = 'round';
      for (let a = 0; a < 3; a++) {
        const ang = time * 18 + a * 2.1;
        const r1 = 6.5;
        const r2 = 11.5;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
        ctx.lineTo(Math.cos(ang + 0.35) * 9, Math.sin(ang + 0.35) * 9);
        ctx.lineTo(Math.cos(ang - 0.25) * r2, Math.sin(ang - 0.25) * r2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Progressive hull cracks, scorch marks & wear-and-tear as lander takes damage!
    const dmgFrac = 1 - Math.max(0, lander.hull / Math.max(1, lander.maxHull));
    if (dmgFrac > 0.14) {
      ctx.save();
      ctx.strokeStyle = '#120624';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 0.75;

      // Tier 1 crack (light damage > 14%)
      ctx.beginPath();
      ctx.moveTo(-3.2, -3.5);
      ctx.lineTo(-1.4, -1.6);
      ctx.lineTo(-2.2, 0.2);
      ctx.stroke();

      // Tier 2 cracks + scorch spot (moderate damage > 38%)
      if (dmgFrac > 0.38) {
        ctx.fillStyle = 'rgba(18, 6, 36, 0.42)';
        ctx.beginPath();
        ctx.arc(2.4, -1.8, 2.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(3.4, -4.0);
        ctx.lineTo(1.8, -1.5);
        ctx.lineTo(2.9, 0.8);
        ctx.lineTo(1.5, 2.2);
        ctx.stroke();
      }

      // Tier 3 severe fractures + glowing orange structural fissure (> 65% damage)
      if (dmgFrac > 0.65) {
        ctx.strokeStyle = '#ff6b35';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(-1.2, -5.2);
        ctx.lineTo(0.4, -2.4);
        ctx.lineTo(-0.8, 0.6);
        ctx.lineTo(0.8, 2.6);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  // Incandescent plasma bow-shock & trailing heat aura when flying fast in atmosphere
  drawReentryEffect(ctx, lander, intensity, time) {
    const spd = Math.hypot(lander.vx, lander.vy);
    if (spd < 1 || intensity <= 0.02) return;
    const ang = Math.atan2(lander.vy, lander.vx);
    const flicker = 0.86 + Math.sin(time * 52) * 0.14;
    const alpha = Math.min(1, intensity) * flicker;

    ctx.save();
    ctx.translate(lander.x, lander.y);
    ctx.rotate(ang);
    ctx.globalCompositeOperation = 'lighter';

    // Wide trailing plasma heat wake behind leading bow-shock
    const wakeLen = 14 + intensity * 26;
    const wakeGrad = ctx.createLinearGradient(11, 0, -wakeLen, 0);
    wakeGrad.addColorStop(0, `rgba(255, 250, 210, ${(0.85 * alpha).toFixed(3)})`);
    wakeGrad.addColorStop(0.28, `rgba(255, 138, 42, ${(0.65 * alpha).toFixed(3)})`);
    wakeGrad.addColorStop(0.65, `rgba(255, 42, 128, ${(0.35 * alpha).toFixed(3)})`);
    wakeGrad.addColorStop(1, 'rgba(130, 18, 180, 0)');
    ctx.fillStyle = wakeGrad;
    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.quadraticCurveTo(6, -11 - intensity * 4, -wakeLen, -4 - intensity * 5);
    ctx.lineTo(-wakeLen * 0.65, 0);
    ctx.lineTo(-wakeLen, 4 + intensity * 5);
    ctx.quadraticCurveTo(6, 11 + intensity * 4, 11, 0);
    ctx.closePath();
    ctx.fill();

    // Crisp leading white-gold bow-shock arc
    ctx.strokeStyle = `rgba(255, 245, 195, ${(0.92 * alpha).toFixed(3)})`;
    ctx.lineWidth = 1.6 + intensity * 1.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(1.5, 0, 10.5, -Math.PI * 0.44, Math.PI * 0.44);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 112, 52, ${(0.72 * alpha).toFixed(3)})`;
    ctx.lineWidth = 3.2 + intensity * 1.8;
    ctx.beginPath();
    ctx.arc(0.5, 0, 11.4, -Math.PI * 0.52, Math.PI * 0.52);
    ctx.stroke();

    ctx.restore();
  }

  // Invading Alien Drop Pods (descending with plasma trail or landed & pulsing on the surface)
  drawAlienPods(ctx, pods, time) {
    for (const pod of pods) {
      if (pod.destroyed) continue;
      const drawY = pod.landed ? pod.y - 6 : (pod.fallY ?? pod.y) - 6;
      ctx.save();
      ctx.translate(pod.x, drawY);

      // Descending reentry plasma plume
      if (!pod.landed) {
        const tail = ctx.createLinearGradient(0, -4, 0, -34);
        tail.addColorStop(0, 'rgba(255, 240, 180, 0.9)');
        tail.addColorStop(0.45, 'rgba(255, 56, 100, 0.65)');
        tail.addColorStop(1, 'rgba(130, 18, 180, 0)');
        ctx.fillStyle = tail;
        ctx.beginPath();
        ctx.moveTo(-6, -4);
        ctx.lineTo(0, -34);
        ctx.lineTo(6, -4);
        ctx.closePath();
        ctx.fill();
      } else {
        // Subtle targeting beacon beam & pulsing crimson ground ring when landed
        const pulse = 0.55 + Math.sin(time * 7 + pod.x * 0.03) * 0.35;
        const beam = ctx.createLinearGradient(0, 4, 0, -36);
        beam.addColorStop(0, `rgba(255, 42, 92, ${(0.34 * pulse).toFixed(3)})`);
        beam.addColorStop(1, 'rgba(255, 42, 92, 0)');
        ctx.fillStyle = beam;
        ctx.fillRect(-5, -36, 10, 40);
      }

      // Metallic alien drop pod hull (hexagonal crimson/obsidian carapace)
      const hitFlash = pod.hitFlash > 0;
      ctx.fillStyle = hitFlash ? '#ffffff' : '#260a38';
      ctx.strokeStyle = hitFlash ? '#ffcf54' : '#ff3864';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(6.5, -2.5);
      ctx.lineTo(5.2, 5.2);
      ctx.lineTo(-5.2, 5.2);
      ctx.lineTo(-6.5, -2.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Alien tripod legs
      ctx.strokeStyle = '#ff6b8b';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(-4.5, 4.2);
      ctx.lineTo(-7.2, 7.2);
      ctx.moveTo(4.5, 4.2);
      ctx.lineTo(7.2, 7.2);
      ctx.stroke();

      // Glowing alien eye core
      const eyePulse = 0.72 + Math.sin(time * 9 + (pod.pulsePhase || 0)) * 0.28;
      ctx.fillStyle = `rgba(255, 56, 100, ${eyePulse.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, -1.5, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff0b3';
      ctx.beginPath();
      ctx.arc(0, -1.5, 1.0, 0, Math.PI * 2);
      ctx.fill();

      // Health bar above landed pod
      if (pod.landed && pod.hp < pod.maxHp) {
        const bw = 14;
        const bh = 2.2;
        ctx.fillStyle = 'rgba(10, 4, 24, 0.85)';
        ctx.fillRect(-bw * 0.5, -13.5, bw, bh);
        ctx.fillStyle = '#ff3864';
        ctx.fillRect(-bw * 0.5, -13.5, bw * Math.max(0, pod.hp / pod.maxHp), bh);
      }

      ctx.restore();
    }
  }

  // Heavy Mystery Relic Crate resting on the surface or cave floor
  drawMysteryCrate(ctx, crate, time) {
    if (!crate || crate.pickedUp || crate.delivered) return;
    const pulse = 0.65 + Math.sin(time * 4.5) * 0.35;
    ctx.save();
    // Glowing gold-magenta salvage beacon aura
    const grad = ctx.createRadialGradient(crate.x, crate.y, 1, crate.x, crate.y, 16);
    grad.addColorStop(0, `rgba(255, 207, 84, ${(0.55 * pulse).toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(255, 46, 151, ${(0.28 * pulse).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(255, 46, 151, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(crate.x, crate.y, 16, 0, Math.PI * 2);
    ctx.fill();

    // Subtle vertical salvage shimmer beam
    const beam = ctx.createLinearGradient(crate.x, crate.y, crate.x, crate.y - 24);
    beam.addColorStop(0, `rgba(255, 207, 84, ${(0.32 * pulse).toFixed(3)})`);
    beam.addColorStop(1, 'rgba(255, 207, 84, 0)');
    ctx.fillStyle = beam;
    ctx.fillRect(crate.x - 3.5, crate.y - 24, 7, 24);

    this.sprites.drawCargo(ctx, crate.x, crate.y, 'relic');
    ctx.restore();
  }

  // Squirming tapered alien tentacles (wide at base, razor-pointy at tip) emerging from an infested landing pad
  drawPadTentacles(ctx, tentacles, time) {
    for (const tent of tentacles) {
      if (tent.destroyed) continue;
      const hit = tent.hitFlash > 0;
      const segs = 8;
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const f = i / segs;
        const sway = Math.sin(time * tent.speed + tent.phase + f * 3.8) * (2.2 + f * 5.6)
          + Math.cos(time * (tent.speed * 0.65) + tent.phase * 1.4 - f * 2.2) * (f * 2.1);
        pts.push({
          x: tent.x + sway,
          y: tent.y + 3.5 - f * (tent.len + 3.5)
        });
      }

      // Compute smooth left/right edges tapering from wide base (3.4px) to sharp tip (0.15px)
      const leftSide = [];
      const rightSide = [];
      for (let i = 0; i <= segs; i++) {
        const f = i / segs;
        const pPrev = pts[Math.max(0, i - 1)];
        const pNext = pts[Math.min(segs, i + 1)];
        const tx = pNext.x - pPrev.x;
        const ty = pNext.y - pPrev.y;
        const len = Math.hypot(tx, ty) || 1;
        const nx = -ty / len;
        const ny = tx / len;
        const halfW = 3.4 * Math.pow(1 - f, 1.25) + 0.12;
        leftSide.push({ x: pts[i].x + nx * halfW, y: pts[i].y + ny * halfW });
        rightSide.push({ x: pts[i].x - nx * halfW, y: pts[i].y - ny * halfW });
      }

      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      // Build tapered tentacle silhouette polygon
      ctx.beginPath();
      ctx.moveTo(leftSide[0].x, leftSide[0].y);
      for (let i = 1; i <= segs; i++) ctx.lineTo(leftSide[i].x, leftSide[i].y);
      ctx.lineTo(pts[segs].x, pts[segs].y - 1.2); // Sharp pointy tip!
      for (let i = segs; i >= 0; i--) ctx.lineTo(rightSide[i].x, rightSide[i].y);
      ctx.closePath();

      const bodyGrad = ctx.createLinearGradient(tent.x, tent.y, pts[segs].x, pts[segs].y);
      if (hit) {
        bodyGrad.addColorStop(0, '#ffcf54');
        bodyGrad.addColorStop(1, '#ffffff');
      } else {
        bodyGrad.addColorStop(0, '#5a1070');
        bodyGrad.addColorStop(0.55, '#d62898');
        bodyGrad.addColorStop(1, '#ff59b4');
      }
      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = hit ? '#fff799' : '#260636';
      ctx.lineWidth = 0.9;
      ctx.fill();
      ctx.stroke();

      // Tapering neon acid-green suckers along one edge
      ctx.fillStyle = hit ? '#ffcf54' : '#b3ff4d';
      for (let i = 1; i < segs; i += 2) {
        const f = i / segs;
        const r = Math.max(0.45, 1.05 * (1 - f * 0.7));
        ctx.beginPath();
        ctx.arc(leftSide[i].x, leftSide[i].y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // HP bar above tentacle while being lasered
      if (tent.hp < tent.maxHp) {
        const tip = pts[segs];
        const bw = 11;
        const bh = 2.0;
        ctx.fillStyle = 'rgba(10, 4, 24, 0.85)';
        ctx.fillRect(tip.x - bw * 0.5, tip.y - 6.5, bw, bh);
        ctx.fillStyle = '#b3ff4d';
        ctx.fillRect(tip.x - bw * 0.5, tip.y - 6.5, bw * Math.max(0, tent.hp / tent.maxHp), bh);
      }

      ctx.restore();
    }
  }

  // Alien Drop Pod plasma bolts fired at nearby landers
  drawAlienBolts(ctx, bolts) {
    ctx.save();
    ctx.lineCap = 'round';
    for (const b of bolts) {
      const spd = Math.hypot(b.vx, b.vy) || 1;
      const tx = b.x - (b.vx / spd) * 7.5;
      const ty = b.y - (b.vy / spd) * 7.5;

      // Glowing crimson-lime plasma streak
      ctx.strokeStyle = 'rgba(255, 56, 100, 0.75)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      ctx.strokeStyle = '#d4ff6e';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(b.x, b.y, 1.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Faceted metallic ore rock formations colored to match the requested resource
  drawOreNodes(ctx, nodes, time) {
    for (const o of nodes) {
      if (o.mined) continue;
      const col = o.color || '#ff9d3b';
      const hi = o.hiColor || '#ffcf54';
      const pulse = 0.6 + Math.sin(time * 4 + o.x * 0.04) * 0.35;
      ctx.save();
      ctx.translate(o.x, o.y);

      // Matching resource beacon glow (bright & visible in dark caves)
      const glowR = 20 + pulse * 5;
      const glow = ctx.createRadialGradient(0, -5, 1.5, 0, -5, glowR);
      glow.addColorStop(0, hi);
      glow.addColorStop(0.42, col);
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.globalAlpha = 0.58 * pulse;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, -5, glowR, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      // Craggy ore rock silhouette
      ctx.fillStyle = '#3a223d';
      ctx.strokeStyle = '#14082b';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(-7.5, 0);
      ctx.lineTo(-5.8, -7.2);
      ctx.lineTo(-1.2, -10.5);
      ctx.lineTo(4.2, -8.4);
      ctx.lineTo(7.4, -2.5);
      ctx.lineTo(6.8, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Resource-colored metallic ore veins
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(-3.2, -6.5);
      ctx.lineTo(-0.8, -9.2);
      ctx.lineTo(2.4, -7.0);
      ctx.lineTo(-0.4, -4.2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = hi;
      ctx.beginPath();
      ctx.arc(3.2, -4.5, 1.45, 0, Math.PI * 2);
      ctx.arc(-2.4, -3.0, 1.2, 0, Math.PI * 2);
      ctx.fill();

      // Subtle glowing sparkle glint on the ore peak
      ctx.globalAlpha = 0.55 + 0.45 * pulse;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-0.8, -7.8, 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      if (o.hp < o.maxHp) {
        const bw = 13;
        const bh = 2.2;
        ctx.fillStyle = 'rgba(10, 4, 24, 0.85)';
        ctx.fillRect(-bw * 0.5, -14.5, bw, bh);
        ctx.fillStyle = col;
        ctx.fillRect(-bw * 0.5, -14.5, bw * Math.max(0, o.hp / o.maxHp), bh);
      }

      ctx.restore();
    }
  }

  // Jagged electric-cyan/violet lightning bolts during Electrical Storms
  drawLightningBolts(ctx, bolts) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const b of bolts) {
      const alpha = Math.max(0, 1 - b.t / b.life);
      if (!b.pts || b.pts.length < 2) continue;
      ctx.strokeStyle = `rgba(194, 107, 255, ${(0.55 * alpha).toFixed(3)})`;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(b.pts[0].x, b.pts[0].y);
      for (let i = 1; i < b.pts.length; i++) ctx.lineTo(b.pts[i].x, b.pts[i].y);
      ctx.stroke();

      ctx.strokeStyle = `rgba(180, 255, 255, ${(0.95 * alpha).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(b.pts[0].x, b.pts[0].y);
      for (let i = 1; i < b.pts.length; i++) ctx.lineTo(b.pts[i].x, b.pts[i].y);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawDustStorm(ctx, world, lander, camX, camY, viewW, viewH, ev, time, runStats) {
    const intensity = Math.max(0, Math.min(1, ev.intensity || 0));
    if (intensity <= 0.01) return;
    const S = TILE_SIZE;
    const cols = world.cols;
    const maskArr = this.terrainCache?.dustMaskY || this.terrainCache?.surfaceMaskY || world.surfaceY;
    if (!maskArr) return;

    const minTx = Math.floor((camX - 16) / S);
    const maxTx = Math.ceil((camX + viewW + 16) / S);
    const pts = [];
    for (let tx = minTx; tx <= maxTx; tx++) {
      const cx = Math.max(0, Math.min(cols - 1, tx));
      const sy = Math.min((maskArr[cx] ?? 48) * S, world.seaLevelPx);
      pts.push([tx * S, sy]);
      pts.push([(tx + 1) * S, sy]);
    }
    if (pts.length < 2) return;

    const leftX = pts[0][0];
    const rightX = pts[pts.length - 1][0];
    const skyTopY = Math.min(camY - 40, -280);

    ctx.save();
    // Clip strictly to open atmosphere ABOVE terrain & water (never over rock, ponds, ocean, or caves!)
    ctx.beginPath();
    ctx.moveTo(leftX, skyTopY);
    ctx.lineTo(rightX, skyTopY);
    for (let i = pts.length - 1; i >= 0; i--) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.closePath();
    ctx.clip();

    // Thick dusty haze fading out toward high space (-260 .. 40)
    const hazeGrad = ctx.createLinearGradient(0, -260, 0, 52 * TILE_SIZE);
    hazeGrad.addColorStop(0, 'rgba(180, 108, 66, 0)');
    hazeGrad.addColorStop(0.28, `rgba(176, 102, 62, ${(0.72 * intensity).toFixed(3)})`);
    hazeGrad.addColorStop(0.72, `rgba(148, 78, 46, ${(0.91 * intensity).toFixed(3)})`);
    hazeGrad.addColorStop(1, `rgba(110, 56, 36, ${(0.95 * intensity).toFixed(3)})`);
    ctx.fillStyle = hazeGrad;
    ctx.fillRect(leftX, Math.max(skyTopY, -260), rightX - leftX, (world.heightPx || 1000) + 300);

    // Zoom-independent world-space blowing dust sheets (fixed tileSpan so zooming never shifts them!)
    const dir = ev.dir || 1;
    const speed = 155 * dir;
    const tileSpan = 420;
    const shift = time * speed;
    const firstTile = Math.floor((leftX - shift) / tileSpan) * tileSpan;
    const lastTile = rightX - shift + tileSpan;
    ctx.fillStyle = `rgba(235, 174, 122, ${(0.28 * intensity).toFixed(3)})`;
    const localStreaks = [
      [20, -40, 120, 14],
      [180, 35, 150, 18],
      [75, 110, 110, 12],
      [260, 175, 140, 16],
      [40, 245, 165, 20],
      [220, 310, 130, 14],
      [110, 365, 145, 16]
    ];
    for (let tx0 = firstTile; tx0 <= lastTile; tx0 += tileSpan) {
      for (let k = 0; k < localStreaks.length; k++) {
        const [ox, sy, w, h] = localStreaks[k];
        const sx = tx0 + ox + shift;
        ctx.beginPath();
        ctx.roundRect(sx, sy, w, h, h * 0.5);
        ctx.fill();
      }
    }

    // Soft visibility glow around the lander so nearby piloting stays readable
    if (lander && !lander.crashed) {
      const hasLight = (runStats?.lightLevel || 0) > 0 || Boolean(runStats?.perks?.floodlight);
      const visR = hasLight ? 56 : 36;
      const lg = ctx.createRadialGradient(lander.x, lander.y, 4, lander.x, lander.y, visR);
      lg.addColorStop(0, `rgba(255, 224, 185, ${(0.24 * intensity).toFixed(3)})`);
      lg.addColorStop(1, 'rgba(255, 224, 185, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lander.x, lander.y, visR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  drawRealityFracturePortal(ctx, ev, time) {
    const r = ev.portalRadius || 0;
    if (r <= 1) return;
    const cx = ev.portalX;
    const cy = ev.portalY;

    ctx.save();
    ctx.translate(cx, cy);

    // Outer dimensional aura
    const aura = ctx.createRadialGradient(0, 0, r * 0.25, 0, 0, r * 1.65);
    aura.addColorStop(0, 'rgba(10, 4, 28, 0.92)');
    aura.addColorStop(0.55, 'rgba(168, 85, 247, 0.55)');
    aura.addColorStop(0.82, 'rgba(163, 255, 71, 0.32)');
    aura.addColorStop(1, 'rgba(0, 245, 255, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.65, 0, Math.PI * 2);
    ctx.fill();

    // Swirling dark-void rift core
    const core = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 0.92);
    core.addColorStop(0, '#ffffff');
    core.addColorStop(0.28, '#00f5ff');
    core.addColorStop(0.68, '#3b0764');
    core.addColorStop(1, '#04010d');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.88, r * 1.05, Math.sin(time * 2.5) * 0.12, 0, Math.PI * 2);
    ctx.fill();

    // Counter-rotating neon vortex rings
    ctx.save();
    ctx.rotate(time * 3.8);
    ctx.strokeStyle = '#ff2e97';
    ctx.lineWidth = 2.0;
    ctx.setLineDash([r * 0.45, r * 0.22]);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.96, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.rotate(-time * 5.2);
    ctx.strokeStyle = '#a3ff47';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([r * 0.35, r * 0.25]);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Jagged reality-fracture lightning arcs radiating around the rim
    ctx.strokeStyle = '#00f5ff';
    ctx.lineWidth = 1.2;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + time * 1.8;
      const r1 = r * 0.82;
      const r2 = r * (1.2 + Math.sin(time * 18 + k * 2.1) * 0.22);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.lineTo(Math.cos(a + 0.14) * ((r1 + r2) * 0.5), Math.sin(a + 0.14) * ((r1 + r2) * 0.5));
      ctx.lineTo(Math.cos(a - 0.06) * r2, Math.sin(a - 0.06) * r2);
      ctx.stroke();
    }

    ctx.restore();
  }

  drawMeteors(ctx, meteors) {
    for (let i = 0; i < meteors.length; i++) {
      const m = meteors[i];
      const spd = Math.hypot(m.vx, m.vy) || 1;
      const dx = -m.vx / spd;
      const dy = -m.vy / spd;
      const tailLen = m.r * 7.5;

      ctx.save();
      // Fiery Synthwave tail (hot magenta -> sunset gold -> white-hot)
      const tailG = ctx.createLinearGradient(m.x, m.y, m.x + dx * tailLen, m.y + dy * tailLen);
      tailG.addColorStop(0, 'rgba(255, 248, 210, 0.95)');
      tailG.addColorStop(0.28, 'rgba(255, 196, 64, 0.85)');
      tailG.addColorStop(0.62, 'rgba(255, 46, 151, 0.55)');
      tailG.addColorStop(1, 'rgba(130, 18, 180, 0)');
      ctx.strokeStyle = tailG;
      ctx.lineWidth = m.r * 1.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(m.x + dx * tailLen, m.y + dy * tailLen);
      ctx.stroke();

      // Radiant impact bloom around meteor head
      const bloom = ctx.createRadialGradient(m.x, m.y, m.r * 0.2, m.x, m.y, m.r * 3.2);
      bloom.addColorStop(0, 'rgba(255, 240, 180, 0.78)');
      bloom.addColorStop(0.5, 'rgba(255, 46, 151, 0.35)');
      bloom.addColorStop(1, 'rgba(255, 46, 151, 0)');
      ctx.fillStyle = bloom;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r * 3.2, 0, Math.PI * 2);
      ctx.fill();

      // Faceted glowing meteor rock core
      ctx.translate(m.x, m.y);
      ctx.rotate(m.rot);
      ctx.fillStyle = '#331047';
      ctx.strokeStyle = '#ffcf54';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(-m.r, -m.r * 0.35);
      ctx.lineTo(-m.r * 0.3, -m.r);
      ctx.lineTo(m.r * 0.85, -m.r * 0.6);
      ctx.lineTo(m.r, m.r * 0.4);
      ctx.lineTo(m.r * 0.2, m.r);
      ctx.lineTo(-m.r * 0.8, m.r * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fff5c2';
      ctx.beginPath();
      ctx.arc(0, 0, m.r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (m.hp !== undefined && m.maxHp && m.hp < m.maxHp) {
        const bw = 11;
        const bh = 2.0;
        ctx.fillStyle = 'rgba(10, 4, 24, 0.85)';
        ctx.fillRect(m.x - bw * 0.5, m.y - m.r - 5.5, bw, bh);
        ctx.fillStyle = '#00f5ff';
        ctx.fillRect(m.x - bw * 0.5, m.y - m.r - 5.5, bw * Math.max(0, m.hp / m.maxHp), bh);
      }
    }
  }

  drawParticles(ctx, particles, world) {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      // Environmental ambient particles only render in open air — never over solid terrain!
      if (p.ambient && world) {
        const tx = Math.floor(p.x / TILE_SIZE);
        const ty = Math.floor(p.y / TILE_SIZE);
        if (world.getTile(tx, ty) !== TILE.AIR) continue;
      }
      let alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      if (p.ambient && p.y < 140) {
        // Fade atmospheric particles smoothly to 0 as altitude climbs toward space!
        const atmoFade = Math.max(0, Math.min(1, (p.y + 100) / 240));
        alpha *= atmoFade;
        if (alpha <= 0.01) continue;
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.shape === 'leaf') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot || 0);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size * 1.15, p.size * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'rain') {
        ctx.strokeStyle = p.color || '#ffe64d';
        ctx.lineWidth = p.size || 0.9;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - (p.vx || 0) * 0.032, p.y - (p.vy || 200) * 0.032);
        ctx.stroke();
      } else if (p.shape === 'coconut') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot || 0);
        ctx.fillStyle = '#5c2046';
        ctx.strokeStyle = '#14082b';
        ctx.lineWidth = 0.45;
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Warm sunset highlight on coconut
        ctx.fillStyle = '#ff6bb5';
        ctx.beginPath();
        ctx.arc(-p.size * 0.28, -p.size * 0.28, p.size * 0.35, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        const radius = p.ambient ? p.size * 0.6 : p.size * 0.65 + (1 - alpha) * 0.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  getSurfaceProfilePts(world, camX, viewW, yOffsetPx = 0) {
    const S = TILE_SIZE;
    const cols = world.cols;
    const maskArr = this.terrainCache?.surfaceMaskY || world.surfaceY;
    const minTx = Math.floor((camX - 16) / S);
    const maxTx = Math.ceil((camX + viewW + 16) / S);
    const pts = [];
    for (let tx = minTx; tx <= maxTx; tx++) {
      const cx = Math.max(0, Math.min(cols - 1, tx));
      const sy = (maskArr[cx] ?? 48) * S + yOffsetPx;
      pts.push([tx * S, sy]);
      pts.push([(tx + 1) * S, sy]);
    }
    return pts;
  }

  drawUndergroundParallax(ctx, cssW, cssH, world, camX, camY, viewW, viewH, worldToCss, time, theme) {
    const pts = this.getSurfaceProfilePts(world, camX, viewW, 2);
    if (pts.length < 2) return;

    const cbctx = this.cbctx;
    const cw = this.caveBgCanvas.width;
    const ch = this.caveBgCanvas.height;
    const ratio = cw / cssW;

    const leftX = pts[0][0];
    const rightX = pts[pts.length - 1][0];
    const topY = camY - 30;
    const botY = camY + viewH + 40;

    const cp = theme.caveParallax || {
      void: '#050817',
      farPillar: '#1f4166',
      midWall: '#14233d',
      rim: 'rgba(105, 130, 158, 0.58)',
      floor: '#0b1c26'
    };

    cbctx.clearRect(0, 0, cw, ch);
    cbctx.save();
    cbctx.scale(worldToCss * ratio, worldToCss * ratio);
    cbctx.translate(-camX, -camY);

    // 1. Deepest cavern void
    cbctx.fillStyle = cp.void;
    cbctx.fillRect(leftX, topY, rightX - leftX, botY - topY);

    // Anchor parallax strictly to camera CENTER (not top-left camX/camY) so zooming never shifts the backdrop!
    const camCenterX = camX + viewW * 0.5;
    const camCenterY = camY + viewH * 0.5;
    const lips = this.terrainCache?.sinkholeLips;
    const lowestLipY = lips && lips.length > 0
      ? Math.max(...lips.map((lp) => lp.y))
      : 48 * TILE_SIZE;
    const refCamY = lowestLipY + 160;

    // 2. Far parallax layer (0.22x H, 0.30x V): distant vertical jagged rock pillars & lower crags
    const farSpan = 190;
    const farShiftX = camCenterX * 0.78;
    const farShiftY = (camCenterY - refCamY) * 0.70;
    const firstFar = Math.floor((leftX - farShiftX) / farSpan) * farSpan;
    const lastFar = rightX - farShiftX + farSpan;
    const farBaseY = lowestLipY + 18 * TILE_SIZE + farShiftY;
    cbctx.fillStyle = cp.farPillar;
    for (let px = firstFar; px <= lastFar; px += farSpan) {
      const wx = px + farShiftX;
      const pw = 22 + Math.abs(Math.sin(px * 0.017)) * 18;
      cbctx.beginPath();
      cbctx.moveTo(wx - pw * 0.7, botY);
      cbctx.lineTo(wx - pw * 0.5, farBaseY - 40);
      cbctx.lineTo(wx - pw * 0.85, farBaseY - 95);
      cbctx.lineTo(wx - pw * 0.45, topY);
      cbctx.lineTo(wx + pw * 0.55, topY);
      cbctx.lineTo(wx + pw * 0.8, farBaseY - 85);
      cbctx.lineTo(wx + pw * 0.45, farBaseY - 35);
      cbctx.lineTo(wx + pw * 0.75, botY);
      cbctx.closePath();
      cbctx.fill();

      const rx = wx + farSpan * 0.5;
      cbctx.beginPath();
      cbctx.moveTo(rx - 52, botY);
      cbctx.lineTo(rx - 30, farBaseY + 12);
      cbctx.lineTo(rx - 12, farBaseY - 18);
      cbctx.lineTo(rx + 6, farBaseY + 4);
      cbctx.lineTo(rx + 26, farBaseY - 10);
      cbctx.lineTo(rx + 48, botY);
      cbctx.closePath();
      cbctx.fill();
    }

    // 3. Midground vaulted cavern wall meeting the lowest cave entrance (0.42x H, 0.48x V)
    const midSpan = 240;
    const midShiftX = camCenterX * 0.58;
    const midShiftY = (camCenterY - refCamY) * 0.52;
    const firstMid = Math.floor((leftX - midShiftX) / midSpan) * midSpan;
    const lastMid = rightX - midShiftX + midSpan;
    const archCeilY = lowestLipY + midShiftY;
    const archFloorY = lowestLipY + 26 * TILE_SIZE + midShiftY;

    cbctx.fillStyle = cp.midWall;
    cbctx.fillRect(leftX, topY, rightX - leftX, Math.max(0, archCeilY - topY));
    cbctx.fillRect(leftX, archFloorY, rightX - leftX, Math.max(0, botY - archFloorY));

    for (let px = firstMid; px <= lastMid; px += midSpan) {
      const wx = px + midShiftX;
      const j1 = Math.sin(px * 0.031) * 10;
      const j2 = Math.cos(px * 0.047) * 8;
      cbctx.fillStyle = cp.midWall;
      cbctx.beginPath();
      cbctx.moveTo(wx - 42, archCeilY - 6);
      cbctx.lineTo(wx - 28 + j1, archCeilY + 26);
      cbctx.lineTo(wx - 36 + j2, archCeilY + 74);
      cbctx.lineTo(wx - 24 - j1, archCeilY + 126);
      cbctx.lineTo(wx - 34, archFloorY - 28);
      cbctx.lineTo(wx - 54, archFloorY + 6);
      cbctx.lineTo(wx + 52, archFloorY + 6);
      cbctx.lineTo(wx + 32, archFloorY - 34);
      cbctx.lineTo(wx + 38 - j2, archCeilY + 118);
      cbctx.lineTo(wx + 26 + j1, archCeilY + 68);
      cbctx.lineTo(wx + 36, archCeilY + 22);
      cbctx.lineTo(wx + 44, archCeilY - 6);
      cbctx.closePath();
      cbctx.fill();

      cbctx.strokeStyle = cp.rim;
      cbctx.lineWidth = 1.6;
      cbctx.beginPath();
      cbctx.moveTo(wx + 44, archCeilY - 4);
      cbctx.lineTo(wx + 36, archCeilY + 22);
      cbctx.lineTo(wx + 26 + j1, archCeilY + 68);
      cbctx.lineTo(wx + 38 - j2, archCeilY + 118);
      cbctx.lineTo(wx + 32, archFloorY - 34);
      cbctx.lineTo(wx + 52, archFloorY + 2);
      cbctx.stroke();

      const sx = wx + midSpan * 0.5;
      cbctx.fillStyle = cp.midWall;
      cbctx.beginPath();
      cbctx.moveTo(sx - 28, archFloorY + 6);
      cbctx.lineTo(sx - 18, archFloorY - 32 + j2);
      cbctx.lineTo(sx - 4, archFloorY - 44 + j1);
      cbctx.lineTo(sx + 10, archFloorY - 24);
      cbctx.lineTo(sx + 24, archFloorY + 6);
      cbctx.closePath();
      cbctx.fill();

      cbctx.strokeStyle = cp.rim;
      cbctx.lineWidth = 1.3;
      cbctx.beginPath();
      cbctx.moveTo(sx - 28, archFloorY + 2);
      cbctx.lineTo(sx - 18, archFloorY - 32 + j2);
      cbctx.lineTo(sx - 4, archFloorY - 44 + j1);
      cbctx.stroke();
    }

    // 4. Foreground jagged cavern floor ridge (0.60x H, 0.62x V)
    const fgSpan = 96;
    const fgShiftX = camCenterX * 0.40;
    const fgShiftY = (camCenterY - refCamY) * 0.38;
    const firstFg = Math.floor((leftX - fgShiftX) / fgSpan) * fgSpan;
    const lastFg = rightX - fgShiftX + fgSpan;
    const fgBaseY = lowestLipY + 34 * TILE_SIZE + fgShiftY;
    cbctx.fillStyle = cp.floor;
    cbctx.beginPath();
    cbctx.moveTo(leftX, botY);
    for (let px = firstFg; px <= lastFg; px += fgSpan * 0.5) {
      const wx = px + fgShiftX;
      const bump = Math.sin(px * 0.043) * 14 + Math.cos(px * 0.091) * 7;
      cbctx.lineTo(wx, fgBaseY + bump);
    }
    cbctx.lineTo(rightX, botY);
    cbctx.closePath();
    cbctx.fill();

    // 5. Erase everything strictly above the exact stepped terrain surface (solid dark cavern right up to the back lip!)
    cbctx.globalCompositeOperation = 'destination-out';
    cbctx.fillStyle = '#ffffff';
    cbctx.beginPath();
    cbctx.moveTo(leftX, topY);
    for (let i = 0; i < pts.length; i++) {
      cbctx.lineTo(pts[i][0], pts[i][1]);
    }
    cbctx.lineTo(rightX, topY);
    cbctx.closePath();
    cbctx.fill();

    cbctx.restore();

    // Composite underground parallax onto main world-space canvas
    ctx.drawImage(this.caveBgCanvas, camX, camY, viewW, viewH);

    // 6. Draw darkened, faded "back-of-the-hole" terrain surface lip across each sinkhole entrance!
    if (lips && lips.length > 0) {
      ctx.save();
      for (let i = 0; i < lips.length; i++) {
        const lip = lips[i];
        if (lip.x + lip.w < leftX || lip.x > rightX) continue;
        // Same 4-layer turf cap structure as foreground terrain, darkened & softened so it reads as the far rim
        ctx.fillStyle = theme.turfCap.shadow;
        ctx.fillRect(lip.x - 0.5, lip.y + 3.0, lip.w + 1.0, 2.8);
        ctx.fillStyle = theme.turfCap.deep;
        ctx.fillRect(lip.x - 0.5, lip.y + 1.8, lip.w + 1.0, 2.2);
        ctx.fillStyle = theme.turfCap.mid;
        ctx.fillRect(lip.x - 0.5, lip.y + 0.0, lip.w + 1.0, 2.2);
        ctx.fillStyle = theme.turfCap.hi;
        ctx.fillRect(lip.x, lip.y - 0.2, lip.w, 0.9);
        // Darken & mute the back-lip turf so it sits cleanly behind the bright foreground cliffs
        ctx.fillStyle = 'rgba(7, 3, 18, 0.48)';
        ctx.fillRect(lip.x - 0.6, lip.y - 0.4, lip.w + 1.2, 6.2);
      }
      ctx.restore();
    }
  }

  drawCaveLighting(ctx, cssW, cssH, lander, camX, camY, viewW, viewH, worldToCss, surfaceLinePx, runStats, world, time, state = null) {
    const lctx = this.lctx;
    const lw = this.lightCanvas.width;
    const lh = this.lightCanvas.height;
    const ratio = lw / cssW;

    lctx.clearRect(0, 0, lw, lh);
    // Dynamic terrain-hugging underground darkness that fades smoothly below world.surfaceY regardless of zoom!
    const hasFloodlight = (runStats.lightLevel || 0) > 0 || Boolean(runStats.perks.floodlight);
    const darkness = hasFloodlight ? 0.86 : 0.96;

    lctx.save();
    lctx.scale(worldToCss * ratio, worldToCss * ratio);
    lctx.translate(-camX, -camY);

    const botY = camY + (lh / (worldToCss * ratio)) + 40;
    const pts = world?.surfaceY ? this.getSurfaceProfilePts(world, camX, viewW, 1.8 * TILE_SIZE) : null;

    if (pts && pts.length >= 2) {
      const BANDS = 10;
      const BAND_H = 14;
      for (let k = 0; k < BANDS; k++) {
        const y0 = k * BAND_H;
        const y1 = (k + 1) * BAND_H;
        const alpha = darkness * ((k + 0.5) / BANDS);
        lctx.fillStyle = `rgba(4, 1, 14, ${alpha.toFixed(3)})`;
        lctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          if (i === 0) lctx.moveTo(pts[i][0], pts[i][1] + y0);
          else lctx.lineTo(pts[i][0], pts[i][1] + y0);
        }
        for (let i = pts.length - 1; i >= 0; i--) {
          lctx.lineTo(pts[i][0], pts[i][1] + y1);
        }
        lctx.closePath();
        lctx.fill();
      }

      const fullOffset = BANDS * BAND_H;
      lctx.fillStyle = `rgba(4, 1, 14, ${darkness.toFixed(3)})`;
      lctx.beginPath();
      lctx.moveTo(pts[0][0], botY);
      for (let i = 0; i < pts.length; i++) {
        lctx.lineTo(pts[i][0], pts[i][1] + fullOffset);
      }
      lctx.lineTo(pts[pts.length - 1][0], botY);
      lctx.closePath();
      lctx.fill();
    } else {
      const fadeTopY = surfaceLinePx;
      const fadeBotY = surfaceLinePx + 150;
      const leftX = camX - 20;
      const spanW = (lw / (worldToCss * ratio)) + 40;
      const fadeGrad = lctx.createLinearGradient(0, fadeTopY, 0, fadeBotY);
      fadeGrad.addColorStop(0, 'rgba(4, 1, 14, 0)');
      fadeGrad.addColorStop(1, `rgba(4, 1, 14, ${darkness.toFixed(3)})`);
      lctx.fillStyle = fadeGrad;
      lctx.fillRect(leftX, fadeTopY, spanW, fadeBotY - fadeTopY);

      if (botY > fadeBotY) {
        lctx.fillStyle = `rgba(4, 1, 14, ${darkness.toFixed(3)})`;
        lctx.fillRect(leftX, fadeBotY, spanW, botY - fadeBotY);
      }
    }

    lctx.globalCompositeOperation = 'destination-out';

    if (!hasFloodlight) {
      // No floodlight installed yet: tight dim cockpit glow around the lander
      const dimR = 22;
      const gDim = lctx.createRadialGradient(lander.x, lander.y, 3, lander.x, lander.y, dimR);
      gDim.addColorStop(0, 'rgba(255,255,255,0.62)');
      gDim.addColorStop(0.55, 'rgba(255,255,255,0.22)');
      gDim.addColorStop(1, 'rgba(255,255,255,0)');
      lctx.fillStyle = gDim;
      lctx.beginPath();
      lctx.arc(lander.x, lander.y, dimR, 0, Math.PI * 2);
      lctx.fill();
    } else {
      const lightTier = (runStats.lightLevel || 0) + (runStats.perks.floodlight ? 1.4 : 0);
      const lightScale = 0.88 + lightTier * 0.24;

      const haloR = 52 * lightScale;
      const g1 = lctx.createRadialGradient(lander.x, lander.y, 8, lander.x, lander.y, haloR);
      g1.addColorStop(0, 'rgba(255,255,255,1)');
      g1.addColorStop(0.65, 'rgba(255,255,255,0.65)');
      g1.addColorStop(1, 'rgba(255,255,255,0)');
      lctx.fillStyle = g1;
      lctx.beginPath();
      lctx.arc(lander.x, lander.y, haloR, 0, Math.PI * 2);
      lctx.fill();

      // Upgraded Cave Floodlight Spotlight Cone!
      lctx.save();
      lctx.translate(lander.x, lander.y);
      lctx.rotate(lander.angle);
      const coneLen = 104 * lightScale;
      const coneW = 54 * lightScale;
      const g2 = lctx.createLinearGradient(0, 4, 0, coneLen);
      g2.addColorStop(0, 'rgba(255,255,255,0.96)');
      g2.addColorStop(1, 'rgba(255,255,255,0)');
      lctx.fillStyle = g2;
      lctx.beginPath();
      lctx.moveTo(-6, 4);
      lctx.lineTo(6, 4);
      lctx.lineTo(coneW, coneLen);
      lctx.lineTo(-coneW, coneLen);
      lctx.closePath();
      lctx.fill();
      lctx.restore();
    }

    // Firing thrusters cast a modest exhaust glow in dark caves!
    const thrustGlow = Math.max(lander.leftFlame || 0, lander.rightFlame || 0);
    if (thrustGlow > 0.04) {
      const sin = Math.sin(lander.angle);
      const cos = Math.cos(lander.angle);
      const gx = lander.x - sin * 9;
      const gy = lander.y + cos * 9;
      const tr = 26 + thrustGlow * 16;
      const gt = lctx.createRadialGradient(gx, gy, 2, gx, gy, tr);
      gt.addColorStop(0, `rgba(255,255,255,${(0.75 * thrustGlow).toFixed(2)})`);
      gt.addColorStop(0.5, `rgba(255,255,255,${(0.35 * thrustGlow).toFixed(2)})`);
      gt.addColorStop(1, 'rgba(255,255,255,0)');
      lctx.fillStyle = gt;
      lctx.beginPath();
      lctx.arc(gx, gy, tr, 0, Math.PI * 2);
      lctx.fill();
    }

    for (const beam of world.skylightBeams) {
      const by = (beam.topY + beam.bottomY) * 0.5;
      const br = 82;
      const gb = lctx.createRadialGradient(beam.x, by, 10, beam.x, by, br);
      gb.addColorStop(0, 'rgba(255,255,255,0.82)');
      gb.addColorStop(1, 'rgba(255,255,255,0)');
      lctx.fillStyle = gb;
      lctx.beginPath();
      lctx.arc(beam.x, by, br, 0, Math.PI * 2);
      lctx.fill();
    }

    for (const pad of world.pads) {
      if (!pad.isCave) continue;
      // Soft pad deck visibility
      const gp = lctx.createRadialGradient(pad.x, pad.y - 8, 4, pad.x, pad.y - 8, 42);
      gp.addColorStop(0, 'rgba(255,255,255,0.72)');
      gp.addColorStop(1, 'rgba(255,255,255,0)');
      lctx.fillStyle = gp;
      lctx.beginPath();
      lctx.arc(pad.x, pad.y - 8, 42, 0, Math.PI * 2);
      lctx.fill();

      // Emissive Outpost Dome: punch full-brightness cutout directly over the dome so it glows through cave darkness!
      const domeCx = pad.domeSide === -1 ? pad.leftPx - 19 : pad.rightPx + 19;
      const domeCy = pad.y - 6;
      const gd = lctx.createRadialGradient(domeCx, domeCy, 9, domeCx, domeCy, 46);
      gd.addColorStop(0, 'rgba(255,255,255,1)');
      gd.addColorStop(0.55, 'rgba(255,255,255,0.88)');
      gd.addColorStop(1, 'rgba(255,255,255,0)');
      lctx.fillStyle = gd;
      lctx.beginPath();
      lctx.arc(domeCx, domeCy, 46, 0, Math.PI * 2);
      lctx.fill();

      // Emissive blinking pad beacon lights: punch small bright cutouts so they shine & cast light in caves!
      const blinkOn = Math.sin(time * 5.5) > 0;
      const beaconR = blinkOn ? 15 : 9;
      const beaconAlpha = blinkOn ? 0.92 : 0.45;
      for (const bx of [pad.leftPx - 1.5, pad.rightPx + 1.5]) {
        const by = pad.y - 7.6;
        const gb = lctx.createRadialGradient(bx, by, 1.5, bx, by, beaconR);
        gb.addColorStop(0, 'rgba(255,255,255,1)');
        gb.addColorStop(0.4, `rgba(255,255,255,${beaconAlpha})`);
        gb.addColorStop(1, 'rgba(255,255,255,0)');
        lctx.fillStyle = gb;
        lctx.beginPath();
        lctx.arc(bx, by, beaconR, 0, Math.PI * 2);
        lctx.fill();
      }
    }

    for (const c of world.collectibles) {
      if (c.collected) continue;
      const cr = 18 + Math.sin(time * 4 + c.bobPhase) * 2.5;
      const gc = lctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, cr);
      gc.addColorStop(0, 'rgba(255,255,255,0.78)');
      gc.addColorStop(1, 'rgba(255,255,255,0)');
      lctx.fillStyle = gc;
      lctx.beginPath();
      lctx.arc(c.x, c.y, cr, 0, Math.PI * 2);
      lctx.fill();
    }

    // Crystal outcrops are emitters: punch their own light out of the darkness mask so the
    // shards and their bloom stay fully lit no matter how deep the cave is.
    const visW = cssW / worldToCss;
    const visH = cssH / worldToCss;
    for (const p of world.props) {
      if (p.type !== 'crystal_cluster' || p.harvested) continue;
      if (p.x < camX - 60 || p.x > camX + visW + 60 || p.y < camY - 60 || p.y > camY + visH + 60) continue;
      const sc = p.scale ?? 1;
      const gx = p.x + 4;
      const gy = p.y - 8 * sc;
      const cr = 16 + 17 * sc;
      const gc = lctx.createRadialGradient(gx, gy, 1, gx, gy, cr);
      gc.addColorStop(0, 'rgba(255,255,255,1)');
      gc.addColorStop(0.5, 'rgba(255,255,255,0.68)');
      gc.addColorStop(1, 'rgba(255,255,255,0)');
      lctx.fillStyle = gc;
      lctx.beginPath();
      lctx.arc(gx, gy, cr, 0, Math.PI * 2);
      lctx.fill();
    }

    // Spawnable ore clusters (ore delivery missions) emit light so they're clearly visible in dark caves
    if (state?.oreNodes && state.oreNodes.length > 0) {
      for (const o of state.oreNodes) {
        if (o.mined) continue;
        if (o.x < camX - 60 || o.x > camX + visW + 60 || o.y < camY - 60 || o.y > camY + visH + 60) continue;
        const pulse = 0.78 + Math.sin(time * 4 + o.x * 0.04) * 0.22;
        const gx = o.x;
        const gy = o.y - 5;
        const or = 28 + pulse * 8;
        const go = lctx.createRadialGradient(gx, gy, 2, gx, gy, or);
        go.addColorStop(0, 'rgba(255,255,255,1)');
        go.addColorStop(0.5, 'rgba(255,255,255,0.75)');
        go.addColorStop(1, 'rgba(255,255,255,0)');
        lctx.fillStyle = go;
        lctx.beginPath();
        lctx.arc(gx, gy, or, 0, Math.PI * 2);
        lctx.fill();
      }
    }

    // Soft bioluminescent shimmer over cave ponds & waterfalls so underground lagoons glow invitingly
    if (world.caveWaterGlows) {
      for (const gw of world.caveWaterGlows) {
        const gp = lctx.createRadialGradient(gw.x, gw.y, 5, gw.x, gw.y, gw.r);
        gp.addColorStop(0, 'rgba(255,255,255,0.62)');
        gp.addColorStop(1, 'rgba(255,255,255,0)');
        lctx.fillStyle = gp;
        lctx.beginPath();
        lctx.arc(gw.x, gw.y, gw.r, 0, Math.PI * 2);
        lctx.fill();
      }
    }

    // Crates: blinking emissive beacon light cutout in cave darkness
    if (state) {
      const punchCrateLight = (cx, cy, phase) => {
        const blink = Math.sin(time * 5.2 + phase) > 0;
        const r = blink ? 19 : 7.5;
        const a = blink ? 0.92 : 0.35;
        const g = lctx.createRadialGradient(cx, cy, 1, cx, cy, r);
        g.addColorStop(0, `rgba(255,255,255,${a})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        lctx.fillStyle = g;
        lctx.beginPath();
        lctx.arc(cx, cy, r, 0, Math.PI * 2);
        lctx.fill();
      };
      for (const obj of state.worldObjects || []) {
        if (obj.attached || !this.isCrateObject(obj)) continue;
        if (obj.x < camX - 40 || obj.x > camX + visW + 40 || obj.y < camY - 40 || obj.y > camY + visH + 40) continue;
        punchCrateLight(obj.x, obj.y, obj.x * 0.15);
      }
      if (state.cargoBody?.active && this.isCrateObject(state.attachedObj)) {
        punchCrateLight(state.cargoBody.x, state.cargoBody.y, 0.7);
      }

      // Lasers (harvest, combat & point-defense): emit light along the beam & impact point!
      const allBeams = [...(state.harvestBeams || []), ...(state.defenseBeams || [])];
      for (const b of allBeams) {
        const prog = Math.min(1, b.t / b.life);
        const a = 0.85 * (1 - prog * 0.45);
        lctx.strokeStyle = `rgba(255,255,255,${(a * 0.55).toFixed(3)})`;
        lctx.lineWidth = 20;
        lctx.lineCap = 'round';
        lctx.beginPath();
        lctx.moveTo(b.x0, b.y0);
        lctx.lineTo(b.x1, b.y1);
        lctx.stroke();

        const ir = 26 + prog * 6;
        const gi = lctx.createRadialGradient(b.x1, b.y1, 2, b.x1, b.y1, ir);
        gi.addColorStop(0, `rgba(255,255,255,${a.toFixed(3)})`);
        gi.addColorStop(1, 'rgba(255,255,255,0)');
        lctx.fillStyle = gi;
        lctx.beginPath();
        lctx.arc(b.x1, b.y1, ir, 0, Math.PI * 2);
        lctx.fill();
      }
    }

    lctx.restore();
    lctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.lightCanvas, 0, 0, cssW, cssH);
  }

  drawPopups(ctx, popups) {
    for (const pop of popups) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, pop.life / pop.maxLife));
      this.drawWorldLabel(ctx, pop.text, pop.x, pop.y, pop.color, 5.4);
      ctx.restore();
    }
  }

  drawWorldLabel(ctx, text, x, y, color, size = 5.2) {
    ctx.save();
    ctx.font = `800 ${size}px "Segoe UI", system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = size * 0.36;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(11, 4, 28, 0.9)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  drawVectorHUD(ctx, w, h, state, camX, camY, worldToCss) {
    const { lander, activeMission, world, time, runStats, camera, meteorStorm } = state;
    const theme = getWorldTheme(state.worldThemeId);
    if (world && (!this.terrainCache || this.terrainCache.themeId !== theme.id)) {
      this.bakeWorldTerrain(world, theme.id);
    }

    const zoom = camera.zoom || 1.0;

    const hudScale = Math.max(1.0, Math.min(1.65, Math.min(w, h) / 680));

    // Dramatic pulsing atmospheric magenta-red rim alert during meteor storms!
    if (meteorStorm && (meteorStorm.phase === 'warning' || meteorStorm.phase === 'active')) {
      const pulse = 0.5 + 0.5 * Math.sin(time * (meteorStorm.phase === 'warning' ? 10 : 5));
      ctx.save();
      const rim = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.3, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      rim.addColorStop(0, 'rgba(255, 36, 110, 0)');
      rim.addColorStop(1, `rgba(255, 36, 110, ${(0.08 + pulse * 0.12).toFixed(3)})`);
      ctx.fillStyle = rim;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();

      const stormText = meteorStorm.phase === 'warning'
        ? `☄ METEOR STORM IN ${Math.ceil(meteorStorm.timer)}S`
        : `☄ METEOR STORM · ${Math.ceil(meteorStorm.timer)}S`;
      this.drawHudText(ctx, stormText, w * 0.5, h - Math.round(84 * hudScale), pulse > 0.5 ? '#ffcf54' : '#ff3864', 'center', Math.round(12 * hudScale));
    } else if (state.activeEvent && state.activeEvent.type === 'gravity_storm') {
      const ev = state.activeEvent;
      const pulse = 0.55 + Math.sin(time * 9) * 0.45;
      const gTxt = ev.phase === 'warning'
        ? `⚡ GRAVITY STORM INBOUND (${Math.ceil(ev.timer)}s) ⚡`
        : `⚡ ZERO-G GRAVITY STORM ACTIVE (${Math.ceil(ev.timer)}s) ⚡`;
      this.drawHudText(ctx, gTxt, w * 0.5, h - Math.round(84 * hudScale), pulse > 0.5 ? '#c26bff' : '#00f5ff', 'center', Math.round(12 * hudScale));
    } else if (state.activeEvent && state.activeEvent.type === 'electrical_storm') {
      const ev = state.activeEvent;
      const pulse = 0.55 + Math.sin(time * 11) * 0.45;
      const eTxt = ev.phase === 'warning'
        ? `⚡ ELECTRICAL STORM INBOUND (${Math.ceil(ev.timer)}s) ⚡`
        : `⚡ ELECTRICAL STORM ACTIVE (${Math.ceil(ev.timer)}s) ⚡`;
      this.drawHudText(ctx, eTxt, w * 0.5, h - Math.round(84 * hudScale), pulse > 0.5 ? '#00f5ff' : '#c26bff', 'center', Math.round(12 * hudScale));
    }
    if (lander.empTimer > 0) {
      this.drawHudText(ctx, '⚡ EMP: SYSTEMS OFFLINE ⚡', w * 0.5, h - Math.round(104 * hudScale), '#ff3864', 'center', Math.round(12 * hudScale));
    }

    // 1. Sleek Top-Middle Telemetry Pod (Fuel, Hull, Touchdown Status)
    // On wide landscape/foldable screens, sits right at top-center between left & right HUD pills;
    // on narrow portrait phones, sits cleanly beneath the top pills so nothing overlaps!
    const isNarrow = w < 780;
    const cx = w * 0.5;
    const baseBarW = w < 620 ? Math.max(76, Math.min(116, w * 0.30)) : Math.max(82, Math.min(118, w * 0.15));
    const barW = Math.round(baseBarW * hudScale);
    const gap = Math.round(14 * hudScale);
    const barH = Math.round(9 * hudScale);
    let podTop = Math.round(8 * hudScale);
    if (isNarrow) {
      const hudEl = document.getElementById('hud-top');
      const hudBot = hudEl ? hudEl.getBoundingClientRect().bottom : 38;
      podTop = Math.max(42, Math.ceil(hudBot) + 6);
    }
    const barY = podTop + Math.round(18 * hudScale);

    const clusterW = barW * 2 + gap + Math.round(24 * hudScale);
    ctx.save();
    ctx.fillStyle = 'rgba(14, 5, 34, 0.76)';
    ctx.strokeStyle = 'rgba(255, 46, 151, 0.48)';
    ctx.lineWidth = 1.35 * hudScale;
    ctx.beginPath();
    ctx.roundRect(cx - clusterW * 0.5, podTop, clusterW, Math.round(44 * hudScale), Math.round(13 * hudScale));
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Fuel Bar (Sunset Gold -> Hot Magenta!)
    const fuelX = cx - gap * 0.5 - barW;
    const fuelPct = Math.max(0, Math.min(1, lander.fuel / lander.maxFuel));
    const lowFuel = fuelPct < 0.22 && Math.floor(time * 8) % 2 === 0;
    this.drawVectorBar(ctx, fuelX, barY, barW, barH, fuelPct, lowFuel ? '#ff3864' : '#ffdf6b', lowFuel ? '#990f34' : '#ff2e97');
    this.drawHudText(ctx, 'FUEL', fuelX + 2, barY - Math.round(8 * hudScale), lowFuel ? '#ff3864' : '#ffcf54', 'left', Math.round(9.5 * hudScale));

    // Hull Bar (Laser Mint -> Electric Cyan!)
    const hullX = cx + gap * 0.5;
    const hullPct = Math.max(0, Math.min(1, lander.hull / lander.maxHull));
    const hullHi = hullPct > 0.5 ? '#7dffdf' : hullPct > 0.25 ? '#ffcf54' : '#ff3864';
    const hullLo = hullPct > 0.5 ? '#00b89c' : hullPct > 0.25 ? '#e05020' : '#990f34';
    this.drawVectorBar(ctx, hullX, barY, barW, barH, hullPct, hullHi, hullLo);
    this.drawHudText(ctx, 'HULL', hullX + barW - 2, barY - Math.round(8 * hudScale), hullHi, 'right', Math.round(9.5 * hudScale));

    // Touchdown Status (inside bottom of top-middle pod)
    const speed = Math.hypot(lander.vx, lander.vy);
    const safeAngle = Math.abs(lander.angle) <= lander.safeLandingAngle;
    const isSafe = speed <= lander.safeLandingSpeed && safeAngle;
    const spdCol = isSafe ? '#00ffaa' : speed <= lander.safeLandingSpeed * 1.45 ? '#ffcf54' : '#ff3864';
    const statusTxt = lander.landedPad ? 'DOCKED' : lander.landedGround ? 'LANDED' : isSafe ? 'LAND OK' : 'FAST!';
    const statusCol = lander.landedPad ? '#00f5ff' : lander.landedGround ? '#00ffaa' : spdCol;
    this.drawHudText(ctx, statusTxt, cx, podTop + Math.round(36 * hudScale), statusCol, 'center', Math.round(10 * hudScale));

    // Free-cam / Zoom readout pill (neatly at bottom-center when scouting or zoomed)
    if (camera.freeLook || Math.abs(zoom - 1.0) > 0.04) {
      const zTxt = `${camera.freeLook ? 'PAN · ' : ''}${zoom.toFixed(1)}×`;
      this.drawHudText(ctx, zTxt, cx, h - Math.round(18 * hudScale), '#00f5ff', 'center', Math.round(11 * hudScale));
    }

    // Volatile Dynamite / Fragile Cargo / Water Siphon Bar at bottom-center
    if (activeMission && activeMission.type === 'water_haul' && !activeMission.pickedUp && (activeMission.waterProgress || 0) > 0) {
      const wp = Math.max(0, Math.min(1, activeMission.waterProgress || 0));
      const cw = Math.round(116 * hudScale);
      const cyCargo = camera.freeLook || Math.abs(zoom - 1.0) > 0.04 ? h - Math.round(38 * hudScale) : h - Math.round(22 * hudScale);
      this.drawVectorBar(ctx, cx - cw * 0.5, cyCargo, cw, Math.round(7 * hudScale), wp, '#00f5ff', '#007ea7');
      this.drawHudText(ctx, 'SIPHONING WATER', cx, cyCargo - Math.round(8 * hudScale), '#8cf8ff', 'center', Math.round(9 * hudScale));
    } else if (activeMission && activeMission.pickedUp && activeMission.explosive) {
      const cyCargo = camera.freeLook || Math.abs(zoom - 1.0) > 0.04 ? h - Math.round(38 * hudScale) : h - Math.round(22 * hudScale);
      const pulseCol = Math.sin(time * 12) > 0 ? '#ff3864' : '#ffcf54';
      this.drawHudText(ctx, '⚠ VOLATILE DYNAMITE · ZERO IMPACTS', cx, cyCargo - 4, pulseCol, 'center', Math.round(10 * hudScale));
    } else if (activeMission && activeMission.pickedUp && activeMission.fragile) {
      const integ = Math.max(0, Math.min(1, activeMission.integrity / 100));
      const cw = Math.round(116 * hudScale);
      const cyCargo = camera.freeLook || Math.abs(zoom - 1.0) > 0.04 ? h - Math.round(38 * hudScale) : h - Math.round(22 * hudScale);
      this.drawVectorBar(ctx, cx - cw * 0.5, cyCargo, cw, Math.round(7 * hudScale), integ, integ > 0.5 ? '#00ffaa' : '#ff3864', integ > 0.5 ? '#008c7a' : '#990f34');
      this.drawHudText(ctx, 'CARGO INTEGRITY', cx, cyCargo - Math.round(8 * hudScale), '#b5ffea', 'center', Math.round(9 * hudScale));
    }

    // Glowing Floating Synthwave Waypoint Chevrons (Mission targets + Alien Pods / Tentacle Pads)
    const drawEdgeChevron = (pt, label, col) => {
      if (!pt) return;
      const tx = (pt.x - camX) * worldToCss;
      const ty = (pt.y - 10 - camY) * worldToCss;
      const onScreen = tx > 24 && tx < w - 24 && ty > 68 && ty < h - 78;
      if (onScreen) return;

      const dx = pt.x - camera.x;
      const dy = pt.y - camera.y;
      const dist = Math.round(Math.hypot(pt.x - lander.x, pt.y - lander.y) / 8);
      const ang = Math.atan2(dy, dx);
      const marginX = 34 * hudScale;
      const marginTop = 94 * hudScale;
      const marginBot = 92 * hudScale;

      const midX = w * 0.5;
      const midY = h * 0.5;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const maxDx = midX - marginX;
      const maxDy = sin < 0 ? midY - marginTop : h - marginBot - midY;
      const tX = Math.abs(cos) > 0.001 ? maxDx / Math.abs(cos) : 9999;
      const tY = Math.abs(sin) > 0.001 ? maxDy / Math.abs(sin) : 9999;
      const tMin = Math.min(tX, tY);

      const ix = midX + cos * tMin;
      let iy = midY + sin * tMin;

      // Keep edge waypoint chevron clear of the raised L / R thruster & winch buttons!
      if ((ix < 165 || ix > w - 165) && iy > h * 0.36 && iy < h * 0.82) {
        iy = h * 0.34;
      }

      ctx.save();
      ctx.translate(ix, iy);
      ctx.rotate(ang);
      ctx.scale(hudScale, hudScale);
      ctx.fillStyle = col;
      ctx.strokeStyle = 'rgba(11, 4, 28, 0.92)';
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-9, -8.5);
      ctx.lineTo(-4.5, 0);
      ctx.lineTo(-9, 8.5);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
      ctx.restore();

      const lblOffset = Math.round((iy > h * 0.5 ? -19 : 20) * hudScale);
      this.drawHudText(ctx, `${label} ${dist}M`, ix, iy + lblOffset, col, 'center', Math.round(11 * hudScale));
    };

    const waypoints = [];
    if (activeMission) {
      if (activeMission.type === 'water_haul') {
        if (!activeMission.pickedUp) {
          // Point toward nearest ocean shoreline or pond
          const shorePx = (world.shorelineDist || 30) * TILE_SIZE;
          const leftOcean = { x: shorePx - 40, y: world.seaLevelPx };
          const rightOcean = { x: world.widthPx - shorePx + 40, y: world.seaLevelPx };
          const pt = Math.hypot(leftOcean.x - lander.x, leftOcean.y - lander.y) < Math.hypot(rightOcean.x - lander.x, rightOcean.y - lander.y)
            ? leftOcean
            : rightOcean;
          waypoints.push({ pt, label: 'WATER', col: '#00f5ff' });
        } else {
          waypoints.push({ pt: world.pads.find((p) => p.id === activeMission.toPadId) || world.pads[0], label: 'DROP', col: '#ffcf54' });
        }
      } else if (activeMission.type === 'ore_mine') {
        if (state.attachedObj && state.attachedObj.missionId === activeMission.id) {
          waypoints.push({ pt: world.pads.find((p) => p.id === activeMission.toPadId) || world.pads[0], label: 'DROP', col: '#ffcf54' });
        } else {
          const droppedCrates = (state.worldObjects || []).filter((o) => !o.destroyed && o.missionId === activeMission.id);
          for (const c of droppedCrates) {
            waypoints.push({ pt: c, label: 'PICK', col: activeMission.oreHiColor || '#00f5ff' });
          }
          const liveOre = (state.oreNodes || []).filter((o) => !o.mined);
          for (const o of liveOre) {
            waypoints.push({ pt: o, label: 'ORE', col: o.color || '#ff9d3b' });
          }
        }
      } else if (activeMission.type === 'pod_recovery' || activeMission.type === 'cast_away') {
        if (!activeMission.pickedUp) {
          const targetObj = (state.worldObjects || []).find((o) => !o.destroyed && o.missionId === activeMission.id);
          if (targetObj) {
            waypoints.push({ pt: targetObj, label: activeMission.type === 'cast_away' ? 'RESCUE' : 'SALVAGE', col: '#00f5ff' });
          } else if (state.castawayIsland) {
            waypoints.push({ pt: state.castawayIsland, label: 'ISLAND', col: '#00f5ff' });
          }
        } else {
          waypoints.push({ pt: world.pads.find((p) => p.id === activeMission.toPadId) || world.pads[0], label: 'BASE', col: '#ffcf54' });
        }
      } else if (activeMission.type === 'meteor_intercept') {
        const targetMeteor = (state.meteors || []).find((m) => m.isInterceptTarget);
        if (targetMeteor) {
          waypoints.push({ pt: targetMeteor, label: 'METEOR', col: '#ff3864' });
        } else if ((activeMission.meteorsDestroyed || 0) + (activeMission.baseHits || 0) >= (activeMission.totalMeteors || 5)) {
          waypoints.push({ pt: world.pads.find((p) => p.id === activeMission.toPadId) || world.pads[0], label: 'BASE', col: '#ffcf54' });
        }
      } else if (activeMission.type === 'satellite_launch') {
        if (!activeMission.launched) {
          waypoints.push({ pt: { x: lander.x, y: lander.y - 120 }, label: `CLIMB ${activeMission.goalAltM}M`, col: '#00f5ff' });
        }
      } else if (activeMission.type === 'multi_pickup') {
        if (!activeMission.pickedUp) {
          const delivered = activeMission.deliveredPadIds || [];
          const remaining = (activeMission.sourcePadIds || [])
            .filter((id) => !delivered.includes(id))
            .map((id) => world.pads.find((p) => p.id === id))
            .filter(Boolean);
          let best = remaining[0] || null;
          let bestD = Infinity;
          for (const p of remaining) {
            const d = Math.hypot(p.x - lander.x, p.y - lander.y);
            if (d < bestD) { bestD = d; best = p; }
          }
          if (best) waypoints.push({ pt: best, label: 'PICK', col: '#00f5ff' });
        } else {
          waypoints.push({ pt: world.pads.find((p) => p.id === activeMission.toPadId) || world.pads[0], label: 'DROP', col: '#ffcf54' });
        }
      } else {
        const targetId = activeMission.pickedUp ? activeMission.toPadId : activeMission.fromPadId;
        const tp = world.pads.find((p) => p.id === targetId);
        if (tp) waypoints.push({ pt: tp, label: activeMission.pickedUp ? 'DROP' : 'PICK', col: activeMission.pickedUp ? '#ffcf54' : '#00f5ff' });
      }
    } else if (!state.activeEvent || (state.activeEvent.type !== 'alien_invasion' && state.activeEvent.type !== 'tentacle_infestation')) {
      waypoints.push({ pt: world.pads[0], label: 'BASE', col: '#00ffaa' });
    }

    // Alien Drop Pods offscreen border arrows
    const livePods = (state.alienPods || []).filter((p) => !p.destroyed);
    for (const pod of livePods) {
      waypoints.push({ pt: pod, label: 'POD', col: '#ff3864' });
    }

    // Tentacle-infested pad offscreen border arrow
    if (state.padTentacles && state.padTentacles.some((t) => !t.destroyed)) {
      const infPadId = state.activeEvent?.padId || state.padTentacles.find((t) => !t.destroyed)?.padId;
      const infPad = infPadId ? world.pads.find((p) => p.id === infPadId) : null;
      if (infPad) {
        waypoints.push({ pt: infPad, label: 'CLEAR', col: '#ff3864' });
      }
    }

    for (const wp of waypoints) {
      drawEdgeChevron(wp.pt, wp.label, wp.col);
    }

    if (runStats.perks.radar) {
      for (const c of world.collectibles) {
        if (c.collected) continue;
        const dx = c.x - lander.x;
        const dy = c.y - lander.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 260 && dist > 60) {
          const ang = Math.atan2(dy, dx);
          const rx = w * 0.5 + Math.cos(ang) * 76;
          const ry = h * 0.5 + Math.sin(ang) * 76;
          ctx.fillStyle = '#00f5ff';
          ctx.beginPath();
          ctx.arc(rx, ry, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  drawVectorBar(ctx, x, y, w, h, pct, colTop, colBot) {
    ctx.save();
    ctx.fillStyle = 'rgba(26, 10, 54, 0.92)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h * 0.5);
    ctx.fill();

    const fw = Math.max(0, w * pct);
    if (fw > 1) {
      const g = ctx.createLinearGradient(x, y, x + w, y);
      g.addColorStop(0, colBot);
      g.addColorStop(1, colTop);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(x, y, fw, h, h * 0.5);
      ctx.fill();

      ctx.fillStyle = 'rgba(255,255,255,0.34)';
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 1.5, Math.max(0, fw - 4), h * 0.3, h * 0.25);
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h * 0.5);
    ctx.stroke();
    ctx.restore();
  }

  drawAtomicBlasts(ctx, blasts, time) {
    for (const b of blasts) {
      const t = b.t;
      const dur = b.duration || 6.0;
      if (t < 0 || t >= dur) continue;

      const fade = t > dur - 1.8 ? Math.max(0, (dur - t) / 1.8) : 1;
      const heat = Math.max(0, 1 - t / 4.2); // 1 = incandescent white/gold, 0 = smoldering ash/crimson
      const riseP = Math.min(1, t / 3.2);
      const rise = 1 - Math.pow(1 - riseP, 3);
      const stemH = 14 + rise * 128;
      const capY = b.y - stemH;

      const capP = Math.min(1, Math.max(0, (t - 0.08) / 2.6));
      const capEase = 1 - Math.pow(1 - capP, 3);
      const capRx = 18 + capEase * 74;
      const capRy = 14 + capEase * 38;
      const s = b.seed || 0;

      ctx.save();
      ctx.globalAlpha = fade;

      // 1. Ambient nuclear thermal bloom behind the cloud
      const glowR = Math.max(capRx * 2.1, 68 + rise * 110);
      const glow = ctx.createRadialGradient(b.x, capY + capRy * 0.35, 4, b.x, capY + capRy * 0.35, glowR);
      glow.addColorStop(0, `rgba(255, 220, 120, ${(0.42 * heat + 0.1).toFixed(3)})`);
      glow.addColorStop(0.45, `rgba(255, 92, 34, ${(0.28 * heat + 0.08).toFixed(3)})`);
      glow.addColorStop(1, 'rgba(180, 20, 40, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(b.x, capY + capRy * 0.35, glowR, 0, Math.PI * 2);
      ctx.fill();

      // 2. Supersonic expanding shockwave dome & ring (0..1.7s)
      if (t < 1.7) {
        const sp = t / 1.7;
        const sr = 14 + (1 - Math.pow(1 - sp, 2.4)) * 320;
        const sa = Math.pow(1 - sp, 1.5);

        const domeGrad = ctx.createRadialGradient(b.x, b.y, sr * 0.62, b.x, b.y, sr);
        domeGrad.addColorStop(0, 'rgba(255, 245, 210, 0)');
        domeGrad.addColorStop(0.84, `rgba(255, 220, 150, ${(sa * 0.16).toFixed(3)})`);
        domeGrad.addColorStop(1, `rgba(255, 250, 235, ${(sa * 0.55).toFixed(3)})`);
        ctx.fillStyle = domeGrad;
        ctx.beginPath();
        ctx.arc(b.x, b.y, sr, Math.PI, Math.PI * 2);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = `rgba(255, 248, 220, ${(sa * 0.85).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.2, 4.5 * (1 - sp));
        ctx.beginPath();
        ctx.arc(b.x, b.y, sr, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 3. Expanding ground dust-skirt billowing horizontally along ground zero
      const skirtSpread = 16 + Math.min(1, t / 2.8) * 112;
      const skirtAlpha = Math.max(0, 1 - t / 5.4);
      if (skirtAlpha > 0.02) {
        for (let i = -5; i <= 5; i++) {
          const frac = i / 5;
          const px = b.x + frac * skirtSpread + Math.sin(time * 2.2 + i * 1.7 + s) * 3;
          const py = b.y - 3 - (1 - Math.abs(frac)) * (8 + rise * 6);
          const pr = (8 + (1 - Math.abs(frac) * 0.45) * 11) * (0.65 + rise * 0.5);
          ctx.fillStyle = `rgba(74, 44, 66, ${(skirtAlpha * 0.72).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, pr, 0, Math.PI * 2);
          ctx.fill();

          if (heat > 0.12) {
            ctx.fillStyle = `rgba(255, 138, 56, ${(skirtAlpha * heat * 0.52).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(px, py - pr * 0.18, pr * 0.62, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // 4. Rising smoky stem column + glowing plasma core
      const baseHalfW = 15 + rise * 14;
      const neckHalfW = 8 + rise * 8;
      const topFlareW = 13 + capEase * 18;

      // Outer dark ash stem silhouette
      const stemGrad = ctx.createLinearGradient(b.x, b.y, b.x, capY);
      stemGrad.addColorStop(0, '#3a1e36');
      stemGrad.addColorStop(0.55, '#592c49');
      stemGrad.addColorStop(1, '#7a3548');
      ctx.fillStyle = stemGrad;
      ctx.beginPath();
      ctx.moveTo(b.x - baseHalfW, b.y + 3);
      ctx.quadraticCurveTo(b.x - neckHalfW * 0.9, b.y - stemH * 0.48, b.x - topFlareW, capY + capRy * 0.35);
      ctx.lineTo(b.x + topFlareW, capY + capRy * 0.35);
      ctx.quadraticCurveTo(b.x + neckHalfW * 0.9, b.y - stemH * 0.48, b.x + baseHalfW, b.y + 3);
      ctx.closePath();
      ctx.fill();

      // Turbulent smoke puffs rolling up along the stem edges
      const stemPuffs = 8;
      for (let i = 0; i < stemPuffs; i++) {
        const pf = (i + ((time * 0.55) % 1)) / stemPuffs;
        const py = b.y - pf * stemH * 0.88;
        const halfW = baseHalfW * (1 - pf) + neckHalfW * pf;
        const side = i % 2 === 0 ? -1 : 1;
        const wob = Math.sin(time * 3.1 + i * 2.1 + s) * 2.5;
        const r = 6.5 + Math.sin(pf * Math.PI) * 7.5 + rise * 4;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(66, 34, 58, 0.85)' : 'rgba(98, 46, 68, 0.8)';
        ctx.beginPath();
        ctx.arc(b.x + side * (halfW * 0.72) + wob, py, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Inner incandescent plasma spine inside the stem
      const coreHalfW = neckHalfW * (0.48 + heat * 0.38);
      const coreGrad = ctx.createLinearGradient(b.x, b.y, b.x, capY);
      coreGrad.addColorStop(0, `rgba(255, 110, 38, ${(0.4 + heat * 0.55).toFixed(3)})`);
      coreGrad.addColorStop(0.55, `rgba(255, 200, 72, ${(0.35 + heat * 0.65).toFixed(3)})`);
      coreGrad.addColorStop(1, `rgba(255, 252, 205, ${(0.25 + heat * 0.75).toFixed(3)})`);
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.moveTo(b.x - coreHalfW * 1.4, b.y + 1);
      ctx.quadraticCurveTo(b.x - coreHalfW * 0.65, b.y - stemH * 0.5, b.x - coreHalfW * 1.25, capY + capRy * 0.35);
      ctx.lineTo(b.x + coreHalfW * 1.25, capY + capRy * 0.35);
      ctx.quadraticCurveTo(b.x + coreHalfW * 0.65, b.y - stemH * 0.5, b.x + coreHalfW * 1.4, b.y + 1);
      ctx.closePath();
      ctx.fill();

      // 5. Condensation Wilson / Mach vapor ring around mid-stem (0.38..3.8s)
      if (t > 0.38 && t < 3.8) {
        const mp = (t - 0.38) / 3.42;
        const ma = Math.sin(mp * Math.PI) * 0.62;
        const ringY = b.y - stemH * (0.46 + mp * 0.14);
        const ringRx = neckHalfW * 2.1 + mp * 44;
        const ringRy = 4.5 + mp * 5.5;
        ctx.strokeStyle = `rgba(255, 238, 224, ${ma.toFixed(3)})`;
        ctx.lineWidth = Math.max(1.2, 4.2 * (1 - mp * 0.6));
        ctx.beginPath();
        ctx.ellipse(b.x, ringY, ringRx, ringRy, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 6. Towering Billowing Toroidal Mushroom Cap
      // 6a. Outer dark ash-violet smoke crown
      const capLobes = 11;
      for (let i = 0; i < capLobes; i++) {
        const ang = Math.PI + (i / (capLobes - 1)) * Math.PI; // upper semicircle
        const churn = Math.sin(time * 2.4 + i * 1.6 + s) * 3.2;
        const lx = b.x + Math.cos(ang) * (capRx * 0.78) + churn * 0.5;
        const ly = capY + Math.sin(ang) * (capRy * 0.68) + churn * 0.35;
        const lr = capRy * (0.48 + (i % 3) * 0.08);
        ctx.fillStyle = i % 2 === 0 ? '#3e1e38' : '#582946';
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, Math.PI * 2);
        ctx.fill();
      }
      // Curled smoky underside rolls left & right
      for (const side of [-1, 1]) {
        const ux = b.x + side * capRx * 0.66;
        const uy = capY + capRy * 0.24;
        ctx.fillStyle = '#47213d';
        ctx.beginPath();
        ctx.arc(ux, uy, capRy * 0.52, 0, Math.PI * 2);
        ctx.fill();
      }

      // 6b. Fiery crimson & hot orange billowing mid-lobes
      for (let i = 0; i < 9; i++) {
        const ang = Math.PI * 0.92 + (i / 8) * Math.PI * 1.16;
        const churn = Math.cos(time * 3.0 + i * 1.9 + s) * 2.6;
        const lx = b.x + Math.cos(ang) * (capRx * 0.62) + churn * 0.4;
        const ly = capY + Math.sin(ang) * (capRy * 0.5) + capRy * 0.06;
        const lr = capRy * (0.4 + (i % 2) * 0.1);
        ctx.fillStyle = heat > 0.35
          ? (i % 2 === 0 ? '#ff542e' : '#ff8c24')
          : (i % 2 === 0 ? '#b82e3f' : '#e05a2b');
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, Math.PI * 2);
        ctx.fill();
      }

      // 6c. Glowing golden-yellow & white-hot inner toroidal fireball
      const innerGrad = ctx.createRadialGradient(b.x, capY + capRy * 0.05, 2, b.x, capY, capRx * 0.74);
      innerGrad.addColorStop(0, `rgba(255, 255, 232, ${(0.35 + heat * 0.65).toFixed(3)})`);
      innerGrad.addColorStop(0.45, `rgba(255, 214, 76, ${(0.3 + heat * 0.68).toFixed(3)})`);
      innerGrad.addColorStop(0.82, `rgba(255, 108, 34, ${(0.22 + heat * 0.55).toFixed(3)})`);
      innerGrad.addColorStop(1, 'rgba(220, 48, 48, 0)');
      ctx.fillStyle = innerGrad;
      ctx.beginPath();
      ctx.ellipse(b.x, capY, capRx * 0.78, capRy * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();

      // Hot luminous underside rim where stem feeds into the cap
      const underGrad = ctx.createRadialGradient(b.x, capY + capRy * 0.32, 2, b.x, capY + capRy * 0.32, capRx * 0.52);
      underGrad.addColorStop(0, `rgba(255, 250, 190, ${(0.3 + heat * 0.65).toFixed(3)})`);
      underGrad.addColorStop(1, 'rgba(255, 120, 32, 0)');
      ctx.fillStyle = underGrad;
      ctx.beginPath();
      ctx.ellipse(b.x, capY + capRy * 0.32, capRx * 0.52, capRy * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();

      // 7. Initial blinding fireball sphere at ground zero (0..1.1s)
      if (t < 1.1) {
        const fp = t / 1.1;
        const fr = 14 + (1 - Math.pow(1 - fp, 2.5)) * 46;
        const fa = Math.pow(1 - fp, 1.3);
        const fb = ctx.createRadialGradient(b.x, b.y - fr * 0.35, 2, b.x, b.y - fr * 0.35, fr);
        fb.addColorStop(0, `rgba(255, 255, 255, ${fa.toFixed(3)})`);
        fb.addColorStop(0.55, `rgba(255, 238, 120, ${(fa * 0.85).toFixed(3)})`);
        fb.addColorStop(1, 'rgba(255, 110, 30, 0)');
        ctx.fillStyle = fb;
        ctx.beginPath();
        ctx.arc(b.x, b.y - fr * 0.35, fr, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  drawAtomicFlash(ctx, cssW, cssH, blasts, camX, camY, worldToCss) {
    for (const b of blasts) {
      if (b.t >= 1.25) continue;
      const a = b.t < 0.14
        ? 0.96
        : Math.max(0, 0.96 * Math.pow(1 - (b.t - 0.14) / 1.11, 1.9));
      if (a <= 0.01) continue;

      const sx = (b.x - camX) * worldToCss;
      const sy = (b.y - camY) * worldToCss;
      const maxR = Math.hypot(cssW, cssH) * 1.1;
      const fg = ctx.createRadialGradient(sx, sy, 8, sx, sy, maxR);
      fg.addColorStop(0, `rgba(255, 255, 250, ${a.toFixed(3)})`);
      fg.addColorStop(0.38, `rgba(255, 232, 130, ${(a * 0.82).toFixed(3)})`);
      fg.addColorStop(0.75, `rgba(255, 124, 42, ${(a * 0.55).toFixed(3)})`);
      fg.addColorStop(1, `rgba(190, 42, 28, ${(a * 0.32).toFixed(3)})`);
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, cssW, cssH);
    }
  }

  drawHudText(ctx, text, x, y, color, align = 'left', size = 11) {
    ctx.save();
    ctx.font = `800 ${size}px "Segoe UI", system-ui, -apple-system, sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(11, 4, 28, 0.9)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
  }
}
