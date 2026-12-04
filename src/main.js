// Verdant Lander Entry Point — Wires Canvas, Onscreen Thruster Buttons, 2-Finger Pan & Pinch-Zoom, Refocus, and Overlays

import './styles.css';
import { buildSprites } from './game/sprites.js';
import { PixelRenderer } from './game/renderer.js';
import { RetroAudio } from './game/audio.js';
import { GameEngine } from './game/engine.js';
import { GamepadManager } from './game/gamepad.js';
import { loadMetaSave, saveMeta } from './game/upgrades.js';
import { renderOverlay } from './ui/overlays.js';

const canvas = document.getElementById('game-canvas');
const overlayRoot = document.getElementById('overlay-root');
const hudTop = document.getElementById('hud-top');
const hudSector = document.getElementById('hud-sector');
const hudCredits = document.getElementById('hud-credits');
const hudCrystals = document.getElementById('hud-crystals');
const hudQuota = document.getElementById('hud-quota');
const hudBanner = document.getElementById('hud-mission-banner');
const hudToast = document.getElementById('hud-toast');
const btnPause = document.getElementById('btn-pause');
const btnRefocus = document.getElementById('btn-refocus');
const btnContracts = document.getElementById('btn-contracts');
const btnWarpPrev = document.getElementById('btn-warp-prev');
const btnWarpNext = document.getElementById('btn-warp-next');
const btnWarpPrevTouch = document.getElementById('btn-warp-prev-touch');
const btnWarpNextTouch = document.getElementById('btn-warp-next-touch');
const chuteBtns = Array.from(document.querySelectorAll('.chute-btn'));
const winchBtns = Array.from(document.querySelectorAll('.winch-btn'));
const touchControls = document.getElementById('touch-controls');
const btnThrustLeft = document.getElementById('btn-thrust-left');
const btnThrustRight = document.getElementById('btn-thrust-right');

const meta = loadMetaSave();
const sprites = buildSprites();
const renderer = new PixelRenderer(canvas, sprites);
const audio = new RetroAudio(meta.settings);

let toastTimeout = null;
function showToast(msg, isWarn = false) {
  hudToast.textContent = msg;
  hudToast.className = `toast ${isWarn ? 'warn' : ''}`;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    hudToast.classList.add('hidden');
  }, 3200);
}

function updateCameraButton(engine) {
  btnRefocus.classList.toggle('active', engine.isCameraOffset());
}

function isTouchDevice() {
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    (window.matchMedia?.('(any-pointer: coarse)').matches ?? false)
  );
}

function isGamepadConnected() {
  if (!navigator.getGamepads) return false;
  const pads = navigator.getGamepads();
  if (!pads) return false;
  for (let i = 0; i < pads.length; i++) {
    if (pads[i] && pads[i].connected) return true;
  }
  return false;
}

function shouldShowTouchControls() {
  const mode = meta.settings?.touchControlsOverride || 'auto';
  if (mode === 'show') return true;
  if (mode === 'hide') return false;
  return isTouchDevice() && !isGamepadConnected();
}

