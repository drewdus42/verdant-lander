// Native High-DPI Synthwave 2D Vector Art Renderer for Verdant Lander
// Iconic sliced Outrun sunset, starry purple zenith, neon-rimmed mountains & synth grid,
// bioluminescent synth-emerald turf over obsidian-violet cliffs, and glowing neon crystal caverns.

import { PALETTE, TILE } from './palette.js';
import { TILE_SIZE } from './worldGen.js';

function hash2d(x, y) {
  let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967296;
}

export class PixelRenderer {
  constructor(canvas, sprites) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.sprites = sprites;

    this.lightCanvas = document.createElement('canvas');
    this.lctx = this.lightCanvas.getContext('2d');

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

  resize() {
    this.cssW = Math.max(240, window.innerWidth);
    this.cssH = Math.max(240, window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);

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

    this.ctx.imageSmoothingEnabled = true;
    this.lctx.imageSmoothingEnabled = true;
  }

  // Precompute lightweight row runs & exposed edge tile lists so terrain renders LIVE in pure native-DPI vector at 60 FPS!
  bakeWorldTerrain(world) {
    const { cols, rows, getTile } = world;
    const S = TILE_SIZE;
    const seaTile = Math.round(world.seaLevelPx / S);

    // 1. Horizontal run-length merged solid spans per row (drastically reduces draw calls while staying 100% vector!)
    const rowRuns = new Array(rows);
    const exposedEdges = [];

    for (let ty = 0; ty < rows; ty++) {
      const runs = [];
      let runType = 0;
      let runStart = 0;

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

        if (tx < cols && raw !== TILE.AIR && raw !== TILE.PAD) {
          const above = getTile(tx, ty - 1);
          const below = getTile(tx, ty + 1);
          const left = getTile(tx - 1, ty);
          const right = getTile(tx + 1, ty);
          const isExposed =
            raw === TILE.CAVE_CRYSTAL ||
            above === TILE.AIR ||
            below === TILE.AIR ||
            left === TILE.AIR ||
            right === TILE.AIR;
          if (isExposed) {
            exposedEdges.push({
              tx,
              ty,
              px: tx * S,
              py: ty * S,
              t: raw,
              aboveAir: above === TILE.AIR,
              belowAir: below === TILE.AIR,
              leftAir: left === TILE.AIR,
              rightAir: right === TILE.AIR,
              underwater: ty >= seaTile,
              h: hash2d(tx, ty)
            });
          }
        }
      }
      rowRuns[ty] = runs;
    }

    // 2. Precompute cave rock geometric facets once per sector
    const facets = [];
    const facetCount = Math.round(130 * (cols / 192) * (rows / 124));
    for (let i = 0; i < facetCount; i++) {
      facets.push({
        fx: hash2d(i, 11) * world.widthPx,
        fy: (56 + hash2d(i, 23) * (rows - 56)) * S,
        fw: 22 + hash2d(i, 37) * 44,
        fh: 14 + hash2d(i, 41) * 32,
        alt: i % 2 === 0
      });
    }

