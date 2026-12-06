// Responsive Synthwave UI Overlays (Title, Base Command/Workshop/Hangar, Perk Draft, Pause, Debug, Game Over)

import {
  CHASSIS_LIST,
  WORKSHOP_UPGRADES,
  PERK_POOL,
  DEFAULT_KEY_BINDS,
  DEFAULT_PAD_BINDS
} from '../game/upgrades.js';
import { EASTER_EGG_LABELS } from '../game/worldGen.js';
import { getWorldTheme } from '../game/worldThemes.js';

const KEY_LABELS = {
  Space: 'SPACE',
  ControlLeft: 'L-CTRL',
  ControlRight: 'R-CTRL',
  ShiftLeft: 'L-SHIFT',
  ShiftRight: 'R-SHIFT',
  AltLeft: 'L-ALT',
  AltRight: 'R-ALT',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Escape: 'ESC',
  Backquote: '`',
  Enter: 'ENTER'
};

function formatKeyCode(code) {
  if (!code) return '—';
  if (KEY_LABELS[code]) return KEY_LABELS[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code.toUpperCase();
}

const PAD_BTN_LABELS = {
  0: 'A',
  1: 'B',
  2: 'X',
  3: 'Y',
  4: 'LB',
  5: 'RB',
  6: 'LT',
  7: 'RT',
  8: 'BACK',
  9: 'START',
  10: 'L3',
  11: 'R3',
  12: 'D-UP',
  13: 'D-DOWN',
  14: 'D-LEFT',
  15: 'D-RIGHT'
};

function formatPadButton(idx) {
  if (typeof idx !== 'number') return '—';
  return PAD_BTN_LABELS[idx] || `BTN ${idx}`;
}

function isIosDevice() {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function isStandalonePwa() {
  return Boolean(
    window.navigator.standalone ||
    window.matchMedia?.('(display-mode: standalone)').matches
  );
}

function isFullscreenSupported() {
  const el = document.documentElement;
  return Boolean(el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen);
}

function isFullscreenActive() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement || isStandalonePwa());
}

function requestAppFullscreen() {
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
  if (!req) return false;
  try {
    const res = req.call(el, { navigationUI: 'hide' });
    if (res && typeof res.catch === 'function') res.catch(() => {});
    return true;
  } catch {
    return false;
  }
}

function toggleAppFullscreen() {
  if (isFullscreenActive()) {
    const exit = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
    if (exit) {
      try {
        const res = exit.call(document);
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        // ignore
      }
    }
  } else {
    requestAppFullscreen();
  }
}

function drawChassisPreview(canvas, engine, chassisId, highlighted = false) {
  const pCtx = canvas?.getContext('2d');
  if (!pCtx || !engine.renderer?.sprites?.drawLander) return;

  const pw = canvas.width;
  const ph = canvas.height;
  const bg = pCtx.createRadialGradient(pw * 0.5, ph * 0.45, 6, pw * 0.5, ph * 0.5, pw * 0.55);
  bg.addColorStop(0, highlighted ? 'rgba(0, 245, 255, 0.24)' : 'rgba(255, 46, 151, 0.16)');
  bg.addColorStop(1, 'rgba(12, 4, 30, 0.92)');
  pCtx.fillStyle = bg;
  pCtx.fillRect(0, 0, pw, ph);

  pCtx.strokeStyle = 'rgba(0, 245, 255, 0.14)';
  pCtx.lineWidth = 1;
  for (let gy = ph * 0.62; gy < ph; gy += 12) {
    pCtx.beginPath();
    pCtx.moveTo(0, gy);
    pCtx.lineTo(pw, gy);
    pCtx.stroke();
  }

  pCtx.save();
  pCtx.translate(pw * 0.5, ph * 0.45);
  pCtx.scale(3.1, 3.1);
  engine.renderer.sprites.drawLander(pCtx, chassisId, 0.42, 0.42, 0.4, null);
  pCtx.restore();
}

export function renderOverlay(root, kind, engine, meta, saveMetaFn, toastFn) {
  root.innerHTML = '';
  if (!kind) return;

  const backdrop = document.createElement('div');
  backdrop.className = `overlay-backdrop ${kind === 'title' ? 'title-mode' : ''}`;

  const panel = document.createElement('div');
  panel.className = `panel ${kind === 'title' ? 'panel-title-screen' : ''}`;

  if (kind === 'title') {
    buildTitlePanel(panel, engine, meta, saveMetaFn, toastFn);
  } else if (kind === 'base') {
    buildBasePanel(panel, engine, toastFn);
  } else if (kind === 'draft') {
    buildDraftPanel(panel, engine);
  } else if (kind === 'crate') {
    buildCratePanel(panel, engine, toastFn);
  } else if (kind === 'paused') {
    buildPausePanel(panel, engine, meta, saveMetaFn);
  } else if (kind === 'debug') {
    buildDebugPanel(panel, engine, meta, saveMetaFn, toastFn);
  } else if (kind === 'gameover') {
    buildGameOverPanel(panel, engine);
  }

  backdrop.appendChild(panel);
  root.appendChild(backdrop);
  window.dispatchEvent(new CustomEvent('vl-overlay-rendered'));
}

function buildTitlePanel(panel, engine, meta, saveMetaFn, toastFn) {
  const starter = CHASSIS_LIST[0];

  panel.innerHTML = `
    <div class="panel-scroll">
      <h1 class="panel-title">VERDANT LANDER</h1>
      <div class="panel-subtitle">ROGUELIKE SURFACE &amp; CRYSTAL CAVE COURIER</div>

      <div class="stat-row">
        <div class="stat-chip">BEST SECTOR: <strong>${meta.bestSector}</strong></div>
        <div class="stat-chip">DELIVERIES: <strong>${meta.totalDeliveries}</strong></div>
      </div>

      <div class="starter-showcase">
        <canvas class="starter-preview-canvas" id="title-preview-canvas" width="180" height="116"></canvas>
        <div class="starter-info">
          <div class="starter-name-row">
            <strong>${starter.name}</strong>
            <span class="card-tag surface">STARTER</span>
          </div>
          <div class="card-desc">${starter.desc}</div>
          <div class="starter-specs">HP ${starter.stats.maxHull} · FUEL ${starter.stats.maxFuel}</div>
        </div>
      </div>
    </div>

    <div class="panel-footer">
      <div class="btn-row">
        <button class="px-btn" id="btn-launch">LAUNCH NEW RUN</button>
        ${window.__pwaInstallPrompt ? `<button class="px-btn px-btn-amber" id="btn-install-pwa" style="flex: 0 0 auto;">⬇ INSTALL APP</button>` : ''}
        <button class="px-btn px-btn-secondary" id="btn-fs-title" style="flex: 0 0 auto;">${isFullscreenActive() ? 'EXIT FULLSCREEN' : '⛶ FULLSCREEN'}</button>
      </div>
    </div>
  `;

  drawChassisPreview(panel.querySelector('#title-preview-canvas'), engine, starter.id, true);

  const launchFullscreenIfMobile = () => {
    if (!isFullscreenActive() && (navigator.maxTouchPoints > 0 || window.innerWidth <= 1024)) {
      requestAppFullscreen();
    }
  };

  panel.querySelector('#btn-launch').addEventListener('click', () => {
    engine.audio.playClick();
    launchFullscreenIfMobile();
    engine.startNewRun();
  });

  const btnInstall = panel.querySelector('#btn-install-pwa');
  if (btnInstall) {
    btnInstall.addEventListener('click', async () => {
      const promptEvt = window.__pwaInstallPrompt;
      if (!promptEvt) return;
      engine.audio.playClick();
      promptEvt.prompt();
      await promptEvt.userChoice.catch(() => {});
      window.__pwaInstallPrompt = null;
      renderOverlay(panel.closest('#overlay-root'), 'title', engine, meta, saveMetaFn, toastFn);
    });
  }

  panel.querySelector('#btn-fs-title').addEventListener('click', () => {
    engine.audio.playClick();
    toggleAppFullscreen();
    setTimeout(() => {
      const btn = panel.querySelector('#btn-fs-title');
      if (btn) btn.textContent = isFullscreenActive() ? 'EXIT FULLSCREEN' : '⛶ FULLSCREEN';
    }, 150);
  });
}