function updateHud(engine) {
  const playing = engine.mode === 'playing';
  hudTop.classList.toggle('hidden', !playing);
  touchControls.classList.toggle('hidden', !playing || !shouldShowTouchControls());

  if (!playing) {
    hudBanner.classList.add('hidden');
    chuteBtns.forEach((b) => b.classList.add('hidden'));
    winchBtns.forEach((b) => b.classList.add('hidden'));
    btnWarpPrev.classList.add('hidden');
    btnWarpNext.classList.add('hidden');
    btnWarpPrevTouch.classList.add('hidden');
    btnWarpNextTouch.classList.add('hidden');
    btnThrustLeft.classList.remove('pressed');
    btnThrustRight.classList.remove('pressed');
    return;
  }

  const rs = engine.runStats;
  hudSector.textContent = `SEC ${rs.sector}`;
  hudCredits.textContent = `${rs.credits} ₵`;
  hudCrystals.textContent = `${rs.crystals} ◆`;
  hudQuota.textContent = `${rs.sectorDeliveries}/${rs.sectorQuota} DEL`;

  const atBase = Boolean(engine.lander.landedPad?.isBase);
  btnContracts.classList.toggle('hidden', !atBase);
  const warpState = engine.canPadTeleport ? engine.canPadTeleport() : { visible: false, ready: false, landed: false, carrying: false };
  const warpHint = !warpState.landed ? 'Land to warp' : warpState.carrying ? 'Unload cargo to warp' : '';
  for (const [btn, label] of [[btnWarpPrev, 'Warp to Previous Pad (Shift+T)'], [btnWarpNext, 'Warp to Next Pad (T)']]) {
    btn.classList.toggle('hidden', !warpState.visible);
    btn.disabled = !warpState.ready;
    btn.title = warpState.ready ? label : warpHint;
  }
  const showTouchWarp = Boolean(warpState.visible && warpState.landed);
  btnWarpPrevTouch.classList.toggle('hidden', !showTouchWarp);
  btnWarpNextTouch.classList.toggle('hidden', !showTouchWarp);
  btnWarpPrevTouch.disabled = !warpState.ready;
  btnWarpNextTouch.disabled = !warpState.ready;
  updateCameraButton(engine);

  // Update small Parachute Deploy / Repack buttons above each thruster button
  const l = engine.lander;
  const hasChute = Boolean(rs.perks?.parachute);
  const airborne = !l.crashed && !l.landedPad && !l.landedGround;
  if (hasChute && airborne) {
    chuteBtns.forEach((b) => {
      b.classList.remove('hidden');
      if (l.chuteOpen) {
        b.classList.add('repack');
        b.disabled = false;
        b.textContent = 'REPACK CHUTE';
      } else if (l.chuteUsedThisFlight) {
        b.classList.remove('repack');
        b.disabled = true;
        b.textContent = 'CHUTE USED';
      } else {
        b.classList.remove('repack');
        b.disabled = false;
        b.textContent = 'DEPLOY CHUTE';
      }
    });
  } else {
    chuteBtns.forEach((b) => b.classList.add('hidden'));
  }

  // Update Attach / Detach Winch buttons above both thruster buttons
  const ws = engine.getWinchState ? engine.getWinchState() : { mode: 'none', obj: null };
  if (ws.mode === 'detach') {
    const lbl = ws.obj?.kind === 'satellite_payload'
      ? 'LAUNCH SAT'
      : ws.obj?.kind === 'boulder'
        ? 'DETACH BOULDER'
        : ws.obj?.kind === 'relic_crate'
          ? 'DETACH RELIC'
          : 'DETACH CARGO';
    winchBtns.forEach((b) => {
      b.classList.remove('hidden');
      b.classList.add('detach');
      b.textContent = lbl;
    });
  } else if (ws.mode === 'attach') {
    const lbl = ws.obj?.kind === 'boulder' ? 'ATTACH BOULDER' : ws.obj?.kind === 'relic_crate' ? 'ATTACH RELIC' : ws.obj?.isPassenger ? 'BOARD PASSENGER' : 'ATTACH CARGO';
    winchBtns.forEach((b) => {
      b.classList.remove('hidden', 'detach');
      b.textContent = lbl;
    });
  } else {
    winchBtns.forEach((b) => b.classList.add('hidden'));
  }

  const m = engine.activeMission;
  const att = engine.attachedObj;
  const relicSuffix = att && att.kind === 'relic_crate' ? ' · ★ RELIC CRATE ABOARD' : '';
  const ev = engine.activeEvent;
  const evPrefix = ev
    ? ev.type === 'alien_invasion'
      ? `⚠ ALIEN PODS (${engine.alienPods.filter((p) => !p.destroyed).length} LEFT) · `
      : ev.type === 'tentacle_infestation'
        ? `⚠ TENTACLES @ ${ev.padName} (${engine.padTentacles.filter((t) => !t.destroyed).length} LEFT) · `
        : ''
    : '';

  if (m) {
    hudBanner.classList.remove('hidden');
    if (m.type === 'water_haul') {
      if (!m.pickedUp) {
        const pct = Math.round((m.waterProgress || 0) * 100);
        hudBanner.textContent = `${evPrefix}WATER HAUL: LAND IN OCEAN OR POND TO SIPHON (${pct}%)${relicSuffix}`;
      } else {
        hudBanner.textContent = `${evPrefix}HEAVY WATER TANK FULL -> DELIVER TO ${m.toName} (+${Math.round(m.reward * rs.payoutMult)} ₵)${relicSuffix}`;
      }
    } else if (m.type === 'ore_mine') {
      if (att && att.missionId === m.id) {
        hudBanner.textContent = `${evPrefix}${m.oreType || 'ORE'} CRATE ABOARD -> DELIVER TO ${m.toName} (+${Math.round(20 * rs.payoutMult)} ₵)${relicSuffix}`;
      } else {
        hudBanner.textContent = `${evPrefix}${m.oreType || 'ORE'} MINING: ${m.oresDelivered || 0}/${m.oreCount || 3} DELIVERED · LASER ORE & HAUL CRATES${relicSuffix}`;
      }
    } else if (m.type === 'pod_recovery') {
      if (!m.pickedUp) {
        hudBanner.textContent = `${evPrefix}RECOVER ${m.title} -> TOW BACK TO ${m.toName} (+${Math.round(m.reward * rs.payoutMult)} ₵)${relicSuffix}`;
      } else {
        hudBanner.textContent = `${evPrefix}${m.explosive ? '⚠ CAREFUL! ' : ''}TOWING ${m.title} -> ${m.toName} (+${Math.round(m.reward * rs.payoutMult)} ₵)${relicSuffix}`;
      }
    } else if (m.type === 'thermal_core') {
      const t = Math.max(0, m.thermalTimer ?? m.thermalMax ?? 26);
      if (!m.pickedUp && !m.thermalStarted) {
        hudBanner.textContent = `${evPrefix}PICKUP THERMAL CORE @ ${m.fromName} -> ${m.toName} (+${Math.round(m.reward * rs.payoutMult)} ₵)${relicSuffix}`;
      } else {
        const warn = t < 8 ? '⚠ COOL IN WATER OR DROP! ' : 'COOL IN WATER · ';
        hudBanner.textContent = `${evPrefix}${warn}CORE TEMP TIMER: ${t.toFixed(1)}s -> ${m.toName}${relicSuffix}`;
      }
    } else if (m.type === 'meteor_intercept') {
      const total = m.totalMeteors || 5;
      const done = (m.meteorsDestroyed || 0) + (m.baseHits || 0);
      const curPay = Math.max(0, Math.round(80 * (1 - (m.baseHits || 0) / total) * rs.payoutMult));
      if (done >= total) {
        hudBanner.textContent = `${evPrefix}METEORS CLEARED (${m.meteorsDestroyed}/${total}) -> LAND AT BASE (+${curPay} ₵)${relicSuffix}`;
      } else {
        hudBanner.textContent = `${evPrefix}INTERCEPT METEORS: ${m.meteorsDestroyed || 0}/${total} SHOT · ${m.baseHits || 0} HITS (PAYOUT ${curPay} ₵)${relicSuffix}`;
      }
    } else if (m.type === 'satellite_launch') {
      const altM = engine.getAltitudeMeters ? engine.getAltitudeMeters() : 0;
      if (m.launched) {
        hudBanner.textContent = `${evPrefix}⚠ SATELLITE RELEASED BELOW ${m.goalAltM}M — FALLING TO SURFACE!${relicSuffix}`;
      } else {
        const stageTxt = !m.boosterDetached
          ? `BOOSTER ACTIVE (SEP @ ${m.boosterDetachAltM}M)`
          : altM >= m.goalAltM
            ? 'AT ORBIT ALT! PRESS DETACH TO LAUNCH!'
            : `CLIMB TO ${m.goalAltM}M`;
        hudBanner.textContent = `${evPrefix}ALT: ${altM}M / GOAL: ${m.goalAltM}M · ${stageTxt}${relicSuffix}`;
      }
    } else if (m.type === 'cast_away') {
      if (!m.pickedUp) {
        hudBanner.textContent = `${evPrefix}CAST AWAY: RESCUE SURVIVOR ON OFFSHORE ISLAND (+${Math.round(m.reward * rs.payoutMult)} ₵)${relicSuffix}`;
      } else {
        hudBanner.textContent = `${evPrefix}SURVIVOR ABOARD -> FLY BACK TO ${m.toName} (+${Math.round(m.reward * rs.payoutMult)} ₵)${relicSuffix}`;
      }
    } else if (m.type === 'multi_pickup') {
      const done = (m.deliveredPadIds || []).length;
      const total = (m.sourcePadIds || []).length || 3;
      if (!m.pickedUp) {
        hudBanner.textContent = `${evPrefix}MULTI-PICKUP (${done}/${total} DELIVERED): ATTACH CARGO AT HIGHLIGHTED PAD${relicSuffix}`;
      } else {
        hudBanner.textContent = `${evPrefix}DELIVER CRATE (${done + 1}/${total}) TO: ${m.toName} (+${Math.round(m.reward * rs.payoutMult)} ₵)${relicSuffix}`;
      }
    } else if (m.type === 'thrill_seeker') {
      if (!m.pickedUp) {
        hudBanner.textContent = `${evPrefix}PICKUP: ${m.title} @ ${m.fromName} (PRESS ATTACH)${relicSuffix}`;
      } else {
        hudBanner.textContent = `${evPrefix}THRILL RIDE -> ${m.toName} · FLIPS ${m.flips || 0} · HANG ${(m.hangTime || 0).toFixed(1)}s (+${m.stuntBonus || 0} ₵)${relicSuffix}`;
      }
    } else if (m.explosive) {
      if (!m.pickedUp) {
        hudBanner.textContent = `${evPrefix}PICKUP DYNAMITE: ${m.title} @ ${m.fromName} (PRESS ATTACH)${relicSuffix}`;
      } else {
        hudBanner.textContent = `${evPrefix}⚠ DYNAMITE -> ${m.toName} (NO HITS / NO AIR DROP! +${Math.round(m.reward * rs.payoutMult)} ₵)${relicSuffix}`;
      }
    } else if (!m.pickedUp) {
      hudBanner.textContent = `${evPrefix}PICKUP: ${m.title} @ ${m.fromName} (PRESS ATTACH)${relicSuffix}`;
    } else {
      const timerTxt = m.departedStartPad ? ` · ${(m.flightTime || 0).toFixed(1)}s` : '';
      hudBanner.textContent = `${evPrefix}DELIVER TO: ${m.toName} (+${Math.round(m.reward * rs.payoutMult)} ₵${timerTxt})${relicSuffix}`;
    }
  } else if (relicSuffix) {
    hudBanner.classList.remove('hidden');
    hudBanner.textContent = `${evPrefix}★ HEAVY RELIC CRATE ABOARD! RETURN TO BASE TO OPEN OR SELL (50 ₵)`;
  } else if (evPrefix) {
    hudBanner.classList.remove('hidden');
    hudBanner.textContent = `${evPrefix}DESTROY ALL THREATS!`;
  } else if (rs.sectorDeliveries >= rs.sectorQuota) {
    hudBanner.classList.remove('hidden');
    hudBanner.textContent = 'QUOTA MET! LAND AT BASE TO UPGRADE & ASCEND';
  } else {
    hudBanner.classList.remove('hidden');
    hudBanner.textContent = atBase ? 'DOCKED AT BASE · OPEN BASE TO CHOOSE A MISSION' : 'LAND AT BASE TO CHOOSE A MISSION';
  }
}