    this.terrainCache = { rowRuns, exposedEdges, facets, cols, rows };
  }

  // Render visible terrain LIVE in native high-DPI vector — razor-sharp at EVERY zoom level!
  drawVectorTerrain(ctx, world, camX, camY, viewW, viewH) {
    const cache = this.terrainCache;
    if (!cache) return;
    const S = TILE_SIZE;
    const { cols, rows, rowRuns, exposedEdges, facets } = cache;

    const minTy = Math.max(0, Math.floor(camY / S) - 1);
    const maxTy = Math.min(rows - 1, Math.ceil((camY + viewH) / S) + 1);
    const minX = camX - 16;
    const maxX = camX + viewW + 16;

    const surfGrad = ctx.createLinearGradient(0, 20 * S, 0, 68 * S);
    surfGrad.addColorStop(0, '#3b1763');
    surfGrad.addColorStop(0.42, '#240d45');
    surfGrad.addColorStop(0.85, '#15072b');
    surfGrad.addColorStop(1, '#0b041c');

    const caveGrad = ctx.createLinearGradient(0, 52 * S, 0, rows * S);
    caveGrad.addColorStop(0, '#160930');
    caveGrad.addColorStop(0.5, '#0f0524');
    caveGrad.addColorStop(1, '#070214');

    const floorGrad = ctx.createLinearGradient(0, 60 * S, 0, rows * S);
    floorGrad.addColorStop(0, '#36135c');
    floorGrad.addColorStop(1, '#140626');

    const beachGrad = ctx.createLinearGradient(0, 38 * S, 0, 56 * S);
    beachGrad.addColorStop(0, '#f5ba84');
    beachGrad.addColorStop(0.5, '#cc7678');
    beachGrad.addColorStop(1, '#58255c');

    // 1. Solid rock horizontal runs + build clip path for interior synthwave strata/grid
    ctx.save();
    const solidPath = new Path2D();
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

        if (r.type === TILE.SURFACE_ROCK) ctx.fillStyle = surfGrad;
        else if (r.type === TILE.BEACH) ctx.fillStyle = beachGrad;
        else if (r.type === TILE.CAVE_FLOOR) ctx.fillStyle = floorGrad;
        else if (r.type === TILE.CAVE_CRYSTAL) ctx.fillStyle = '#5c1aa8';
        else ctx.fillStyle = caveGrad;

        // Slight 0.25 overlap prevents hairline anti-aliasing seams between rows
        ctx.fillRect(sx - 0.15, py - 0.15, rw + 0.3, S + 0.3);
        if (r.type !== TILE.BEACH) {
          solidPath.rect(sx, py, rw, S + 0.25);
        }
      }
    }

    // 2. Etched Synthwave Grid, Flowing Ultraviolet Strata & Cave Facets clipped strictly inside solid rock!
    ctx.save();
    ctx.clip(solidPath);

    ctx.strokeStyle = 'rgba(255, 46, 151, 0.09)';
    ctx.lineWidth = 0.55;
    const gridStartY = Math.max(24 * S, Math.floor(camY / 16) * 16);
    const gridEndY = Math.min(rows * S, camY + viewH + 16);
    ctx.beginPath();
    for (let y = gridStartY; y <= gridEndY; y += 16) {
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(0, 245, 255, 0.055)';
    const gridStartX = Math.max(0, Math.floor(minX / 24) * 24);
    const gridEndX = Math.min(world.widthPx, maxX);
    ctx.beginPath();
    for (let x = gridStartX; x <= gridEndX; x += 24) {
      ctx.moveTo(x, gridStartY);
      ctx.lineTo(x, gridEndY);
    }
    ctx.stroke();

    // Flowing ultraviolet & magenta geological strata ribbons
    if (camY < 74 * S) {
      const xStart = Math.max(0, Math.floor(minX / 48) * 48);
      const xEnd = Math.min(world.widthPx, Math.ceil(maxX / 48) * 48);
      for (let band = 0; band < 9; band++) {
        const baseY = (28 + band * 4.5) * S;
        if (baseY + 34 < camY || baseY - 22 > camY + viewH) continue;
        ctx.fillStyle = band % 2 === 0 ? 'rgba(180, 56, 235, 0.16)' : 'rgba(255, 46, 151, 0.11)';
        ctx.beginPath();
        ctx.moveTo(xStart, baseY + 18);
        for (let x = xStart; x <= xEnd; x += 48) {
          const wy = baseY + Math.sin(x * 0.014 + band * 1.3) * 14 + Math.cos(x * 0.03 + band) * 5;
          ctx.lineTo(x, wy);
        }
        ctx.lineTo(xEnd, baseY + 18);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Geometric neon cave facets
    if (camY + viewH > 54 * S) {
      for (let i = 0; i < facets.length; i++) {
        const f = facets[i];
        if (f.fx + f.fw < minX || f.fx - f.fw > maxX || f.fy + f.fh < camY || f.fy - f.fh > camY + viewH) continue;
        ctx.fillStyle = f.alt ? 'rgba(128, 36, 214, 0.15)' : 'rgba(0, 220, 255, 0.07)';
        ctx.beginPath();
        ctx.moveTo(f.fx, f.fy);
        ctx.lineTo(f.fx + f.fw, f.fy - f.fh * 0.3);
        ctx.lineTo(f.fx + f.fw * 0.8, f.fy + f.fh);
        ctx.lineTo(f.fx - f.fw * 0.2, f.fy + f.fh * 0.7);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();

    // 3. Exposed Edge Highlights, Laser-Mint Turf Caps, Beach Rims, Faceted Crystals & Ceiling Vines (Pure Native Vector!)
    const minY = camY - 18;
    const maxY = camY + viewH + 18;
    for (let i = 0; i < exposedEdges.length; i++) {
      const e = exposedEdges[i];
      if (e.px < minX || e.px > maxX || e.py < minY || e.py > maxY) continue;
      const { px, py, t, aboveAir, belowAir, leftAir, rightAir, underwater, h, tx, ty } = e;

      if (t === TILE.SURFACE_ROCK) {
        if (leftAir) {
          ctx.fillStyle = 'rgba(255, 66, 179, 0.68)';
          ctx.fillRect(px, py, 2.0, S);
        }
        if (rightAir) {
          ctx.fillStyle = 'rgba(0, 235, 255, 0.45)';
          ctx.fillRect(px + S - 1.8, py, 1.8, S);
        }
        if (aboveAir) {
          ctx.fillStyle = 'rgba(8, 2, 22, 0.55)';
          ctx.beginPath();
          ctx.roundRect(px - 0.5, py + 2.4, S + 1, 2.8, 1.4);
          ctx.fill();

          const tg = ctx.createLinearGradient(px, py - 1, px, py + 4);
          tg.addColorStop(0, '#7dffdf');
          tg.addColorStop(0.45, '#00e6a8');
          tg.addColorStop(1, '#08636b');
          ctx.fillStyle = tg;
          ctx.beginPath();
          ctx.roundRect(px - 0.6, py - 0.8, S + 1.2, 3.8 + (h > 0.5 ? 1.0 : 0), 1.8);
          ctx.fill();

          ctx.fillStyle = 'rgba(210, 255, 245, 0.8)';
          ctx.beginPath();
          ctx.roundRect(px, py - 0.8, S, 1.1, 0.5);
          ctx.fill();
        }
      } else if (t === TILE.BEACH && aboveAir) {
        const sg = ctx.createLinearGradient(px, py - 1, px, py + 3.5);
        if (underwater) {
          sg.addColorStop(0, '#c48ea6');
          sg.addColorStop(0.55, '#8a4c78');
          sg.addColorStop(1, '#4a2159');
        } else {
          sg.addColorStop(0, '#ffe4a8');
          sg.addColorStop(0.55, '#f29e7e');
          sg.addColorStop(1, '#9e4369');
        }
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.roundRect(px - 0.5, py - 0.6, S + 1, 3.2, 1.5);
        ctx.fill();
      } else if (t === TILE.CAVE_CRYSTAL) {
        const isMagenta = (tx + ty) % 3 === 0;
        const cg = ctx.createLinearGradient(px, py, px + S, py + S);
        cg.addColorStop(0, isMagenta ? '#ffb8f0' : '#a8fbff');
        cg.addColorStop(0.5, isMagenta ? '#ff2e97' : '#00d9ff');
        cg.addColorStop(1, '#3c1078');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.roundRect(px, py, S, S, 1.4);
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.44)';
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + S * 0.72, py);
        ctx.lineTo(px + S * 0.28, py + S);
        ctx.lineTo(px, py + S);
        ctx.closePath();
        ctx.fill();

        if (aboveAir) {
          const mg = ctx.createLinearGradient(px, py - 1, px, py + 3);
          mg.addColorStop(0, '#7dffdf');
          mg.addColorStop(1, '#00998a');
          ctx.fillStyle = mg;
          ctx.beginPath();
          ctx.roundRect(px - 0.5, py - 0.8, S + 1, 3.2, 1.6);
          ctx.fill();
        }
      } else if (t === TILE.CAVE_FLOOR && aboveAir) {
        const mg = ctx.createLinearGradient(px, py - 1, px, py + 3.5);
        mg.addColorStop(0, '#70ffdc');
        mg.addColorStop(0.5, '#00d4a4');
        mg.addColorStop(1, '#123e66');
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.roundRect(px - 0.6, py - 0.6, S + 1.2, 3.4, 1.6);
        ctx.fill();
      } else if (t === TILE.CAVE_ROCK && belowAir) {
        ctx.fillStyle = '#182459';
        ctx.beginPath();
        ctx.arc(px + S * 0.5, py + S - 0.5, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#00c4a7';
        ctx.beginPath();
        ctx.arc(px + S * 0.35, py + S - 1.2, 2.6, 0, Math.PI * 2);
        ctx.fill();
        if (h > 0.65) {
          ctx.strokeStyle = h > 0.82 ? '#ff42b3' : '#00e6b4';
          ctx.lineWidth = 1.05;
          ctx.beginPath();
          ctx.moveTo(px + 4, py + S);
          ctx.quadraticCurveTo(px + 2, py + S + 5, px + 4.5, py + S + 9 + h * 4);
          ctx.stroke();
        }
      }
    }

    // 4. Sleek Cyber-Chrome Landing Pads drawn LIVE in pure native vector (zero blur at any zoom!)
    for (const pad of world.pads) {
      if (pad.rightPx < minX - 8 || pad.leftPx > maxX + 8 || pad.y < minY - 12 || pad.y > maxY + 12) continue;
      const px = pad.leftPx;
      const py = pad.y;
      const pw = pad.widthPx;

      ctx.fillStyle = '#130829';
      ctx.beginPath();
      ctx.roundRect(px - 1, py + 1, pw + 2, 7.5, 2);
      ctx.fill();

      const deckGrad = ctx.createLinearGradient(px, py, px, py + 6);
      deckGrad.addColorStop(0, '#e8dbff');
      deckGrad.addColorStop(0.35, '#765aa8');
      deckGrad.addColorStop(1, '#27154d');
      ctx.fillStyle = deckGrad;
      ctx.beginPath();
      ctx.roundRect(px - 1.5, py - 0.5, pw + 3, 5.2, 1.8);
      ctx.fill();

      ctx.fillStyle = pad.isBase ? '#00ffaa' : '#00f5ff';
      ctx.fillRect(px, py - 0.6, pw, 1.1);

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(px + 1, py + 4.2, pw - 2, 2.4, 0.8);
      ctx.clip();
      ctx.fillStyle = '#14082b';
      ctx.fillRect(px, py + 4, pw, 3);
      ctx.fillStyle = '#ff2e97';
      for (let sx = px - 4; sx < px + pw + 6; sx += 7) {
        ctx.beginPath();
        ctx.moveTo(sx, py + 7);
        ctx.lineTo(sx + 3.5, py + 4);
        ctx.lineTo(sx + 6.5, py + 4);
        ctx.lineTo(sx + 3, py + 7);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.restore();
  }

  render(state) {
    const ctx = this.ctx;
    const { cssW, cssH, dpr, vw, vh, pixelScale } = this;
    const { world, lander, camera, particles, time, activeMission, runStats } = state;

    const zoom = camera.zoom || 1.0;
    const viewW = vw / zoom;
    const viewH = vh / zoom;
    const camX = camera.x - viewW / 2;
    const camY = camera.y - viewH / 2;

    const surfaceLinePx = 46 * TILE_SIZE;
    const caveBlend = Math.max(0, Math.min(1, (camera.y - surfaceLinePx) / 150));

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.imageSmoothingEnabled = true;

    // 1. Iconic Synthwave Sunset Sky, Starfield, Sliced Sun, Grid & Rim-Lit Mountains
    this.drawBackground(ctx, cssW, cssH, camera.x, camera.y, caveBlend, time, world);

    // --- WORLD-SPACE HIGH-DPI VECTOR PASS ---
    ctx.save();
    const worldToCss = pixelScale * zoom;
    ctx.scale(worldToCss, worldToCss);
    ctx.translate(-camX, -camY);

    if (caveBlend > 0.04) {
      this.drawSkylightBeams(ctx, world, camX, camY, viewW, viewH, time);
    }

    this.drawUpdrafts(ctx, world, camX, camY, viewW, viewH, time);

    // Infinite Shimmering Synthwave Ocean (always visible whenever sea level is in view!)
    this.drawInfiniteOcean(ctx, world, camX, camY, viewW, viewH, time, false);

    // Live Native-DPI Vector Terrain & Landing Pads (infinitely sharp at any zoom!)
    this.drawVectorTerrain(ctx, world, camX, camY, viewW, viewH);

    this.drawProps(ctx, world, camX, camY, viewW, viewH, time);
    this.drawPads(ctx, world, camX, camY, viewW, viewH, time, activeMission);
    this.drawCollectibles(ctx, world, camX, camY, viewW, viewH, time);
    this.drawParticles(ctx, particles);
    if (state.meteors && state.meteors.length > 0) {
      this.drawMeteors(ctx, state.meteors);
    }

    if (!lander.crashed) {
      this.drawLander(ctx, lander, time, activeMission);
    }

    // Translucent ocean surface shimmer & surf foam strictly over open coastal water!
    this.drawInfiniteOcean(ctx, world, camX, camY, viewW, viewH, time, true);

    this.drawPopups(ctx, state.popups);

    ctx.restore();

    if (caveBlend > 0.1) {
      this.drawCaveLighting(ctx, cssW, cssH, lander, camX, camY, worldToCss, caveBlend, runStats, world, time);
    }

    if (state.mode === 'playing') {
      this.drawVectorHUD(ctx, cssW, cssH, state, camX, camY, worldToCss);
    }

    ctx.restore();
  }

  drawBackground(ctx, w, h, camX, camY, caveBlend, time, world) {
    // Deep Synthwave Cavern Backdrop
    const caveBg = ctx.createLinearGradient(0, 0, 0, h);
    caveBg.addColorStop(0, '#070314');
    caveBg.addColorStop(1, '#14082e');
    ctx.fillStyle = caveBg;
    ctx.fillRect(0, 0, w, h);

    if (caveBlend < 0.99) {
      ctx.save();
      ctx.globalAlpha = 1 - caveBlend;

      // 1. Iconic Outrun Multi-Stop Sky Gradient
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#09041c');
      sky.addColorStop(0.28, '#260b4d');
      sky.addColorStop(0.56, '#75156b');
      sky.addColorStop(0.80, '#e32b7b');
      sky.addColorStop(1, '#ff7347');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // 2. Twinkling Crisp Zenith Stars
      for (let i = 0; i < 42; i++) {
        const sx = (((i * 97.3 - camX * 0.04) % w) + w) % w;
        const sy = (hash2d(i, 7) * h * 0.48);
        const tw = 0.45 + Math.sin(time * 2.4 + i * 1.9) * 0.45;
        ctx.fillStyle = i % 5 === 0 ? `rgba(0, 245, 255, ${tw.toFixed(2)})` : `rgba(255, 235, 255, ${tw.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, i % 6 === 0 ? 1.5 : 0.95, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Giant Iconic Sliced Synthwave Sunset Sun!
      const sunX = w * 0.56 - (camX - 760) * 0.04;
      const sunY = h * 0.28 - (camY - 270) * 0.05;
      const sunR = Math.min(w, h) * 0.21;

      // Radiant atmospheric sunset bloom
      const halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.65, sunX, sunY, sunR * 2.4);
      halo.addColorStop(0, 'rgba(255, 82, 168, 0.48)');
      halo.addColorStop(0.5, 'rgba(255, 110, 75, 0.18)');
      halo.addColorStop(1, 'rgba(140, 20, 120, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR * 2.4, 0, Math.PI * 2);
      ctx.fill();

      // Sliced retro sun body (clipped cleanly into horizontal scanline bands on the lower half!)
      ctx.save();
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
      ctx.clip();

      const sunGrad = ctx.createLinearGradient(sunX, sunY - sunR, sunX, sunY + sunR);
      sunGrad.addColorStop(0, '#fff799');
      sunGrad.addColorStop(0.38, '#ff9d3b');
      sunGrad.addColorStop(0.74, '#ff2a85');
      sunGrad.addColorStop(1, '#a6127d');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(sunX - sunR, sunY - sunR, sunR * 2, sunR * 2);

      // Classic Outrun horizontal cutouts across the lower half of the sun
      ctx.fillStyle = '#9c196e';
      const slices = [0.06, 0.22, 0.38, 0.53, 0.67, 0.80];
      slices.forEach((frac, idx) => {
        const sy = sunY + sunR * frac;
        const sh = Math.max(2, sunR * (0.025 + idx * 0.015));
        ctx.fillRect(sunX - sunR - 2, sy, sunR * 2 + 4, sh);
      });
      ctx.restore();

      // 4. Neon-Rimmed Sunset Clouds
      const cloudDrift = time * 11;
      for (let i = 0; i < 5; i++) {
        const span = w + 340;
        const cx = (((i * 255 + cloudDrift - camX * 0.22) % span) + span) % span - 170;
        const cy = h * (0.14 + (i % 3) * 0.12) - (camY - 270) * 0.1;
        const s = Math.min(w, h) * (0.0013 + (i % 3) * 0.0003);
        this.drawSynthCloud(ctx, cx, cy, Math.max(0.55, s * 1.1));
      }

      // 5. Far Jagged Synthwave Mountain Peaks with Glowing Hot-Pink Ridges!
      const farY = h * 0.67 - (camY - 270) * 0.22;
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
      const farGrad = ctx.createLinearGradient(0, farY - 140, 0, h);
      farGrad.addColorStop(0, '#290d52');
      farGrad.addColorStop(1, '#110526');
      ctx.fillStyle = farGrad;
      ctx.fill();

      // Neon magenta rim along the far peaks
      ctx.strokeStyle = 'rgba(255, 46, 151, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      farPts.forEach(([x, py], idx) => (idx === 0 ? ctx.moveTo(x, py) : ctx.lineTo(x, py)));
      ctx.stroke();

      // 6. Midground Obsidian Synth Mesas with Electric Cyan Rim Glow + Silhouetted Trees
      const midY = h * 0.79 - (camY - 270) * 0.4;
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
      const midGrad = ctx.createLinearGradient(0, midY - 90, 0, h);
      midGrad.addColorStop(0, '#190838');
      midGrad.addColorStop(1, '#09031a');
      ctx.fillStyle = midGrad;
      ctx.fill();

      // Electric cyan neon edge along midground ridge
      ctx.strokeStyle = 'rgba(0, 245, 255, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      midPts.forEach(([x, py], idx) => (idx === 0 ? ctx.moveTo(x, py) : ctx.lineTo(x, py)));
      ctx.stroke();

      // Subtle Synthwave Perspective Grid shimmering over the lower horizon!
      ctx.save();
      ctx.beginPath();
      midPts.forEach(([x, py], idx) => (idx === 0 ? ctx.moveTo(x, py) : ctx.lineTo(x, py)));
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.clip();
      ctx.strokeStyle = 'rgba(255, 46, 151, 0.16)';
      ctx.lineWidth = 1;
      for (let gy = midY - 20; gy < h; gy += 18) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }
      const vanishX = w * 0.5;
      const vanishY = midY - 80;
      for (let i = -8; i <= 8; i++) {
        const bx = vanishX + i * (w * 0.12) - ((camX * 0.35) % (w * 0.12));
        ctx.beginPath();
        ctx.moveTo(vanishX, vanishY);
        ctx.lineTo(bx, h + 20);
        ctx.stroke();
      }
      ctx.restore();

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

    // Neon wind streaks
    if (caveBlend < 0.4 && Math.abs(world.surfaceWind) > 5) {
      ctx.save();
      ctx.globalAlpha = (1 - caveBlend) * 0.28;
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

  drawSynthCloud(ctx, x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    // Hot sunset rim glow along underside
    ctx.fillStyle = 'rgba(255, 90, 165, 0.65)';
    ctx.beginPath();
    ctx.roundRect(-50, 7, 100, 16, 8);
    ctx.fill();

    // Deep synth-violet cloud silhouette with sunset top edge
    const cg = ctx.createLinearGradient(0, -24, 0, 20);
    cg.addColorStop(0, '#4f1866');
    cg.addColorStop(0.65, '#2b0d47');
    cg.addColorStop(1, '#ff59a3');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(-26, 4, 18, 0, Math.PI * 2);
    ctx.arc(-4, -6, 25, 0, Math.PI * 2);
    ctx.arc(24, 2, 20, 0, Math.PI * 2);
    ctx.roundRect(-48, 2, 96, 18, 9);
    ctx.fill();

    ctx.restore();
  }

  drawInfiniteOcean(ctx, world, camX, camY, viewW, viewH, time, isSurfaceGlaze) {
    const seaY = world.seaLevelPx;
    if (seaY > camY + viewH + 40) return;

    const leftX = camX - 40;
    const rightX = camX + viewW + 40;
    const bottomY = Math.max(seaY + 260, camY + viewH + 80);
    const depth = bottomY - seaY;

    // Exact shoreline tile matches worldGen.js (shorelineDist = 16)
    const leftShoreX = 16 * TILE_SIZE;
    const rightShoreX = world.widthPx - 16 * TILE_SIZE;
    // Exact outer seabed top matches surfaceY[0] / surfaceY[cols - 1]
    const leftOuterY = (world.surfaceY[0] || 63) * TILE_SIZE;
    const rightOuterY = (world.surfaceY[world.cols - 1] || 63) * TILE_SIZE;

    ctx.save();
    if (!isSurfaceGlaze) {
      // 1. Deep Synthwave Ocean fill strictly in open water outside the island shorelines
      const og = ctx.createLinearGradient(0, seaY, 0, seaY + 180);
      og.addColorStop(0, '#2a1259');
      og.addColorStop(0.26, '#14245c');
      og.addColorStop(0.68, '#0b1033');
      og.addColorStop(1, '#070214');

      const drawDeepSpan = (x0, x1) => {
        if (x1 <= leftX || x0 >= rightX) return;
        const sx = Math.max(leftX, x0);
        const ex = Math.min(rightX, x1);
        ctx.fillStyle = og;
        ctx.fillRect(sx, seaY, ex - sx, depth);

        // Subtle glowing horizon water perspective lines
        ctx.strokeStyle = 'rgba(0, 245, 255, 0.14)';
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

      // 2. Seamless sandy seabed + dark bedrock extension beyond x < 0 and x > world.widthPx
      const drawOuterSeabed = (x0, x1, bedTopY) => {
        if (x1 <= x0) return;
        const sandH = 7 * TILE_SIZE;
        const sandGrad = ctx.createLinearGradient(0, 38 * TILE_SIZE, 0, 56 * TILE_SIZE);
        sandGrad.addColorStop(0, '#f5ba84');
        sandGrad.addColorStop(0.5, '#cc7678');
        sandGrad.addColorStop(1, '#58255c');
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

      if (leftX < 0) drawOuterSeabed(leftX, 1, leftOuterY);
      if (rightX > world.widthPx) drawOuterSeabed(world.widthPx - 1, rightX, rightOuterY);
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
          ctx.moveTo(sx, seaY - 2);
          ctx.lineTo(ex, seaY - 2);
          // Trace exact stepped surfaceY contour from shoreline outward to x=0
          for (let tx = 15; tx >= 0; tx--) {
            const stepY = Math.max(seaY, world.surfaceY[tx] * TILE_SIZE);
            ctx.lineTo((tx + 1) * TILE_SIZE, stepY);
            ctx.lineTo(tx * TILE_SIZE, stepY);
          }
          ctx.lineTo(sx, leftOuterY);
        } else {
          ctx.moveTo(sx, seaY - 2);
          ctx.lineTo(ex, seaY - 2);
          ctx.lineTo(ex, rightOuterY);
          // Trace exact stepped surfaceY contour from outer edge back to shoreline
          for (let tx = world.cols - 1; tx >= world.cols - 16; tx--) {
            const stepY = Math.max(seaY, world.surfaceY[tx] * TILE_SIZE);
            ctx.lineTo((tx + 1) * TILE_SIZE, stepY);
            ctx.lineTo(tx * TILE_SIZE, stepY);
          }
        }
        ctx.closePath();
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
            ctx.beginPath();
            ctx.roundRect(wx + waveShift, ry, segW, 1.2, 0.6);
            ctx.fill();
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

  drawUpdrafts(ctx, world, camX, camY, viewW, viewH, time) {
    ctx.save();
    for (const up of world.updrafts) {
      if (up.x < camX - 50 || up.x > camX + viewW + 50) continue;
      if (up.bottomY < camY - 50 || up.bottomY - up.height > camY + viewH + 50) continue;

      const g = ctx.createLinearGradient(up.x, up.bottomY, up.x, up.bottomY - up.height);
      g.addColorStop(0, 'rgba(0, 255, 170, 0.28)');
      g.addColorStop(0.65, 'rgba(0, 245, 255, 0.12)');
      g.addColorStop(1, 'rgba(255, 46, 151, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(up.x - up.width * 0.5, up.bottomY - up.height, up.width, up.height, 8);
      ctx.fill();

      for (let i = 0; i < 6; i++) {
        const phase = (time * 40 + i * 22) % up.height;
        const mx = up.x + Math.sin(time * 2.8 + i * 1.7) * (up.width * 0.34);
        const my = up.bottomY - phase;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(0, 255, 180, 0.85)' : 'rgba(255, 70, 185, 0.82)';
        ctx.beginPath();
        ctx.arc(mx, my, 1.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawProps(ctx, world, camX, camY, viewW, viewH, time) {
    for (const p of world.props) {
      if (p.x < camX - 36 || p.x > camX + viewW + 36 || p.y < camY - 40 || p.y > camY + viewH + 40) continue;
      this.sprites.drawProp(ctx, p, time);
    }
  }

  drawPads(ctx, world, camX, camY, viewW, viewH, time, activeMission) {
    const pulse = Math.sin(time * 5.5) > 0;
    for (const pad of world.pads) {
      if (pad.rightPx < camX - 50 || pad.leftPx > camX + viewW + 50) continue;
      if (pad.y < camY - 50 || pad.y > camY + viewH + 50) continue;

      const domeX = pad.domeSide === -1 ? pad.leftPx - 23 : pad.rightPx + 3;
      this.sprites.drawDome(ctx, domeX, pad.y, time);

      let glowCol = pad.isBase ? PALETTE.padGlowBase : '#00f5ff';
      let label = pad.isBase ? 'BASE' : '';
      let isTarget = false;

      if (activeMission) {
        if (!activeMission.pickedUp && activeMission.fromPadId === pad.id) {
          glowCol = PALETTE.padGlowActive;
          label = 'PICKUP';
          isTarget = true;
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
        beam.addColorStop(0, activeMission.pickedUp ? 'rgba(255, 207, 84, 0.36)' : 'rgba(0, 245, 255, 0.38)');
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

        if (!activeMission.pickedUp) {
          if (activeMission.type === 'colonist') {
            this.sprites.drawColonist(ctx, pad.leftPx + 10, pad.y, time);
          } else {
            this.sprites.drawCargo(ctx, pad.leftPx + 10, pad.y - 2.6, activeMission.cargoStyle);
          }
        }
      }

      if (label || pad.isBase) {
        this.drawWorldLabel(ctx, label || 'BASE', pad.x, pad.y + 13.5, glowCol, 5.2);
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

  drawLander(ctx, lander, time, activeMission) {
    ctx.save();
    ctx.translate(lander.x, lander.y);
    ctx.rotate(lander.angle);

    if (lander.hurtTimer > 0 && Math.floor(time * 24) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }

    const cargoStyle = activeMission && activeMission.pickedUp ? activeMission.cargoStyle : null;
    this.sprites.drawLander(ctx, lander.chassisId, lander.leftFlame, lander.rightFlame, time, cargoStyle);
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
    }
  }

  drawParticles(ctx, particles) {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * 0.65 + (1 - alpha) * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawCaveLighting(ctx, cssW, cssH, lander, camX, camY, worldToCss, caveBlend, runStats, world, time) {
    const lctx = this.lctx;
    const lw = this.lightCanvas.width;
    const lh = this.lightCanvas.height;
    const ratio = lw / cssW;

    lctx.clearRect(0, 0, lw, lh);
    // Darker moody caves by default (challenging, not pitch black) so Cave Floodlight is a real upgrade!
    const hasFloodlight = (runStats.lightLevel || 0) > 0 || Boolean(runStats.perks.floodlight);
    const darkness = caveBlend * (hasFloodlight ? 0.66 : 0.80);
    lctx.fillStyle = `rgba(7, 2, 20, ${darkness.toFixed(3)})`;
    lctx.fillRect(0, 0, lw, lh);

    lctx.save();
    lctx.scale(worldToCss * ratio, worldToCss * ratio);
    lctx.translate(-camX, -camY);
    lctx.globalCompositeOperation = 'destination-out';

    if (!hasFloodlight) {
      // No floodlight installed yet: only a modest close cockpit glow around the lander
      const dimR = 28;
      const gDim = lctx.createRadialGradient(lander.x, lander.y, 4, lander.x, lander.y, dimR);
      gDim.addColorStop(0, 'rgba(255,255,255,0.68)');
      gDim.addColorStop(0.6, 'rgba(255,255,255,0.32)');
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
      const gp = lctx.createRadialGradient(pad.x, pad.y - 10, 6, pad.x, pad.y - 10, 48);
      gp.addColorStop(0, 'rgba(255,255,255,0.84)');
      gp.addColorStop(1, 'rgba(255,255,255,0)');
      lctx.fillStyle = gp;
      lctx.beginPath();
      lctx.arc(pad.x, pad.y - 10, 48, 0, Math.PI * 2);
      lctx.fill();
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
    const zoom = camera.zoom || 1.0;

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
      this.drawHudText(ctx, stormText, w * 0.5, h - 42, pulse > 0.5 ? '#ffcf54' : '#ff3864', 'center', 12);
    }

    // 1. Sleek Top-Middle Telemetry Pod (Fuel, Hull, Touchdown Status)
    // On wide landscape/foldable screens, sits right at top-center between left & right HUD pills;
    // on narrow portrait phones, sits cleanly beneath the top pills so nothing overlaps!
    const isNarrow = w < 620;
    const cx = w * 0.5;
    const barW = isNarrow ? Math.max(76, Math.min(116, w * 0.30)) : Math.max(82, Math.min(118, w * 0.15));
    const gap = 14;
    const barH = 9;
    let podTop = 8;
    if (isNarrow) {
      const hudEl = document.getElementById('hud-top');
      const hudBot = hudEl ? hudEl.getBoundingClientRect().bottom : 38;
      podTop = Math.max(42, Math.ceil(hudBot) + 6);
    }
    const barY = podTop + 18;

    const clusterW = barW * 2 + gap + 24;
    ctx.save();
    ctx.fillStyle = 'rgba(14, 5, 34, 0.76)';
    ctx.strokeStyle = 'rgba(255, 46, 151, 0.48)';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.roundRect(cx - clusterW * 0.5, podTop, clusterW, 44, 13);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Fuel Bar (Sunset Gold -> Hot Magenta!)
    const fuelX = cx - gap * 0.5 - barW;
    const fuelPct = Math.max(0, Math.min(1, lander.fuel / lander.maxFuel));
    const lowFuel = fuelPct < 0.22 && Math.floor(time * 8) % 2 === 0;
    this.drawVectorBar(ctx, fuelX, barY, barW, barH, fuelPct, lowFuel ? '#ff3864' : '#ffdf6b', lowFuel ? '#990f34' : '#ff2e97');
    this.drawHudText(ctx, 'FUEL', fuelX + 2, barY - 8, lowFuel ? '#ff3864' : '#ffcf54', 'left', 9.5);

    // Hull Bar (Laser Mint -> Electric Cyan!)
    const hullX = cx + gap * 0.5;
    const hullPct = Math.max(0, Math.min(1, lander.hull / lander.maxHull));
    const hullHi = hullPct > 0.5 ? '#7dffdf' : hullPct > 0.25 ? '#ffcf54' : '#ff3864';
    const hullLo = hullPct > 0.5 ? '#00b89c' : hullPct > 0.25 ? '#e05020' : '#990f34';
    this.drawVectorBar(ctx, hullX, barY, barW, barH, hullPct, hullHi, hullLo);
    this.drawHudText(ctx, 'HULL', hullX + barW - 2, barY - 8, hullHi, 'right', 9.5);

    // Touchdown Status (inside bottom of top-middle pod)
    const speed = Math.hypot(lander.vx, lander.vy);
    const safeAngle = Math.abs(lander.angle) <= lander.safeLandingAngle;
    const isSafe = speed <= lander.safeLandingSpeed && safeAngle;
    const spdCol = isSafe ? '#00ffaa' : speed <= lander.safeLandingSpeed * 1.45 ? '#ffcf54' : '#ff3864';
    const statusTxt = lander.landedPad ? 'DOCKED' : isSafe ? 'LAND OK' : 'FAST!';
    this.drawHudText(ctx, statusTxt, cx, podTop + 36, lander.landedPad ? '#00f5ff' : spdCol, 'center', 10);

    // Free-cam / Zoom readout pill (neatly at bottom-center when scouting or zoomed)
    if (camera.freeLook || Math.abs(zoom - 1.0) > 0.04) {
      const zTxt = `${camera.freeLook ? 'PAN · ' : ''}${zoom.toFixed(1)}×`;
      this.drawHudText(ctx, zTxt, cx, h - 18, '#00f5ff', 'center', 11);
    }

    // Fragile Cargo Integrity Bar (cleanly at bottom-center when hauling fragile cargo)
    if (activeMission && activeMission.pickedUp && activeMission.fragile) {
      const integ = Math.max(0, Math.min(1, activeMission.integrity / 100));
      const cw = 116;
      const cyCargo = camera.freeLook || Math.abs(zoom - 1.0) > 0.04 ? h - 38 : h - 22;
      this.drawVectorBar(ctx, cx - cw * 0.5, cyCargo, cw, 7, integ, integ > 0.5 ? '#00ffaa' : '#ff3864', integ > 0.5 ? '#008c7a' : '#990f34');
      this.drawHudText(ctx, 'CARGO INTEGRITY', cx, cyCargo - 8, '#b5ffea', 'center', 9);
    }

    // Glowing Floating Synthwave Waypoint Chevron
    let targetPad = null;
    let arrowCol = '#00ffaa';
    let arrowLabel = 'BASE';

    if (activeMission) {
      const targetId = activeMission.pickedUp ? activeMission.toPadId : activeMission.fromPadId;
      targetPad = world.pads.find((p) => p.id === targetId);
      arrowCol = activeMission.pickedUp ? '#ffcf54' : '#00f5ff';
      arrowLabel = activeMission.pickedUp ? 'DROP' : 'PICK';
    } else {
      targetPad = world.pads[0];
    }

    if (targetPad) {
      const tx = (targetPad.x - camX) * worldToCss;
      const ty = (targetPad.y - 10 - camY) * worldToCss;
      const onScreen = tx > 24 && tx < w - 24 && ty > 68 && ty < h - 78;

      if (!onScreen) {
        const dx = targetPad.x - camera.x;
        const dy = targetPad.y - camera.y;
        const dist = Math.round(Math.hypot(targetPad.x - lander.x, targetPad.y - lander.y) / 8);
        const ang = Math.atan2(dy, dx);
        const marginX = 34;
        const marginTop = 94;
        const marginBot = 92;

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

        // Keep edge waypoint chevron clear of the raised L / R thruster buttons!
        if ((ix < 152 || ix > w - 152) && iy > h * 0.44 && iy < h * 0.82) {
          iy = h * 0.42;
        }

        ctx.save();
        ctx.translate(ix, iy);
        ctx.rotate(ang);
        ctx.shadowColor = arrowCol;
        ctx.shadowBlur = 12;
        ctx.fillStyle = arrowCol;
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

        this.drawHudText(ctx, `${arrowLabel} ${dist}M`, ix, iy + (iy > h * 0.5 ? -19 : 20), arrowCol, 'center', 11);
      }

      if (targetPad.isCave && lander.y < 52 * TILE_SIZE) {
        let nearestShaft = null;
        let bestD = Infinity;
        for (const sh of world.shafts) {
          const d = Math.abs(sh.x * TILE_SIZE - targetPad.x);
          if (d < bestD) {
            bestD = d;
            nearestShaft = sh;
          }
        }
        if (nearestShaft) {
          const sx = (nearestShaft.x * TILE_SIZE - camX) * worldToCss;
          const sy = ((nearestShaft.topY - 4) * TILE_SIZE - camY) * worldToCss;
          if (sx > 24 && sx < w - 24 && sy > 70 && sy < h - 80) {
            const bob = Math.sin(time * 5.5) * 4;
            this.drawHudText(ctx, '▼ CAVE', sx, sy + bob, '#ff42b3', 'center', 11);
          }
        }
      }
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