function buildBasePanel(panel, engine, toastFn) {
  const rs = engine.runStats;
  const l = engine.lander;
  const quotaMet = rs.sectorDeliveries >= rs.sectorQuota;
  const offeredContracts = engine.getOfferedContracts ? engine.getOfferedContracts() : engine.contracts.filter((c) => !c.completed);
  const activeTab = engine.baseTab || 'missions';

  // Docking at Base refills both Fuel and Hull to 100%!
  l.fuel = l.maxFuel;
  l.hull = l.maxHull;

  const rerenderBase = () =>
    renderOverlay(panel.closest('#overlay-root'), 'base', engine, engine.meta, engine.cb.onSaveMeta, toastFn);

  panel.innerHTML = `
    <div class="section-head" style="flex: 0 0 auto;">
      <span>BASE — SECTOR ${rs.sector}</span>
      <span>
        <span style="color: var(--accent-amber)">${rs.credits} ₵</span>
        &nbsp;·&nbsp;
        <span style="color: var(--accent-cyan)">${rs.crystals} ◆</span>
      </span>
    </div>

    ${quotaMet ? `
      <div class="btn-row" style="flex: 0 0 auto;">
        <button class="px-btn px-btn-amber" id="btn-extract">
          ASCEND TO SECTOR ${rs.sector + 1} (+ FREE PERK DRAFT)
        </button>
      </div>
    ` : ''}

    <div class="base-tabs" role="tablist">
      <button class="base-tab ${activeTab === 'missions' ? 'active' : ''}" data-tab="missions" role="tab">MISSIONS (${offeredContracts.length})</button>
      <button class="base-tab ${activeTab === 'workshop' ? 'active' : ''}" data-tab="workshop" role="tab">WORKSHOP</button>
      <button class="base-tab ${activeTab === 'landers' ? 'active' : ''}" data-tab="landers" role="tab">LANDERS</button>
    </div>

    <div class="panel-scroll" id="base-tab-body"></div>

    <div class="panel-footer">
      <div class="btn-row">
        <button class="px-btn" id="btn-fly">UNDOCK &amp; FLY</button>
      </div>
    </div>
  `;

  // Wire tab switcher
  panel.querySelectorAll('.base-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.tab;
      if (next === engine.baseTab) return;
      engine.audio.playClick();
      engine.baseTab = next;
      rerenderBase();
    });
  });

  const body = panel.querySelector('#base-tab-body');

  if (activeTab === 'missions') {
    body.innerHTML = `
      <div class="stat-row" style="justify-content: space-between; align-items: center;">
        <div class="stat-chip">QUOTA: <strong>${rs.sectorDeliveries}/${rs.sectorQuota}</strong></div>
        ${offeredContracts.length > 0 ? `<button class="px-btn px-btn-secondary" id="btn-reroll-missions" style="padding: 6px 12px; font-size: 11px;" ${rs.crystals < 1 ? 'disabled' : ''}>REGENERATE MISSIONS (1 ◆)</button>` : ''}
      </div>

      <div class="section-head">
        <span>AVAILABLE MISSIONS (3 ROTATING)</span>
        <span>ROTATES EACH COMPLETION</span>
      </div>
      <div class="grid-cards" id="contracts-grid"></div>
    `;

    const rerollBtn = body.querySelector('#btn-reroll-missions');
    if (rerollBtn) {
      rerollBtn.addEventListener('click', () => {
        if (engine.refreshMissions(1)) {
          toastFn?.('MISSIONS REGENERATED (-1 ◆)', false);
          rerenderBase();
        } else {
          toastFn?.('NEED 1 ◆ CRYSTAL TO REGENERATE', true);
        }
      });
    }

    const cGrid = body.querySelector('#contracts-grid');
    if (offeredContracts.length === 0) {
      cGrid.innerHTML = `<div class="card-desc">All contracts in Sector ${rs.sector} cleared! Ascend to Sector ${rs.sector + 1} for your free Roguelike Perk Draft.</div>`;
    } else {
      for (const c of offeredContracts) {
        const isActive = engine.activeMission && engine.activeMission.id === c.id;
        const zoneClass = c.zoneTag.includes('CAVE') || c.zoneTag.includes('INVASION') ? 'cave' : 'surface';
        const riskClass =
          c.riskTag === 'HEAVY' || c.riskTag === '3 PICKUPS' || c.riskTag === 'MINING' || c.riskTag === 'BOOSTER' ? 'heavy'
          : c.riskTag === 'EXPLOSIVE' || c.riskTag === 'VOLATILE' || c.riskTag === 'THERMAL' || c.riskTag === 'INTERCEPT' || c.riskTag === 'COMBAT' || c.riskTag === 'FRAGILE' || c.riskTag === 'GENTLE' ? 'fragile'
          : c.riskTag === 'STUNTS' || c.riskTag === 'RESCUE' ? 'cave' : '';
        const showDist = c.type !== 'invasion' && c.type !== 'multi_pickup' && c.type !== 'water_haul' && c.type !== 'ore_mine';
        const fromPad = showDist ? engine.world.pads.find((p) => p.id === c.fromPadId) : null;
        const toPad = showDist ? engine.world.pads.find((p) => p.id === c.toPadId) : null;
        const distM = fromPad && toPad ? Math.round(Math.hypot(toPad.x - fromPad.x, toPad.y - fromPad.y) / 8) : null;

        const card = document.createElement('div');
        card.className = `card ${isActive ? 'selected' : ''}`;
        card.innerHTML = `
          <div class="card-header">
            <span>${c.title}</span>
            <span class="card-tag ${zoneClass}">${c.zoneTag}${distM ? ` · ${distM}M` : ''}</span>
          </div>
          <div class="card-desc">${c.desc}</div>
          <div class="card-footer">
            <span class="card-tag ${riskClass}">${c.riskTag}</span>
            <span style="color: var(--accent-amber)">
              +${Math.round(c.reward * rs.payoutMult)} ₵${c.type === 'ore_mine' ? ' EA' : c.type === 'thrill_seeker' ? '+' : ''}${c.crystalReward ? ` <span style="color: var(--accent-cyan)">+${c.crystalReward} ◆</span>` : ''} ${isActive ? '✓' : ''}
            </span>
          </div>
        `;
        card.addEventListener('click', () => {
          engine.audio.playClick();
          engine.acceptContract(c.id, false);
          engine.resumeFromOverlay();
          toastFn(`CONTRACT ACCEPTED: ${c.title}`, false);
        });
        cGrid.appendChild(card);
      }
    }
  } else if (activeTab === 'workshop') {
    const ch = rs.chassis;
    const st = ch.stats;
    const curThrust = Math.round(st.thrust * rs.thrustMult);
    const curFuel = Math.round(st.maxFuel + rs.bonusFuel);
    const stockEff = Math.round(1600 / st.fuelBurn);
    const curEff = Math.round(1600 / (st.fuelBurn * rs.burnMult));
    const curHull = Math.round(st.maxHull + rs.bonusHull);
    const curSafe = Math.round(st.safeSpeed + rs.safeSpeedBonus);
    const stockTurn = +st.turnRate.toFixed(1);
    const curTurn = +(st.turnRate * (1 + (rs.gyroBonus || 0))).toFixed(1);
    const stockLight = st.bonusLight || 0;
    const curLight = (rs.lightLevel || 0) + (rs.perks.floodlight ? 1 : 0);
    const curHeatResist = Math.round((1 - (rs.heatShieldMult ?? 1.0)) * 100);
    const curLaser = +(rs.laserPowerMult ?? 1.0).toFixed(1);

    const statRows = [
      { label: 'THRUST', stock: st.thrust, cur: curThrust, max: 270, fmt: (v) => `${v}` },
      { label: 'TURN RATE', stock: stockTurn, cur: curTurn, max: 6.5, fmt: (v) => v.toFixed(1) },
      { label: 'MAX FUEL', stock: st.maxFuel, cur: curFuel, max: 290, fmt: (v) => `${v}` },
      { label: 'EFFICIENCY', stock: stockEff, cur: curEff, max: 260, fmt: (v) => `${v}` },
      { label: 'MAX HULL', stock: st.maxHull, cur: curHull, max: 300, fmt: (v) => `${v}` },
      { label: 'SAFE LANDING', stock: st.safeSpeed, cur: curSafe, max: 115, fmt: (v) => `${v}` },
      { label: 'HEAT SHIELD', stock: 0, cur: curHeatResist, max: 75, fmt: (v) => `${v}%` },
      { label: 'LASER POWER', stock: 1.0, cur: curLaser, max: 3.5, fmt: (v) => `${v.toFixed(1)}×` },
      { label: 'FLOODLIGHT', stock: stockLight, cur: curLight, max: 6, fmt: (v) => `LV ${v}` }
    ];

    const renderDiffRow = (row) => {
      const basePct = Math.max(0, Math.min(100, (row.stock / row.max) * 100));
      const totalPct = Math.max(basePct, Math.min(100, (row.cur / row.max) * 100));
      const gainPct = Math.max(0, totalPct - basePct);
      const diff = +(row.cur - row.stock).toFixed(1);
      return `
        <div class="stat-diff-row">
          <div class="stat-diff-top">
            <span class="stat-diff-label">${row.label}</span>
            <span class="stat-diff-nums">
              ${row.fmt(row.cur)}${diff > 0 ? `<span class="stat-diff-delta">(+${diff})</span>` : ''}
            </span>
          </div>
          <div class="stat-diff-track">
            ${basePct > 0 ? `<div class="stat-diff-base ${gainPct <= 0 ? 'solo' : ''}" style="width: ${basePct.toFixed(1)}%"></div>` : ''}
            ${gainPct > 0 ? `<div class="stat-diff-gain" style="width: ${gainPct.toFixed(1)}%; ${basePct <= 0 ? 'border-radius: 999px;' : ''}"></div>` : ''}
          </div>
        </div>
      `;
    };

    body.innerHTML = `
      <div class="stats-card">
        <div class="stats-card-head">
          <div class="stats-card-title">
            <canvas class="stats-preview-mini" id="workshop-lander-preview" width="112" height="72"></canvas>
            <div>
              <div>${ch.name}</div>
              <div style="font-size: 10.5px; color: var(--text-dim); font-weight: 600;">STOCK VS UPGRADED TELEMETRY</div>
            </div>
          </div>
          <div class="stats-legend">
            <span><i class="legend-dot stock"></i>STOCK</span>
            <span><i class="legend-dot gain"></i>UPGRADED</span>
          </div>
        </div>
        <div class="stat-diff-grid">
          ${statRows.map(renderDiffRow).join('')}
        </div>
      </div>

      <div class="section-head">
        <span>LANDER WORKSHOP UPGRADES</span>
        <span style="color: var(--accent-amber)">${rs.credits} ₵</span>
      </div>
      <div class="grid-cards" id="workshop-grid"></div>

      <div class="section-head" style="margin-top: 10px;">
        <span>CHASSIS BUFF &amp; APPLIED PERKS</span>
        <span>${rs.perkList.length + (ch.uniqueBuff ? 1 : 0)} ACTIVE</span>
      </div>
      <div class="grid-cards" id="workshop-perks-grid"></div>
    `;

    drawChassisPreview(body.querySelector('#workshop-lander-preview'), engine, ch.id, true);

    const wpGrid = body.querySelector('#workshop-perks-grid');
    if (ch.uniqueBuff) {
      const bCard = document.createElement('div');
      bCard.className = 'card selected';
      bCard.style.cursor = 'default';
      bCard.innerHTML = `
        <div class="card-header">
          <span>★ ${ch.uniqueBuff.name}</span>
          <span class="card-tag surface">CHASSIS BUFF</span>
        </div>
        <div class="card-desc" style="color: var(--accent-green);">${ch.uniqueBuff.desc}</div>
      `;
      wpGrid.appendChild(bCard);
    }
    if (rs.perkList.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'card-desc';
      empty.textContent = 'No sector or relic perks applied yet. Clear 3 missions to ascend or recover a Heavy Relic Crate!';
      wpGrid.appendChild(empty);
    } else {
      for (const pid of rs.perkList) {
        const p = PERK_POOL.find((x) => x.id === pid);
        if (!p) continue;
        const pCard = document.createElement('div');
        pCard.className = 'card';
        pCard.style.cursor = 'default';
        pCard.innerHTML = `
          <div class="card-header">
            <span>${p.name}</span>
            <span class="card-tag cave">${p.tag}</span>
          </div>
          <div class="card-desc">
            <div style="color: var(--accent-green);">▲ ${p.boon || p.desc}</div>
            ${p.curse ? `<div style="color: #ff5c7a;">▼ ${p.curse}</div>` : ''}
          </div>
        `;
        wpGrid.appendChild(pCard);
      }
    }

    const wGrid = body.querySelector('#workshop-grid');
    for (const up of WORKSHOP_UPGRADES) {
      const lvl = up.getLevel(rs);
      const maxed = lvl >= up.maxLevel;
      const cost = up.baseCost + lvl * up.stepCost;
      const canAfford = rs.credits >= cost && !maxed;

      const card = document.createElement('div');
      card.className = `card ${!canAfford && !maxed ? 'locked' : ''}`;
      card.innerHTML = `
        <div class="card-header">
          <span>${up.name}</span>
          <span class="card-tag">LV ${lvl}/${up.maxLevel}</span>
        </div>
        <div class="card-desc">${up.desc}</div>
        <div class="card-footer">
          <span style="color: ${maxed ? 'var(--accent-green)' : 'var(--accent-amber)'}">${maxed ? 'MAXED' : `${cost} ₵`}</span>
          <span style="color: ${canAfford ? 'var(--accent-green)' : 'var(--text-dim)'}">${maxed ? '★' : 'UPGRADE'}</span>
        </div>
      `;
      card.addEventListener('click', () => {
        if (maxed) return;
        if (rs.credits < cost) {
          toastFn(`NEED ${cost} ₵ FOR ${up.name}`, true);
          return;
        }
        rs.credits -= cost;
        up.buy(rs);
        engine.syncLanderStats(up.id === 'fuel', up.id === 'hull' ? 25 : 0);
        engine.audio.playUpgrade();
        engine.saveRunAutoSave();
        engine.cb.onHudUpdate(engine);
        rerenderBase();
      });
      wGrid.appendChild(card);
    }
  } else {
    // LANDER PURCHASE & HANGAR TAB
    body.innerHTML = `
      <div class="section-head">
        <span>LANDER PURCHASE &amp; HANGAR</span>
        <span style="color: var(--accent-cyan)">${rs.crystals} ◆ CRYSTALS</span>
      </div>
      <div class="grid-cards" id="hangar-grid"></div>
    `;

    const hGrid = body.querySelector('#hangar-grid');
    const ownedList = Array.isArray(rs.ownedChassis) ? rs.ownedChassis : [rs.chassisId];
    for (const ch of CHASSIS_LIST) {
      const owned = ownedList.includes(ch.id);
      const equipped = rs.chassisId === ch.id;
      const canAfford = rs.crystals >= ch.costCrystals;
      const card = document.createElement('div');
      card.className = `card ${equipped ? 'selected' : ''} ${!owned && !canAfford ? 'locked' : ''}`;
      card.innerHTML = `
        <div class="card-header">
          <span>${ch.name}</span>
          <span class="card-tag ${equipped ? 'surface' : owned ? 'cave' : ''}">${equipped ? 'EQUIPPED' : owned ? 'OWNED' : ch.tag}</span>
        </div>
        <div class="lander-preview-wrap">
          <canvas class="lander-preview-canvas" width="176" height="112"></canvas>
        </div>
        <div class="card-desc">${ch.desc}</div>
        ${ch.uniqueBuff ? `<div class="card-desc" style="color: var(--accent-green); font-weight: 700;">★ ${ch.uniqueBuff.name}: ${ch.uniqueBuff.desc}</div>` : ''}
        <div class="card-footer">
          <span>HP ${ch.stats.maxHull} · FUEL ${ch.stats.maxFuel}</span>
          <span style="color: ${equipped ? 'var(--accent-green)' : 'var(--accent-cyan)'}">
            ${equipped ? 'ACTIVE' : owned ? 'EQUIP' : `${ch.costCrystals} ◆ BUY`}
          </span>
        </div>
      `;
      drawChassisPreview(card.querySelector('.lander-preview-canvas'), engine, ch.id, equipped);

      card.addEventListener('click', () => {
        if (equipped) return;
        const res = engine.buyOrEquipChassis(ch.id);
        if (!res.ok) {
          engine.audio.playClick();
          toastFn(res.reason, true);
          return;
        }
        toastFn(res.bought ? `PURCHASED & EQUIPPED ${res.name}!` : `EQUIPPED ${res.name}`, false);
        rerenderBase();
      });
      hGrid.appendChild(card);
    }
  }

  // Extract button
  const btnExtract = panel.querySelector('#btn-extract');
  if (btnExtract) {
    btnExtract.addEventListener('click', () => {
      engine.audio.playDelivery();
      engine.startSectorDraft();
    });
  }

  panel.querySelector('#btn-fly').addEventListener('click', () => {
    engine.audio.playClick();
    engine.resumeFromOverlay();
  });
}