const engine = new GameEngine(renderer, audio, meta, {
  onHudUpdate: (eng) => updateHud(eng),
  onCameraStateChange: (eng) => updateCameraButton(eng),
  onInputsChange: (inputs) => {
    btnThrustLeft.classList.toggle('pressed', inputs.left);
    btnThrustRight.classList.toggle('pressed', inputs.right);
  },
  onToast: (msg, warn) => showToast(msg, warn),
  onSaveMeta: () => saveMeta(meta),
  onOverlayChange: (kind) => {
    updateHud(engine);
    renderOverlay(overlayRoot, kind, engine, meta, () => saveMeta(meta), showToast);
  }
});

// --- ONSCREEN LEFT / RIGHT THRUSTER BUTTONS (Multi-touch independent! Slide up to boost) ---
const thrusterPointerStartY = new Map();
const thrusterBoostPointers = new Set();

function bindThrusterButton(btn, side) {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    btn.setPointerCapture?.(e.pointerId);
    thrusterPointerStartY.set(e.pointerId, e.clientY);
    engine.pressThrusterButton(e.pointerId, side);
  });
  btn.addEventListener('pointermove', (e) => {
    const startY = thrusterPointerStartY.get(e.pointerId);
    if (startY === undefined) return;
    if (startY - e.clientY >= 22) {
      thrusterBoostPointers.add(e.pointerId);
    } else {
      thrusterBoostPointers.delete(e.pointerId);
    }
    engine.setTouchBoost(thrusterBoostPointers.size > 0);
  });
  const release = (e) => {
    thrusterPointerStartY.delete(e.pointerId);
    thrusterBoostPointers.delete(e.pointerId);
    engine.setTouchBoost(thrusterBoostPointers.size > 0);
    engine.releaseThrusterButton(e.pointerId);
  };
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointercancel', release);
  btn.addEventListener('lostpointercapture', release);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}

