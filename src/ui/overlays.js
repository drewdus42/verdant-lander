// Responsive Pixel-Art UI Overlays (Title, Base Command/Workshop, Roguelike Perk Draft, Pause, Game Over)

import { CHASSIS_LIST, WORKSHOP_UPGRADES, PERK_POOL } from '../game/upgrades.js';

function isFullscreenActive() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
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

export function renderOverlay(root, kind, engine, meta, saveMetaFn, toastFn) {
  root.innerHTML = '';
  if (!kind) return;

  const backdrop = document.createElement('div');
  backdrop.className = `overlay-backdrop ${kind === 'title' ? 'title-mode' : ''}`;

  const panel = document.createElement('div');
  panel.className = 'panel';

  if (kind === 'title') {
    buildTitlePanel(panel, engine, meta, saveMetaFn, toastFn);
  } else if (kind === 'base') {
    buildBasePanel(panel, engine, toastFn);
  } else if (kind === 'draft') {
    buildDraftPanel(panel, engine);
  } else if (kind === 'paused') {
    buildPausePanel(panel, engine, meta, saveMetaFn);
  } else if (kind === 'debug') {
    buildDebugPanel(panel, engine, meta, saveMetaFn, toastFn);
  } else if (kind === 'gameover') {
    buildGameOverPanel(panel, engine, meta);
  }

  backdrop.appendChild(panel);
  root.appendChild(backdrop);
}