function buildDraftPanel(panel, engine) {
  const rs = engine.runStats;
  panel.innerHTML = `
    <h2 class="panel-title">SECTOR ${rs.sector} CLEARED!</h2>
    <div class="panel-subtitle">CHOOSE 1 MONKEY'S-PAW MODULE FOR SECTOR ${rs.sector + 1} (BOON + CURSE)</div>
    <div class="grid-cards" id="draft-grid"></div>
  `;

  const grid = panel.querySelector('#draft-grid');
  for (const perk of engine.pendingDraftChoices) {
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <div class="card-header">
        <span>${perk.name}</span>
        <span class="card-tag cave">${perk.tag}</span>
      </div>
      <div class="card-desc">
        <div style="color: var(--accent-green); margin-bottom: 3px;">▲ ${perk.boon || perk.desc}</div>
        ${perk.curse ? `<div style="color: #ff5c7a;">▼ ${perk.curse}</div>` : ''}
      </div>
      <div class="card-footer">
        <span style="color: var(--accent-amber)">ACCEPT TRADE-OFF &gt;</span>
      </div>
    `;
    card.addEventListener('click', () => {
      engine.chooseDraftPerk(perk.id);
    });
    grid.appendChild(card);
  }
}

function buildCratePanel(panel, engine) {
  panel.innerHTML = `
    <h2 class="panel-title">MYSTERY RELIC CRATE</h2>
    <div class="panel-subtitle">HEAVY SALVAGE DELIVERED TO HOME BASE</div>
    <div class="card" style="cursor: default; margin-bottom: 10px;">
      <div class="card-header">
        <span>ARE YOU SURE YOU WANT TO OPEN IT?</span>
        <span class="card-tag heavy">RELIC</span>
      </div>
      <div class="card-desc">
        Cracking this sealed crate immediately binds a <strong>random Monkey's-Paw Perk</strong> to your lander — one powerful boon paired with one limiting curse!
        <br><br>
        Or keep it sealed and sell it to the Guild for a safe <strong>+50 ₵</strong>.
      </div>
    </div>
    <div class="btn-row">
      <button class="px-btn" id="btn-crate-open">OPEN CRATE (RANDOM PERK)</button>
      <button class="px-btn px-btn-amber" id="btn-crate-sell">SELL SEALED (+50 ₵)</button>
    </div>
  `;

  panel.querySelector('#btn-crate-open').addEventListener('click', () => {
    engine.openMysteryCrate();
  });
  panel.querySelector('#btn-crate-sell').addEventListener('click', () => {
    engine.sellMysteryCrate();
  });
}

function buildPausePanel(panel, engine, meta, saveMetaFn) {
  if (typeof window.__vlCancelCapture === 'function') {
    window.__vlCancelCapture();
  }
  const activeTab = engine.pauseTab === 'gamepad' ? 'controls' : (engine.pauseTab || 'audio');
  const musicPct = Math.round((meta.settings.musicVol ?? 0.75) * 100);
  const sfxPct = Math.round((meta.settings.sfxVol ?? 0.8) * 100);
  const invBumpers = Boolean(meta.settings.invertBumpers);
  const invTriggers = Boolean(meta.settings.invertTriggers);
  const invPan = Boolean(meta.settings.invertStickPan);

  const rerenderPause = () =>
    renderOverlay(panel.closest('#overlay-root'), 'paused', engine, meta, saveMetaFn, engine.cb?.onToast);

  panel.innerHTML = `
    <div style="flex: 0 0 auto;">
      <h2 class="panel-title">PAUSED</h2>
      <div class="panel-subtitle">SECTOR ${engine.runStats.sector} · ${engine.runStats.credits} ₵ · ${engine.runStats.crystals} ◆</div>
    </div>

    <div class="base-tabs" role="tablist">
      <button class="base-tab ${activeTab === 'audio' ? 'active' : ''}" data-tab="audio" role="tab">AUDIO</button>
      <button class="base-tab ${activeTab === 'controls' ? 'active' : ''}" data-tab="controls" role="tab">CONTROLS</button>
      <button class="base-tab ${activeTab === 'system' ? 'active' : ''}" data-tab="system" role="tab">SYSTEM</button>
    </div>

    <div class="panel-scroll" id="pause-tab-body"></div>

    <div class="panel-footer">
      <div class="btn-row">
        <button class="px-btn" id="btn-resume">RESUME FLIGHT</button>
        <button class="px-btn px-btn-danger" id="btn-abandon">END RUN</button>
      </div>
    </div>
  `;

  panel.querySelectorAll('.base-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.tab;
      if (next === engine.pauseTab) return;
      engine.audio.playClick();
      engine.pauseTab = next;
      rerenderPause();
    });
  });

  const body = panel.querySelector('#pause-tab-body');

  if (activeTab === 'audio') {
    body.innerHTML = `
      <div class="slider-row">
        <div class="slider-head">
          <strong>MUSIC VOLUME</strong>
          <span class="slider-val" id="val-music">${musicPct}%</span>
        </div>
        <input class="synth-slider" id="slider-music" type="range" min="0" max="100" step="1" value="${musicPct}" aria-label="Music Volume" />
      </div>

      <div class="slider-row">
        <div class="slider-head">
          <strong>SFX VOLUME</strong>
          <span class="slider-val" id="val-sfx">${sfxPct}%</span>
        </div>
        <input class="synth-slider" id="slider-sfx" type="range" min="0" max="100" step="1" value="${sfxPct}" aria-label="SFX Volume" />
      </div>
    `;

    const musicSlider = body.querySelector('#slider-music');
    const musicValEl = body.querySelector('#val-music');
    musicSlider.addEventListener('input', () => {
      const pct = Number(musicSlider.value);
      const vol = pct / 100;
      meta.settings.musicVol = vol;
      meta.settings.muted = vol === 0 && (meta.settings.sfxVol ?? 0.8) === 0;
      musicValEl.textContent = `${pct}%`;
      engine.audio.unlock();
      engine.audio.setMusicVolume(vol);
      saveMetaFn();
    });

    const sfxSlider = body.querySelector('#slider-sfx');
    const sfxValEl = body.querySelector('#val-sfx');
    sfxSlider.addEventListener('input', () => {
      const pct = Number(sfxSlider.value);
      const vol = pct / 100;
      meta.settings.sfxVol = vol;
      meta.settings.muted = vol === 0 && (meta.settings.musicVol ?? 0.75) === 0;
      sfxValEl.textContent = `${pct}%`;
      engine.audio.unlock();
      engine.audio.setSfxVolume(vol);
      saveMetaFn();
    });
    sfxSlider.addEventListener('change', () => {
      if (Number(sfxSlider.value) > 0) {
        engine.audio.playClick();
      }
    });
  } else if (activeTab === 'controls') {
    const keyBinds = meta.settings.keyBinds || (meta.settings.keyBinds = {});
    const padBinds = meta.settings.padBinds || (meta.settings.padBinds = {});
    const keyRows = [
      { action: 'steerLeft', label: 'STEER LEFT (RIGHT THRUSTER)' },
      { action: 'steerRight', label: 'STEER RIGHT (LEFT THRUSTER)' },
      { action: 'thrustBoth', label: 'BOTH THRUSTERS' },
      { action: 'zoomIn', label: 'ZOOM IN' },
      { action: 'zoomOut', label: 'ZOOM OUT' },
      { action: 'boost', label: 'AFTERBURNER BOOST' },
      { action: 'winch', label: 'ATTACH / DETACH CARGO' },
      { action: 'chute', label: 'DEPLOY / REPACK CHUTE' },
      { action: 'recenter', label: 'RECENTER CAMERA' },
      { action: 'base', label: 'OPEN BASE HANGAR' },
      { action: 'pause', label: 'PAUSE / RESUME' }
    ];
    const padRows = [
      { action: 'thrustLeft', label: 'LEFT THRUSTER' },
      { action: 'thrustRight', label: 'RIGHT THRUSTER' },
      { action: 'boost', label: 'AFTERBURNER BOOST' },
      { action: 'winch', label: 'ATTACH / DETACH CARGO' },
      { action: 'chute', label: 'DEPLOY / REPACK CHUTE' },
      { action: 'recenter', label: 'RECENTER CAMERA' },
      { action: 'pause', label: 'PAUSE GAME' }
    ];

    const keyLabelFor = (action) => {
      const codes = keyBinds[action] || DEFAULT_KEY_BINDS[action] || [];
      return codes.map(formatKeyCode).join(' / ');
    };
    const padLabelFor = (action) => {
      const idx = typeof padBinds[action] === 'number' ? padBinds[action] : DEFAULT_PAD_BINDS[action];
      return formatPadButton(idx);
    };

    const touchOverride = meta.settings.touchControlsOverride || 'auto';
    const touchOverrideLabel =
      touchOverride === 'show' ? 'ALWAYS SHOW'
      : touchOverride === 'hide' ? 'ALWAYS HIDE'
      : 'AUTO (TOUCH)';

    body.innerHTML = `
      <div class="toggle-row" style="margin-bottom: 10px;">
        <div>
          <strong>ON-SCREEN TOUCH CONTROLS</strong>
          <div class="card-desc">Auto-hides on devices without a touchscreen, or override manually.</div>
        </div>
        <button class="px-btn ${touchOverride === 'auto' ? 'px-btn-secondary' : ''}" id="btn-touch-override" style="min-width: 128px;">${touchOverrideLabel}</button>
      </div>

      <div class="section-head">
        <span>KEYBOARD HOTKEYS</span>
        <button class="px-btn px-btn-secondary" id="btn-reset-controls" style="padding: 4px 10px; font-size: 10px;">RESET DEFAULTS</button>
      </div>

      ${keyRows.map((r) => `
        <div class="toggle-row" style="padding: 8px 12px;">
          <div>
            <strong>${r.label}</strong>
          </div>
          <button class="px-btn px-btn-secondary btn-rebind-key" data-action="${r.action}" style="min-width: 118px; padding: 6px 10px;">${keyLabelFor(r.action)}</button>
        </div>
      `).join('')}

      <div class="section-head" style="margin-top: 10px;">
        <span>GAMEPAD BUTTONS</span>
        <span style="color: var(--accent-cyan)">L-STICK PAN · LT/RT ZOOM</span>
      </div>

      ${padRows.map((r) => `
        <div class="toggle-row" style="padding: 8px 12px;">
          <div>
            <strong>${r.label}</strong>
          </div>
          <button class="px-btn px-btn-secondary btn-rebind-pad" data-action="${r.action}" style="min-width: 118px; padding: 6px 10px;">${padLabelFor(r.action)}</button>
        </div>
      `).join('')}

      <div class="section-head" style="margin-top: 10px;">
        <span>GAMEPAD AXES &amp; SWAP</span>
      </div>

      <div class="toggle-row">
        <div>
          <strong>INVERT BUMPERS (LEFT / RIGHT THRUST)</strong>
          <div class="card-desc">Swaps Left &amp; Right thruster buttons.</div>
        </div>
        <button class="px-btn ${invBumpers ? '' : 'px-btn-secondary'}" id="btn-inv-bumpers">${invBumpers ? 'INVERTED' : 'NORMAL'}</button>
      </div>

      <div class="toggle-row">
        <div>
          <strong>INVERT TRIGGERS (LT / RT ZOOM)</strong>
          <div class="card-desc">Swaps analog trigger zoom direction (normal: LT = Out, RT = In).</div>
        </div>
        <button class="px-btn ${invTriggers ? '' : 'px-btn-secondary'}" id="btn-inv-triggers">${invTriggers ? 'INVERTED' : 'NORMAL'}</button>
      </div>

      <div class="toggle-row">
        <div>
          <strong>INVERT STICK PAN (LEFT STICK)</strong>
          <div class="card-desc">Flips Left Thumbstick camera pan axes.</div>
        </div>
        <button class="px-btn ${invPan ? '' : 'px-btn-secondary'}" id="btn-inv-pan">${invPan ? 'INVERTED' : 'NORMAL'}</button>
      </div>
    `;

    let cleanupCapture = null;
    const cancelActiveCapture = () => {
      if (cleanupCapture) {
        cleanupCapture();
        cleanupCapture = null;
      }
      window.__vlCapturingControl = false;
      window.__vlCancelCapture = null;
    };

    body.querySelectorAll('.btn-rebind-key').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action;
        const wasSame = btn.dataset.capturing === '1';
        cancelActiveCapture();
        if (wasSame) {
          rerenderPause();
          return;
        }
        engine.audio.playClick();
        btn.dataset.capturing = '1';
        btn.textContent = 'PRESS KEY...';
        btn.className = 'px-btn btn-rebind-key';
        window.__vlCapturingControl = true;

        const onKey = (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.code === 'Escape' && action !== 'pause') {
            cancelActiveCapture();
            rerenderPause();
            return;
          }
          meta.settings.keyBinds[action] = [e.code];
          saveMetaFn();
          engine.audio.playClick();
          cancelActiveCapture();
          rerenderPause();
        };
        window.addEventListener('keydown', onKey, true);
        cleanupCapture = () => {
          window.removeEventListener('keydown', onKey, true);
        };
        window.__vlCancelCapture = cancelActiveCapture;
      });
    });

    body.querySelectorAll('.btn-rebind-pad').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action;
        const wasSame = btn.dataset.capturing === '1';
        cancelActiveCapture();
        if (wasSame) {
          rerenderPause();
          return;
        }
        engine.audio.playClick();
        btn.dataset.capturing = '1';
        btn.textContent = 'PRESS BTN...';
        btn.className = 'px-btn btn-rebind-pad';
        window.__vlCapturingControl = true;

        // Snapshot already-held buttons so we wait for a fresh press
        const snapshot = new Set();
        const padsInit = navigator.getGamepads ? navigator.getGamepads() : [];
        for (const gp of padsInit) {
          if (gp && gp.connected) {
            gp.buttons.forEach((b, i) => {
              if (b && (b.pressed || b.value >= 0.5)) snapshot.add(i);
            });
          }
        }

        let rafId = null;
        const onCancelKey = (e) => {
          if (e.code === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            cancelActiveCapture();
            rerenderPause();
          }
        };
        window.addEventListener('keydown', onCancelKey, true);

        const pollPad = () => {
          const pads = navigator.getGamepads ? navigator.getGamepads() : [];
          for (const gp of pads) {
            if (!gp || !gp.connected) continue;
            for (let i = 0; i < gp.buttons.length; i++) {
              const b = gp.buttons[i];
              const down = Boolean(b && (b.pressed || b.value >= 0.5));
              if (down && !snapshot.has(i)) {
                meta.settings.padBinds[action] = i;
                saveMetaFn();
                engine.audio.playClick();
                cancelActiveCapture();
                rerenderPause();
                return;
              }
              if (!down) snapshot.delete(i);
            }
          }
          rafId = requestAnimationFrame(pollPad);
        };
        rafId = requestAnimationFrame(pollPad);

        cleanupCapture = () => {
          if (rafId !== null) cancelAnimationFrame(rafId);
          window.removeEventListener('keydown', onCancelKey, true);
        };
        window.__vlCancelCapture = cancelActiveCapture;
      });
    });

    body.querySelector('#btn-touch-override')?.addEventListener('click', () => {
      cancelActiveCapture();
      engine.audio.playClick();
      const order = ['auto', 'show', 'hide'];
      const cur = meta.settings.touchControlsOverride || 'auto';
      const next = order[(order.indexOf(cur) + 1) % order.length];
      meta.settings.touchControlsOverride = next;
      saveMetaFn();
      engine.cb?.onHudUpdate?.(engine);
      rerenderPause();
    });

    body.querySelector('#btn-reset-controls')?.addEventListener('click', () => {
      cancelActiveCapture();
      engine.audio.playClick();
      meta.settings.touchControlsOverride = 'auto';
      meta.settings.keyBinds = Object.fromEntries(
        Object.entries(DEFAULT_KEY_BINDS).map(([k, v]) => [k, [...v]])
      );
      meta.settings.padBinds = { ...DEFAULT_PAD_BINDS };
      meta.settings.invertBumpers = false;
      meta.settings.invertTriggers = false;
      meta.settings.invertStickPan = false;
      saveMetaFn();
      rerenderPause();
    });

    const wireInvertToggle = (id, key) => {
      const btn = body.querySelector(id);
      if (!btn) return;
      btn.addEventListener('click', () => {
        engine.audio.playClick();
        meta.settings[key] = !meta.settings[key];
        saveMetaFn();
        const on = Boolean(meta.settings[key]);
        btn.textContent = on ? 'INVERTED' : 'NORMAL';
        btn.className = `px-btn ${on ? '' : 'px-btn-secondary'}${btn.classList.contains('gp-focus') ? ' gp-focus' : ''}`;
      });
    };
    wireInvertToggle('#btn-inv-bumpers', 'invertBumpers');
    wireInvertToggle('#btn-inv-triggers', 'invertTriggers');
    wireInvertToggle('#btn-inv-pan', 'invertStickPan');
  } else {
    const iosNonStandalone = isIosDevice() && !isStandalonePwa();
    const fsSupported = !iosNonStandalone && isFullscreenSupported();
    const fsDesc = iosNonStandalone
      ? 'iOS Safari requires Share → Add to Home Screen for fullscreen.'
      : isStandalonePwa()
        ? 'Running in Home Screen standalone fullscreen mode.'
        : 'Hides mobile browser address bar &amp; system UI for full play area.';
    const fsLabel = isStandalonePwa()
      ? 'ACTIVE'
      : iosNonStandalone
        ? 'HOME SCREEN'
        : isFullscreenActive()
          ? 'EXIT'
          : '⛶ FULL';

    body.innerHTML = `
      <div class="toggle-row">
        <div>
          <strong>BROWSER FULLSCREEN</strong>
          <div class="card-desc">${fsDesc}</div>
        </div>
        <button class="px-btn px-btn-secondary" id="btn-toggle-fs" ${!fsSupported || isStandalonePwa() ? 'disabled' : ''}>${fsLabel}</button>
      </div>

      <div class="toggle-row">
        <div>
          <strong>DEBUG CONSOLE</strong>
          <div class="card-desc">Spawn meteor storms, swap any lander, skip sectors, and boost stats.</div>
        </div>
        <button class="px-btn px-btn-secondary" id="btn-open-debug">DEBUG</button>
      </div>
    `;

    body.querySelector('#btn-toggle-fs')?.addEventListener('click', () => {
      if (!fsSupported || isStandalonePwa()) return;
      engine.audio.playClick();
      toggleAppFullscreen();
      setTimeout(() => {
        const btn = body.querySelector('#btn-toggle-fs');
        if (btn) btn.textContent = isFullscreenActive() ? 'EXIT' : '⛶ FULL';
      }, 150);
    });

    body.querySelector('#btn-open-debug').addEventListener('click', () => {
      engine.audio.playClick();
      engine.openDebugMenu();
    });
  }

  panel.querySelector('#btn-resume').addEventListener('click', () => {
    engine.audio.playClick();
    engine.resumeFromOverlay();
  });

  panel.querySelector('#btn-abandon').addEventListener('click', () => {
    engine.audio.playClick();
    engine.abandonRunToTitle();
  });
}

const DEBUG_PIN_CODE = '020991';

function hasNoHardwareKeyboard() {
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    (window.matchMedia?.('(any-pointer: coarse)').matches ?? false)
  );
}

function buildDebugPinPanel(panel, engine, meta, saveMetaFn, toastFn) {
  let entered = '';
  let showNumpad = hasNoHardwareKeyboard();
  let errorMsg = '';

  const cleanup = () => {
    window.removeEventListener('keydown', onPinKeyDown, true);
    if (window.__vlPinCleanup === cleanup) window.__vlPinCleanup = null;
  };
  if (typeof window.__vlPinCleanup === 'function') window.__vlPinCleanup();
  window.__vlPinCleanup = cleanup;

  const trySubmit = () => {
    if (entered === DEBUG_PIN_CODE) {
      cleanup();
      meta.debugUnlocked = true;
      saveMetaFn();
      engine.audio.playUpgrade();
      toastFn?.('DEBUG MODE UNLOCKED', false);
      buildDebugPanel(panel, engine, meta, saveMetaFn, toastFn);
    } else if (entered.length >= DEBUG_PIN_CODE.length) {
      engine.audio.playWarning();
      entered = '';
      errorMsg = 'INCORRECT PIN';
      renderPinUi();
    }
  };

  const pushDigit = (d) => {
    if (entered.length >= DEBUG_PIN_CODE.length) return;
    errorMsg = '';
    entered += d;
    engine.audio.playClick();
    renderPinUi();
    if (entered.length === DEBUG_PIN_CODE.length) {
      setTimeout(trySubmit, 90);
    }
  };

  const backspace = () => {
    if (!entered.length) return;
    errorMsg = '';
    entered = entered.slice(0, -1);
    engine.audio.playClick();
    renderPinUi();
  };

  function onPinKeyDown(e) {
    if (engine.mode !== 'debug' || meta.debugUnlocked) {
      cleanup();
      return;
    }
    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      pushDigit(e.key);
    } else if (e.code === 'Backspace') {
      e.preventDefault();
      e.stopPropagation();
      backspace();
    } else if (e.code === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      trySubmit();
    } else if (e.code === 'Escape' || e.code === 'F9' || e.code === 'Backquote') {
      e.preventDefault();
      e.stopPropagation();
      cleanup();
      engine.audio.playClick();
      engine.resumeFromOverlay();
    }
  }
  window.addEventListener('keydown', onPinKeyDown, true);

  function renderPinUi() {
    const slots = Array.from({ length: DEBUG_PIN_CODE.length }, (_, i) => {
      const filled = i < entered.length;
      return `<div style="width: 28px; height: 34px; border: 2px solid ${errorMsg ? 'var(--accent-pink)' : filled ? 'var(--accent-cyan)' : 'var(--border-mid)'}; border-radius: 4px; display: flex; align-items: center; justify-content: center; font-size: 16px; color: var(--accent-cyan); background: rgba(12, 8, 30, 0.75);">${filled ? '●' : ''}</div>`;
    }).join('');

    panel.innerHTML = `
      <div style="text-align: center; padding: 8px 4px;">
        <h2 class="panel-title">DEBUG LOCKED</h2>
        <div class="panel-subtitle" style="margin-bottom: 14px;">${errorMsg ? `<span style="color: var(--accent-pink)">${errorMsg}</span>` : showNumpad ? 'ENTER 6-DIGIT PIN' : 'TYPE 6-DIGIT PIN ON KEYBOARD'}</div>

        <div style="display: flex; gap: 8px; justify-content: center; margin-bottom: 14px;">${slots}</div>

        ${showNumpad ? `
          <div style="display: grid; grid-template-columns: repeat(3, 56px); gap: 8px; justify-content: center; margin-bottom: 14px;">
            ${['1', '2', '3', '4', '5', '6', '7', '8', '9', 'CLR', '0', '⌫'].map((k) => `
              <button class="px-btn px-btn-secondary pin-pad-btn" data-key="${k}" style="padding: 10px 0; font-size: 14px;">${k}</button>
            `).join('')}
          </div>
        ` : ''}

        <div class="btn-row" style="justify-content: center;">
          ${!showNumpad ? '<button class="px-btn px-btn-secondary" id="btn-show-numpad">NUMPAD</button>' : ''}
          <button class="px-btn px-btn-secondary" id="btn-pin-cancel">CANCEL</button>
        </div>
      </div>
    `;

    panel.querySelectorAll('.pin-pad-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.key;
        if (k === 'CLR') {
          entered = '';
          errorMsg = '';
          engine.audio.playClick();
          renderPinUi();
        } else if (k === '⌫') {
          backspace();
        } else {
          pushDigit(k);
        }
      });
    });

    panel.querySelector('#btn-show-numpad')?.addEventListener('click', () => {
      engine.audio.playClick();
      showNumpad = true;
      renderPinUi();
    });

    panel.querySelector('#btn-pin-cancel')?.addEventListener('click', () => {
      cleanup();
      engine.audio.playClick();
      engine.resumeFromOverlay();
    });
  }

  renderPinUi();
}

function buildDebugPanel(panel, engine, meta, saveMetaFn, toastFn) {
  if (!meta.debugUnlocked) {
    buildDebugPinPanel(panel, engine, meta, saveMetaFn, toastFn);
    return;
  }
  const rs = engine.runStats;
  const stormPhase = engine.meteorStorm?.phase || 'idle';
  const iss = engine.issUrine || { status: 'OFFLINE', level: null, recycleCount: 0 };
  const issLevelText = typeof iss.level === 'number' ? `${iss.level.toFixed(1)}%` : '--%';

  panel.innerHTML = `
    <div class="panel-scroll">
      <h2 class="panel-title">DEBUG CONSOLE</h2>
      <div class="panel-subtitle">SECTOR ${rs.sector} · ${rs.chassis.name} · STORM: ${stormPhase.toUpperCase()}</div>

      <div class="section-head"><span>ISS LIVE TELEMETRY (NODE3000005)</span><span style="color: var(--accent-cyan)">${iss.status}</span></div>
      <div class="stat-row" style="justify-content: space-between; align-items: center;">
        <div class="stat-chip" style="border-color: var(--accent-amber)">
          ISS URINE TANK: <strong id="dbg-iss-urine" style="color: var(--accent-amber)">${issLevelText}</strong>
          <span style="opacity: 0.7; margin-left: 6px;">(${iss.recycleCount || 0} RECYCLES)</span>
        </div>
        <button class="px-btn px-btn-amber" id="dbg-yellow-rain">☔ TEST YELLOW RAIN</button>
      </div>

      <div class="section-head"><span>RANDOM EVENTS &amp; QUICK ACTIONS</span><span></span></div>
      <div class="btn-row">
        <button class="px-btn px-btn-danger" id="dbg-storm">☄ METEOR STORM</button>
        <button class="px-btn px-btn-danger" id="dbg-pods">👾 ALIEN PODS</button>
        <button class="px-btn px-btn-danger" id="dbg-tentacles">🐙 TENTACLES</button>
        <button class="px-btn px-btn-amber" id="dbg-zerog">⚡ ZERO-G STORM</button>
        <button class="px-btn px-btn-amber" id="dbg-elec">⚡ ELEC STORM</button>
        <button class="px-btn px-btn-amber" id="dbg-dust">🌪 DUST STORM</button>
        <button class="px-btn" id="dbg-fracture">🌀 REALITY FRACTURE</button>
        <button class="px-btn px-btn-secondary" id="dbg-stop-storm">CLEAR EVENT</button>
      </div>
      <div class="btn-row">
        <button class="px-btn px-btn-amber" id="dbg-next-sec">NEXT SECTOR (${rs.sector + 1})</button>
        <button class="px-btn px-btn-amber" id="dbg-next-sec-10">SECTOR +10 (${rs.sector + 10})</button>
        <button class="px-btn px-btn-secondary" id="dbg-draft">PERK DRAFT</button>
        <button class="px-btn px-btn-secondary" id="dbg-chute">🪂 GIVE PARACHUTE PERK</button>
        <button class="px-btn px-btn-secondary" id="dbg-boost">🔥 GIVE BOOST PERK</button>
        <button class="px-btn px-btn-secondary" id="dbg-refresh-missions">REFRESH 3 MISSIONS</button>
        <button class="px-btn px-btn-amber" id="dbg-easter-egg">🥚 SPAWN EASTER EGG</button>
        <button class="px-btn px-btn-secondary" id="dbg-currency">+500 ₵ / +20 ◆</button>
        <button class="px-btn px-btn-secondary" id="dbg-refill">REFILL 100%</button>
      </div>

      <div class="section-head"><span>CHEAT TOGGLES</span><span>GOD MODE</span></div>
      <div class="btn-row">
        <button class="px-btn ${engine.debugInfiniteFuel ? '' : 'px-btn-secondary'}" id="dbg-inf-fuel">
          &#9670; INFINITE FUEL: ${engine.debugInfiniteFuel ? 'ON' : 'OFF'}
        </button>
        <button class="px-btn ${engine.debugInfiniteHealth ? '' : 'px-btn-secondary'}" id="dbg-inf-health">
          &#9670; INFINITE HEALTH: ${engine.debugInfiniteHealth ? 'ON' : 'OFF'}
        </button>
        <button class="px-btn ${engine.debugNoCaveDarkness ? '' : 'px-btn-secondary'}" id="dbg-no-darkness">
          &#9670; CAVE DARKNESS: ${engine.debugNoCaveDarkness ? 'OFF' : 'ON'}
        </button>
        <button class="px-btn ${getWorldTheme(engine.worldThemeId).isAlien ? '' : 'px-btn-secondary'}" id="dbg-world-theme">
          &#9670; WORLD: ${getWorldTheme(engine.worldThemeId).name}
        </button>
      </div>

      <div class="section-head"><span>SWAP LANDER CHASSIS (LIVE)</span><span>${rs.chassis.name}</span></div>
      <div class="btn-row" id="dbg-chassis-row"></div>

      <div class="section-head"><span>INCREASE LANDER STATS (+1 LEVEL)</span><span>MAX ALL</span></div>
      <div class="btn-row" id="dbg-stats-row"></div>
      <div class="btn-row">
        <button class="px-btn px-btn-amber" id="dbg-max-stats">MAX ALL LANDER STATS</button>
      </div>
    </div>

    <div class="panel-footer">
      <div class="btn-row">
        <button class="px-btn" id="dbg-resume">RESUME FLIGHT</button>
      </div>
    </div>
  `;

  const refresh = () =>
    renderOverlay(panel.closest('#overlay-root'), 'debug', engine, meta, saveMetaFn, toastFn);

  panel.querySelector('#dbg-storm').addEventListener('click', () => {
    engine.audio.playClick();
    engine.resumeFromOverlay();
    engine.triggerRandomEvent('meteor_storm', true);
  });

  panel.querySelector('#dbg-pods').addEventListener('click', () => {
    engine.audio.playClick();
    engine.resumeFromOverlay();
    engine.triggerRandomEvent('alien_invasion', true);
  });

  panel.querySelector('#dbg-tentacles').addEventListener('click', () => {
    engine.audio.playClick();
    engine.resumeFromOverlay();
    engine.triggerRandomEvent('tentacle_infestation', true);
  });

  panel.querySelector('#dbg-zerog').addEventListener('click', () => {
    engine.audio.playClick();
    engine.resumeFromOverlay();
    engine.triggerRandomEvent('gravity_storm', true);
  });

  panel.querySelector('#dbg-elec').addEventListener('click', () => {
    engine.audio.playClick();
    engine.resumeFromOverlay();
    engine.triggerRandomEvent('electrical_storm', true);
  });

  panel.querySelector('#dbg-dust').addEventListener('click', () => {
    engine.audio.playClick();
    engine.resumeFromOverlay();
    engine.triggerRandomEvent('dust_storm', true);
  });

  panel.querySelector('#dbg-fracture').addEventListener('click', () => {
    engine.audio.playClick();
    engine.resumeFromOverlay();
    engine.triggerRandomEvent('reality_fracture', true);
  });

  panel.querySelector('#dbg-stop-storm').addEventListener('click', () => {
    engine.audio.playClick();
    engine.clearActiveEvent(false);
    refresh();
  });

  panel.querySelector('#dbg-yellow-rain')?.addEventListener('click', () => {
    engine.audio.playClick();
    engine.triggerYellowRain(14, 'DEBUG: ISS YELLOW RAIN TRIGGERED!');
    engine.resumeFromOverlay();
  });

  panel.querySelector('#dbg-next-sec').addEventListener('click', () => {
    engine.audio.playClick();
    engine.debugAdvanceSector(1);
  });

  panel.querySelector('#dbg-next-sec-10').addEventListener('click', () => {
    engine.audio.playClick();
    engine.debugAdvanceSector(10);
  });

  panel.querySelector('#dbg-draft').addEventListener('click', () => {
    engine.audio.playClick();
    engine.startSectorDraft();
  });

  panel.querySelector('#dbg-chute').addEventListener('click', () => {
    engine.debugGiveParachute();
    toastFn?.('DEBUG: DROGUE PARACHUTE PERK GRANTED (PRESS P OR DEPLOY CHUTE)', false);
    refresh();
  });

  panel.querySelector('#dbg-boost')?.addEventListener('click', () => {
    engine.debugGiveBoost();
    toastFn?.('DEBUG: AFTERBURNER BOOST PERK GRANTED (HOLD SHIFT / A / SLIDE UP)', false);
    refresh();
  });

  panel.querySelector('#dbg-refresh-missions').addEventListener('click', () => {
    engine.debugRefreshMissions();
    engine.resumeFromOverlay();
    engine.baseTab = 'missions';
    engine.openBaseHangar();
    toastFn?.('DEBUG: REFRESHED 3 AVAILABLE MISSIONS', false);
  });

  panel.querySelector('#dbg-easter-egg')?.addEventListener('click', () => {
    const spawned = engine.debugSpawnEasterEgg();
    const label = EASTER_EGG_LABELS[spawned] || (spawned || 'NONE').toUpperCase();
    toastFn?.(`EASTER EGG SPAWNED: ${label}`, false);
    refresh();
  });

  panel.querySelector('#dbg-currency').addEventListener('click', () => {
    engine.debugAddCurrency();
    toastFn?.('ADDED +500 ₵ & +20 ◆ CRYSTALS', false);
    refresh();
  });

  panel.querySelector('#dbg-inf-fuel').addEventListener('click', () => {
    const on = engine.toggleDebugInfiniteFuel();
    toastFn?.(on ? 'DEBUG: INFINITE FUEL ON' : 'DEBUG: INFINITE FUEL OFF', false);
    refresh();
  });

  panel.querySelector('#dbg-inf-health').addEventListener('click', () => {
    const on = engine.toggleDebugInfiniteHealth();
    toastFn?.(on ? 'DEBUG: INFINITE HEALTH ON' : 'DEBUG: INFINITE HEALTH OFF', false);
    refresh();
  });

  panel.querySelector('#dbg-no-darkness')?.addEventListener('click', () => {
    engine.debugNoCaveDarkness = !engine.debugNoCaveDarkness;
    engine.audio.playClick();
    toastFn?.(engine.debugNoCaveDarkness ? 'DEBUG: CAVE DARKNESS OFF' : 'DEBUG: CAVE DARKNESS ON', false);
    refresh();
  });

  panel.querySelector('#dbg-world-theme')?.addEventListener('click', () => {
    const next = engine.cycleWorldTheme();
    engine.audio.playClick();
    toastFn?.(`WORLD THEME: ${next.name}`, false);
    refresh();
  });

  panel.querySelector('#dbg-refill').addEventListener('click', () => {
    engine.debugRefillAll();
    toastFn?.('HULL & FUEL RESTORED 100%', false);
    refresh();
  });

  // Live Chassis Swap buttons
  const chRow = panel.querySelector('#dbg-chassis-row');
  for (const ch of CHASSIS_LIST) {
    const isCurrent = rs.chassisId === ch.id;
    const btn = document.createElement('button');
    btn.className = `px-btn ${isCurrent ? '' : 'px-btn-secondary'}`;
    btn.style.flex = '1 1 140px';
    btn.style.fontSize = '11px';
    btn.textContent = isCurrent ? `✓ ${ch.name}` : ch.name;
    btn.addEventListener('click', () => {
      engine.debugSwitchChassis(ch.id);
      toastFn?.(`SWAPPED TO ${ch.name}`, false);
      refresh();
    });
    chRow.appendChild(btn);
  }

  // Individual Stat Boost buttons
  const stRow = panel.querySelector('#dbg-stats-row');
  for (const up of WORKSHOP_UPGRADES) {
    const lvl = up.getLevel(rs);
    const maxed = lvl >= up.maxLevel;
    const btn = document.createElement('button');
    btn.className = 'px-btn px-btn-secondary';
    btn.style.flex = '1 1 145px';
    btn.style.fontSize = '11px';
    btn.disabled = maxed;
    btn.textContent = maxed ? `${up.name} (MAX)` : `+1 ${up.name} (${lvl}/${up.maxLevel})`;
    btn.addEventListener('click', () => {
      engine.debugUpgradeStat(up.id);
      refresh();
    });
    stRow.appendChild(btn);
  }

  panel.querySelector('#dbg-max-stats').addEventListener('click', () => {
    engine.debugMaxAllStats();
    toastFn?.('ALL LANDER STATS MAXED!', false);
    refresh();
  });

  panel.querySelector('#dbg-resume').addEventListener('click', () => {
    engine.audio.playClick();
    engine.resumeFromOverlay();
  });
}

function buildGameOverPanel(panel, engine) {
  const rs = engine.runStats;
  const reviveCost = engine.getReviveCost();
  const canRevive = rs.crystals >= reviveCost;

  panel.innerHTML = `
    <h2 class="panel-title" style="color: var(--accent-coral)">LANDER LOST</h2>
    <div class="panel-subtitle">${rs.lastRunReason || 'MISSION FAILED'}</div>

    <div class="stat-row">
      <div class="stat-chip">SECTOR REACHED: <strong>${rs.sector}</strong></div>
      <div class="stat-chip">DELIVERIES: <strong>${rs.deliveriesCompleted}</strong></div>
      <div class="stat-chip" style="border-color: var(--accent-cyan)">CRYSTALS: <strong style="color: var(--accent-cyan)">${rs.crystals} ◆</strong></div>
    </div>

    <div class="btn-row">
      <button class="px-btn px-btn-amber" id="btn-revive" ${canRevive ? '' : 'disabled'}>
        ${canRevive ? `CONTINUE RUN (REVIVE: ${reviveCost} ◆)` : `REVIVE NEEDS ${reviveCost} ◆ (HAVE ${rs.crystals} ◆)`}
      </button>
    </div>

    <div class="btn-row">
      <button class="px-btn" id="btn-retry">NEW RUN (MK-1)</button>
      <button class="px-btn px-btn-secondary" id="btn-title">TITLE SCREEN</button>
    </div>
  `;

  const btnRevive = panel.querySelector('#btn-revive');
  if (btnRevive && canRevive) {
    btnRevive.addEventListener('click', () => {
      engine.audio.playClick();
      engine.reviveWithCrystals();
    });
  }

  const btnRetry = panel.querySelector('#btn-retry');
  btnRetry.addEventListener('click', () => {
    engine.audio.playClick();
    engine.startNewRun();
  });

  panel.querySelector('#btn-title').addEventListener('click', () => {
    engine.audio.playClick();
    engine.abandonRunToTitle();
  });

  requestAnimationFrame(() => {
    (canRevive ? btnRevive : btnRetry)?.focus();
  });
}