bindThrusterButton(btnThrustLeft, 'left');
bindThrusterButton(btnThrustRight, 'right');

// --- CANVAS CAMERA GESTURES: 2-FINGER PAN + PINCH-TO-ZOOM (+ Desktop Mouse Drag & Wheel) ---
const canvasPointers = new Map(); // pointerId -> { x, y, type }
let prevPinchDist = null;
let prevMid = null;

function getTouchPair() {
  const pts = [];
  for (const p of canvasPointers.values()) {
    pts.push(p);
    if (pts.length === 2) break;
  }
  return pts;
}

function resetGestureAnchors() {
  const pair = getTouchPair();
  if (pair.length === 2) {
    prevPinchDist = Math.hypot(pair[1].x - pair[0].x, pair[1].y - pair[0].y);
    prevMid = { x: (pair[0].x + pair[1].x) * 0.5, y: (pair[0].y + pair[1].y) * 0.5 };
  } else {
    prevPinchDist = null;
    prevMid = null;
  }
}

canvas.addEventListener('pointerdown', (e) => {
  if (engine.mode !== 'playing') return;
  e.preventDefault();
  canvas.setPointerCapture?.(e.pointerId);
  canvasPointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
  resetGestureAnchors();
});

canvas.addEventListener('pointermove', (e) => {
  if (engine.mode !== 'playing') return;
  const entry = canvasPointers.get(e.pointerId);
  if (!entry) return;

  const prevX = entry.x;
  const prevY = entry.y;
  entry.x = e.clientX;
  entry.y = e.clientY;

  if (canvasPointers.size >= 2) {
    // 2-finger simultaneous Pan + Pinch-to-Zoom!
    const [p0, p1] = getTouchPair();
    const midX = (p0.x + p1.x) * 0.5;
    const midY = (p0.y + p1.y) * 0.5;
    const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);

    if (prevMid) {
      const dx = midX - prevMid.x;
      const dy = midY - prevMid.y;
      if (Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2) {
        engine.panCameraByScreenDelta(dx, dy);
      }
    }
    if (prevPinchDist && prevPinchDist > 8 && dist > 8) {
      const ratio = dist / prevPinchDist;
      if (Math.abs(ratio - 1) > 0.002) {
        engine.zoomCameraByFactor(ratio, midX, midY);
      }
    }

    prevPinchDist = dist;
    prevMid = { x: midX, y: midY };
  } else if (entry.type === 'mouse' && (e.buttons & 1 || e.buttons & 2 || e.buttons & 4)) {
    // Desktop convenience: click-drag canvas to pan & look around
    const dx = entry.x - prevX;
    const dy = entry.y - prevY;
    if (Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2) {
      engine.panCameraByScreenDelta(dx, dy);
    }
  }
});