function buildTitlePanel(panel, engine, meta, saveMetaFn, toastFn) {
  panel.innerHTML = `
    <div class="panel-scroll">
      <h1 class="panel-title">VERDANT LANDER</h1>
      <div class="panel-subtitle">ROGUELIKE SURFACE &amp; CRYSTAL CAVE COURIER</div>

      <div class="stat-row">
        <div class="stat-chip">STAR CORES: <strong>${meta.starCores}</strong></div>
        <div class="stat-chip">BEST SECTOR: <strong>${meta.bestSector}</strong></div>
        <div class="stat-chip">DELIVERIES: <strong>${meta.totalDeliveries}</strong></div>
      </div>

      <div class="section-head">
        <span>SELECT LANDER CHASSIS</span>
        <span>${meta.starCores} CORES</span>
      </div>
      <div class="grid-cards" id="chassis-grid"></div>
    </div>

    <div class="panel-footer">
      <div class="btn-row">
        <button class="px-btn" id="btn-launch">LAUNCH EXPEDITION</button>
        ${window.__pwaInstallPrompt ? `<button class="px-btn px-btn-amber" id="btn-install-pwa" style="flex: 0 0 auto;">⬇ INSTALL APP</button>` : ''}
        <button class="px-btn px-btn-secondary" id="btn-fs-title" style="flex: 0 0 auto;">${isFullscreenActive() ? 'EXIT FULLSCREEN' : '⛶ FULLSCREEN'}</button>
      </div>
    </div>
  `;

  const grid = panel.querySelector('#chassis-grid');
  for (const ch of CHASSIS_LIST) {
    const unlocked = meta.unlockedChassis.includes(ch.id);
    const selected = meta.selectedChassis === ch.id;
    const card = document.createElement('div');
    card.className = `card ${selected ? 'selected' : ''} ${!unlocked ? 'locked' : ''}`;
    card.innerHTML = `
      <div class="card-header">
        <span>${ch.name}</span>
        <span class="card-tag ${selected ? 'surface' : ''}">${selected ? 'EQUIPPED' : ch.tag}</span>
      </div>
      <div class="lander-preview-wrap">
        <canvas class="lander-preview-canvas" width="176" height="112"></canvas>
      </div>
      <div class="card-desc">${ch.desc}</div>
      <div class="card-footer">
        <span>HP ${ch.stats.maxHull} · FUEL ${ch.stats.maxFuel}</span>
        <span>${unlocked ? (selected ? 'READY' : 'SELECT') : `${ch.costCores}★ UNLOCK`}</span>
      </div>
    `;

    // Render crisp high-DPI vector preview of the actual lander spacecraft!
    const pCanvas = card.querySelector('.lander-preview-canvas');
    const pCtx = pCanvas.getContext('2d');
    if (pCtx && engine.renderer?.sprites?.drawLander) {
      const pw = pCanvas.width;
      const ph = pCanvas.height;
      // Subtle cyber-violet showcase backdrop with faint synth grid
      const bg = pCtx.createRadialGradient(pw * 0.5, ph * 0.45, 6, pw * 0.5, ph * 0.5, pw * 0.55);
      bg.addColorStop(0, selected ? 'rgba(0, 245, 255, 0.22)' : 'rgba(255, 46, 151, 0.16)');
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
      engine.renderer.sprites.drawLander(pCtx, ch.id, 0.42, 0.42, 0.4, null);
      pCtx.restore();
    }
    card.addEventListener('click', () => {
      engine.audio.playClick();
      if (unlocked) {
        meta.selectedChassis = ch.id;
        saveMetaFn();
        renderOverlay(panel.closest('#overlay-root'), 'title', engine, meta, saveMetaFn, toastFn);
      } else if (meta.starCores >= ch.costCores) {
        meta.starCores -= ch.costCores;
        meta.unlockedChassis.push(ch.id);
        meta.selectedChassis = ch.id;
        saveMetaFn();
        engine.audio.playUpgrade();
        toastFn(`${ch.name} UNLOCKED!`, false);
        renderOverlay(panel.closest('#overlay-root'), 'title', engine, meta, saveMetaFn, toastFn);
      } else {
        toastFn(`NEED ${ch.costCores} STAR CORES (PLAY RUNS TO EARN)`, true);
      }
    });
    grid.appendChild(card);
  }

  panel.querySelector('#btn-launch').addEventListener('click', () => {
    engine.audio.playClick();
    // Auto-enter fullscreen on mobile/touch browsers to hide browser address bar!
    if (!isFullscreenActive() && (navigator.maxTouchPoints > 0 || window.innerWidth <= 1024)) {
      requestAppFullscreen();
    }
    engine.startNewRun(meta.selectedChassis);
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
  const openContracts = engine.contracts.filter((c) => !c.completed);

  // Docking at Verdant Base refills both Fuel and Hull to 100%!
  l.fuel = l.maxFuel;
  l.hull = l.maxHull;

  panel.innerHTML = `
    <div class="panel-scroll">
      <div class="section-head">
        <span>BASE — SECTOR ${rs.sector}</span>
        <span>${rs.credits} CR</span>
      </div>

      <div class="stat-row">
        <div class="stat-chip">QUOTA: <strong>${rs.sectorDeliveries}/${rs.sectorQuota}</strong></div>
        <div class="stat-chip">HULL: <strong>100% REPAIRED</strong></div>
        <div class="stat-chip">FUEL: <strong>100% REFILLED</strong></div>
      </div>

      ${quotaMet ? `
        <div class="btn-row">
          <button class="px-btn px-btn-amber" id="btn-extract">
            ASCEND TO SECTOR ${rs.sector + 1} (+ FREE PERK DRAFT)
          </button>
        </div>
      ` : ''}

      <div class="section-head">
        <span>DELIVERY &amp; TRANSPORT CONTRACTS</span>
        <span>${openContracts.length} OPEN</span>
      </div>
      <div class="grid-cards" id="contracts-grid"></div>

      <div class="section-head">
        <span>LANDER WORKSHOP UPGRADES</span>
        <span>${rs.credits} CR</span>
      </div>
      <div class="grid-cards" id="workshop-grid"></div>

      ${rs.perkList.length > 0 ? `
        <div class="section-head"><span>ACTIVE PERKS</span><span>${rs.perkList.length}</span></div>
        <div class="perk-pill-list" id="perk-pills"></div>
      ` : ''}
    </div>

    <div class="panel-footer">
      <div class="btn-row">
        <button class="px-btn" id="btn-fly">UNDOCK &amp; FLY</button>
      </div>
    </div>
  `;

  // Contracts grid
  const cGrid = panel.querySelector('#contracts-grid');
  if (openContracts.length === 0) {
    cGrid.innerHTML = `<div class="card-desc">All contracts in Sector ${rs.sector} cleared! Ascend to Sector ${rs.sector + 1} for your free Roguelike Perk Draft.</div>`;
  } else {
    for (const c of openContracts) {
      const isActive = engine.activeMission && engine.activeMission.id === c.id;
      const zoneClass = c.zoneTag.includes('CAVE') ? 'cave' : 'surface';
      const riskClass = c.riskTag === 'HEAVY' ? 'heavy' : c.riskTag === 'FRAGILE' || c.riskTag === 'GENTLE' ? 'fragile' : '';
      const card = document.createElement('div');
      card.className = `card ${isActive ? 'selected' : ''}`;
      card.innerHTML = `
        <div class="card-header">
          <span>${c.title}</span>
          <span class="card-tag ${zoneClass}">${c.zoneTag}</span>
        </div>
        <div class="card-desc">${c.desc}</div>
        <div class="card-footer">
          <span class="card-tag ${riskClass}">${c.riskTag}</span>
          <span style="color: var(--accent-amber)">+${Math.round(c.reward * rs.payoutMult)} CR ${isActive ? '✓' : ''}</span>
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

  // Workshop upgrades grid
  const wGrid = panel.querySelector('#workshop-grid');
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
        <span style="color: ${maxed ? 'var(--accent-green)' : 'var(--accent-amber)'}">${maxed ? 'MAXED' : `${cost} CR`}</span>
        <span style="color: ${canAfford ? 'var(--accent-green)' : 'var(--text-dim)'}">${maxed ? '★' : 'UPGRADE'}</span>
      </div>
    `;
    card.addEventListener('click', () => {
      if (maxed) return;
      if (rs.credits < cost) {
        toastFn(`NEED ${cost} CR FOR ${up.name}`, true);
        return;
      }
      rs.credits -= cost;
      up.buy(rs);
      engine.syncLanderStats(up.id === 'fuel', up.id === 'hull' ? 25 : 0);
      engine.audio.playUpgrade();
      engine.cb.onHudUpdate(engine);
      renderOverlay(panel.closest('#overlay-root'), 'base', engine, engine.meta, engine.cb.onSaveMeta, toastFn);
    });
    wGrid.appendChild(card);
  }

  // Active Perks display
  const pillBox = panel.querySelector('#perk-pills');
  if (pillBox) {
    for (const pid of rs.perkList) {
      const p = PERK_POOL.find((x) => x.id === pid);
      if (p) {
        const el = document.createElement('span');
        el.className = 'perk-pill';
        el.textContent = p.name;
        pillBox.appendChild(el);
      }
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
    <div class="panel-subtitle">CHOOSE 1 ROGUELIKE MODULE FOR SECTOR ${rs.sector + 1}</div>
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
      <div class="card-desc">${perk.desc}</div>
      <div class="card-footer">
        <span style="color: var(--accent-green)">INSTALL MODULE &gt;</span>
      </div>
    `;
    card.addEventListener('click', () => {
      engine.chooseDraftPerk(perk.id);
    });
    grid.appendChild(card);
  }
}

function buildPausePanel(panel, engine, meta, saveMetaFn) {
  const musicPct = Math.round((meta.settings.musicVol ?? 0.75) * 100);
  const sfxPct = Math.round((meta.settings.sfxVol ?? 0.8) * 100);

  panel.innerHTML = `
    <div class="panel-scroll">
      <h2 class="panel-title">PAUSED</h2>
      <div class="panel-subtitle">SECTOR ${engine.runStats.sector} · ${engine.runStats.credits} CR</div>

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

      <div class="toggle-row">
        <div>
          <strong>BROWSER FULLSCREEN</strong>
          <div class="card-desc">Hides mobile browser address bar &amp; system UI for full play area.</div>
        </div>
        <button class="px-btn px-btn-secondary" id="btn-toggle-fs">${isFullscreenActive() ? 'EXIT' : '⛶ FULL'}</button>
      </div>

      <div class="toggle-row">
        <div>
          <strong>DEBUG CONSOLE</strong>
          <div class="card-desc">Spawn meteor storms, swap any lander, skip sectors, and boost stats.</div>
        </div>
        <button class="px-btn px-btn-secondary" id="btn-open-debug">DEBUG</button>
      </div>
    </div>

    <div class="panel-footer">
      <div class="btn-row">
        <button class="px-btn" id="btn-resume">RESUME FLIGHT</button>
        <button class="px-btn px-btn-danger" id="btn-abandon">END RUN</button>
      </div>
    </div>
  `;

  const musicSlider = panel.querySelector('#slider-music');
  const musicValEl = panel.querySelector('#val-music');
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

  const sfxSlider = panel.querySelector('#slider-sfx');
  const sfxValEl = panel.querySelector('#val-sfx');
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

  panel.querySelector('#btn-toggle-fs').addEventListener('click', () => {
    engine.audio.playClick();
    toggleAppFullscreen();
    setTimeout(() => {
      const btn = panel.querySelector('#btn-toggle-fs');
      if (btn) btn.textContent = isFullscreenActive() ? 'EXIT' : '⛶ FULL';
    }, 150);
  });

  panel.querySelector('#btn-open-debug').addEventListener('click', () => {
    engine.audio.playClick();
    engine.openDebugMenu();
  });

  panel.querySelector('#btn-resume').addEventListener('click', () => {
    engine.audio.playClick();
    engine.resumeFromOverlay();
  });

  panel.querySelector('#btn-abandon').addEventListener('click', () => {
    engine.audio.playClick();
    engine.returnToTitle();
  });
}

function buildDebugPanel(panel, engine, meta, saveMetaFn, toastFn) {
  const rs = engine.runStats;
  const stormPhase = engine.meteorStorm?.phase || 'idle';

  panel.innerHTML = `
    <div class="panel-scroll">
      <h2 class="panel-title">DEBUG CONSOLE</h2>
      <div class="panel-subtitle">SECTOR ${rs.sector} · ${rs.chassis.name} · STORM: ${stormPhase.toUpperCase()}</div>

      <div class="section-head"><span>STORMS, SECTORS &amp; QUICK ACTIONS</span><span>F9 / \`</span></div>
      <div class="btn-row">
        <button class="px-btn px-btn-danger" id="dbg-storm">☄ SPAWN METEOR STORM</button>
        <button class="px-btn px-btn-secondary" id="dbg-stop-storm">CLEAR STORM</button>
      </div>
      <div class="btn-row">
        <button class="px-btn px-btn-amber" id="dbg-next-sec">NEXT SECTOR (${rs.sector + 1})</button>
        <button class="px-btn px-btn-secondary" id="dbg-draft">PERK DRAFT</button>
        <button class="px-btn px-btn-secondary" id="dbg-currency">+500 CR / +20★</button>
        <button class="px-btn px-btn-secondary" id="dbg-refill">REFILL 100%</button>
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
    engine.triggerMeteorStorm(true);
  });

  panel.querySelector('#dbg-stop-storm').addEventListener('click', () => {
    engine.audio.playClick();
    engine.stopMeteorStorm();
    toastFn?.('METEOR STORM CLEARED', false);
    refresh();
  });

  panel.querySelector('#dbg-next-sec').addEventListener('click', () => {
    engine.audio.playClick();
    engine.debugAdvanceSector();
  });

  panel.querySelector('#dbg-draft').addEventListener('click', () => {
    engine.audio.playClick();
    engine.startSectorDraft();
  });

  panel.querySelector('#dbg-currency').addEventListener('click', () => {
    engine.debugAddCurrency();
    toastFn?.('ADDED +500 CR & +20★ CORES', false);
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

function buildGameOverPanel(panel, engine, meta) {
  const rs = engine.runStats;
  panel.innerHTML = `
    <h2 class="panel-title" style="color: var(--accent-coral)">LANDER LOST</h2>
    <div class="panel-subtitle">${rs.lastRunReason || 'MISSION FAILED'}</div>

    <div class="stat-row">
      <div class="stat-chip">SECTOR REACHED: <strong>${rs.sector}</strong></div>
      <div class="stat-chip">DELIVERIES: <strong>${rs.deliveriesCompleted}</strong></div>
      <div class="stat-chip">CRYSTALS: <strong>${rs.crystalsCollected}</strong></div>
      <div class="stat-chip" style="border-color: var(--accent-amber)">STAR CORES EARNED: <strong style="color: var(--accent-amber)">+${rs.coresEarned || 1}★</strong></div>
    </div>

    <div class="btn-row">
      <button class="px-btn" id="btn-retry">LAUNCH NEW RUN</button>
      <button class="px-btn px-btn-secondary" id="btn-hangar">CHASSIS HANGAR (${meta.starCores}★)</button>
    </div>
  `;

  panel.querySelector('#btn-retry').addEventListener('click', () => {
    engine.audio.playClick();
    engine.startNewRun(meta.selectedChassis);
  });

  panel.querySelector('#btn-hangar').addEventListener('click', () => {
    engine.audio.playClick();
    engine.returnToTitle();
  });
}