const releaseCanvasPointer = (e) => {
  if (canvasPointers.delete(e.pointerId)) {
    resetGestureAnchors();
  }
};
canvas.addEventListener('pointerup', releaseCanvasPointer);
canvas.addEventListener('pointercancel', releaseCanvasPointer);
canvas.addEventListener('lostpointercapture', releaseCanvasPointer);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Desktop wheel / trackpad pinch-to-zoom support
canvas.addEventListener('wheel', (e) => {
  if (engine.mode !== 'playing') return;
  e.preventDefault();
  const zoomFactor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
  engine.zoomCameraByFactor(zoomFactor, e.clientX, e.clientY);
}, { passive: false });

// Keyboard Controls for desktop / foldable keyboards
window.addEventListener('keydown', (e) => {
  if (window.__vlCapturingControl) return;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  const code = e.key === '`' || e.key === '~' ? 'Backquote' : e.code;
  engine.handleKeyDown(code);
});
window.addEventListener('keyup', (e) => {
  engine.handleKeyUp(e.code);
});

// HUD Buttons
btnPause.addEventListener('click', (e) => {
  e.stopPropagation();
  engine.audio.playClick();
  engine.pauseGame();
});
btnRefocus.addEventListener('click', (e) => {
  e.stopPropagation();
  engine.audio.playClick();
  engine.refocusCamera();
});
btnContracts.addEventListener('click', (e) => {
  e.stopPropagation();
  engine.audio.playClick();
  engine.openBaseHangar();
});
for (const [btn, dir] of [
  [btnWarpPrev, -1],
  [btnWarpNext, 1],
  [btnWarpPrevTouch, -1],
  [btnWarpNextTouch, 1]
]) {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (btn.disabled) return;
    engine.audio.playClick();
    engine.teleportToPad(dir);
  });
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
}
winchBtns.forEach((b) => {
  b.addEventListener('pointerdown', (e) => e.stopPropagation());
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    engine.toggleWinch();
  });
});
chuteBtns.forEach((b) => {
  b.addEventListener('pointerdown', (e) => e.stopPropagation());
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    engine.toggleParachute();
  });
});

// Responsive Resize Handling — Portrait, Landscape, Split-Screen, & Foldables!
let resizeTimer = null;
const handleResize = () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    renderer.resize();
    engine.clampCamera();
  }, 40);
};
window.addEventListener('resize', handleResize);
window.addEventListener('orientationchange', handleResize);
document.addEventListener('fullscreenchange', handleResize);
document.addEventListener('webkitfullscreenchange', handleResize);
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', handleResize);
}

// Unlock Web Audio & synced Synthwave music on first user gesture anywhere in the app
const unlockOnFirstGesture = () => {
  audio.unlock();
};
window.addEventListener('pointerdown', unlockOnFirstGesture, { once: true });
window.addEventListener('keydown', unlockOnFirstGesture, { once: true });

// Auto-save & pause cleanly when Android app or browser tab goes to background / exits
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    engine.saveRunAutoSave();
    audio.suspendForBackground();
    if (engine.mode === 'playing') {
      engine.pauseGame();
    }
  } else {
    audio.resumeFromBackground();
  }
});

window.addEventListener('pagehide', () => {
  engine.saveRunAutoSave();
});

window.addEventListener('beforeunload', () => {
  engine.saveRunAutoSave();
});

// Register PWA Service Worker & Capture Install Prompt
if ('serviceWorker' in navigator && !window.Capacitor?.isNativePlatform?.()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  });
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.__pwaInstallPrompt = e;
  if (engine.mode === 'title') {
    renderOverlay(overlayRoot, 'title', engine, meta, () => saveMeta(meta), showToast);
  }
});

// Start Gamepad Support (D-Pad menus, LB/RB thrusters, L-Stick pan, LT/RT analog zoom, L3 recenter)
const gamepad = new GamepadManager(engine, meta, overlayRoot, showToast);
gamepad.start();

// Automatically resume an auto-saved run where you left off, or show the New Run Title Screen!
if (engine.getAutoSaveSummary()) {
  engine.continueSavedRun();
} else {
  renderOverlay(overlayRoot, 'title', engine, meta, () => saveMeta(meta), showToast);
}
engine.start();
