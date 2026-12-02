// Core Physics, Controls, Collision, Mission Flow & Particle Engine for Verdant Lander

import { TILE, PALETTE } from './palette.js';
import { generateSector, TILE_SIZE } from './worldGen.js';
import { generateSectorContracts } from './missions.js';
import { CHASSIS_LIST, WORKSHOP_UPGRADES, createInitialRunStats, rollPerkChoices } from './upgrades.js';

const GRAVITY = 56;
const FIXED_DT = 1 / 60;

export class GameEngine {
  constructor(renderer, audio, meta, callbacks) {
    this.renderer = renderer;
    this.audio = audio;
    this.meta = meta;
    this.cb = callbacks;

    this.mode = 'title'; // 'title' | 'playing' | 'paused' | 'base' | 'draft' | 'gameover'
    this.time = 0;
    this.accumulator = 0;
    this.lastFrame = 0;
    this.rafId = null;

    this.runStats = createInitialRunStats(meta.selectedChassis);
    this.world = null;
    this.contracts = [];
    this.activeMission = null;
    this.pendingDraftChoices = [];

    this.inputs = { left: false, right: false };
    this.buttonPointers = new Map(); // pointerId -> 'left' | 'right' (onscreen thruster buttons)
    this.keys = new Set();

    this.particles = [];
    this.popups = [];
    this.meteors = [];
    this.meteorStorm = { phase: 'idle', timer: 48, spawnAcc: 0, dir: 1 };
    this.shake = 0;
    this.strandedTimer = 0;
    this.baseAutoOpenTimer = 0;

    this.camera = { x: 800, y: 260, zoom: 1.0, targetZoom: 1.0, freeLook: false };
    this.lander = this.makeFreshLander(800, 260);

    // Build an initial scenic world for the live Title Screen backdrop!
    this.loadSector(1, true);
  }

  makeFreshLander(x, y) {
    const ch = this.runStats.chassis.stats;
    const maxFuel = Math.round(ch.maxFuel + this.runStats.bonusFuel);
    const maxHull = Math.round(ch.maxHull + this.runStats.bonusHull);
    return {
      chassisId: this.runStats.chassisId,
      x,
      y,
      vx: 0,
      vy: 0,
      angle: 0,
      angVel: 0,
      radius: 7.5,
      fuel: maxFuel,
      maxFuel,
      hull: maxHull,
      maxHull,
      safeLandingSpeed: ch.safeSpeed + this.runStats.safeSpeedBonus,
      safeLandingAngle: ch.safeAngle,
      leftFlame: 0,
      rightFlame: 0,
      landedPad: null,
      hurtTimer: 0,
      crashed: false
    };
  }

  syncLanderStats(refillFuel = false, healBonus = 0) {
    const ch = this.runStats.chassis.stats;
    const newMaxFuel = Math.round(ch.maxFuel + this.runStats.bonusFuel);
    const newMaxHull = Math.round(ch.maxHull + this.runStats.bonusHull);
    const fuelDiff = Math.max(0, newMaxFuel - this.lander.maxFuel);
    const hullDiff = Math.max(0, newMaxHull - this.lander.maxHull);

    this.lander.maxFuel = newMaxFuel;
    this.lander.maxHull = newMaxHull;
    this.lander.safeLandingSpeed = ch.safeSpeed + this.runStats.safeSpeedBonus;
    this.lander.safeLandingAngle = ch.safeAngle;

    if (refillFuel) {
      this.lander.fuel = newMaxFuel;
    } else if (fuelDiff > 0) {
      this.lander.fuel = Math.min(newMaxFuel, this.lander.fuel + fuelDiff);
    }

    if (hullDiff > 0 || healBonus > 0) {
      this.lander.hull = Math.min(newMaxHull, this.lander.hull + hullDiff + healBonus);
    }
  }

  startNewRun(chassisId) {
    this.runStats = createInitialRunStats(chassisId || this.meta.selectedChassis);
    this.loadSector(1, false);
    this.mode = 'playing';
    this.clearInputs();
    // Auto-assign the first Surface Supply contract so player can fly immediately!
    if (this.contracts.length > 0) {
      this.acceptContract(this.contracts[0].id, true);
    }
    this.cb.onHudUpdate(this);
    this.cb.onOverlayChange(null);
  }

  loadSector(sectorNum, isTitlePreview = false) {
    this.runStats.sector = sectorNum;
    this.runStats.sectorDeliveries = 0;
    this.runStats.sectorQuota = sectorNum === 1 ? 2 : Math.min(4, 2 + Math.floor(sectorNum / 2));

    this.world = generateSector(sectorNum);
    this.renderer.bakeWorldTerrain(this.world);
    this.contracts = generateSectorContracts(this.world, sectorNum);
    this.activeMission = null;
    this.particles = [];
    this.popups = [];
    this.meteors = [];
    this.meteorStorm = {
      phase: 'idle',
      timer: 42 + Math.random() * 34,
      spawnAcc: 0,
      dir: Math.random() < 0.5 ? -1 : 1
    };
    this.strandedTimer = 0;
    this.baseAutoOpenTimer = 0;

    const basePad = this.world.pads[0];
    const prevHullPct = this.lander && !isTitlePreview ? Math.max(0.45, this.lander.hull / Math.max(1, this.lander.maxHull)) : 1;
    this.lander = this.makeFreshLander(basePad.x, basePad.y - 8);
    if (!isTitlePreview && sectorNum > 1) {
      // Carry over hull with a generous +30% sector transit repair
      this.lander.hull = Math.min(this.lander.maxHull, Math.round(this.lander.maxHull * Math.min(1, prevHullPct + 0.30)));
      if (this.runStats.healNow) {
        this.lander.hull = Math.min(this.lander.maxHull, this.lander.hull + this.runStats.healNow);
        this.runStats.healNow = 0;
      }
    }
    this.lander.landedPad = basePad;
    this.camera.x = basePad.x;
    this.camera.y = basePad.y - 26;
    this.camera.zoom = 1.0;
    this.camera.targetZoom = 1.0;
    this.camera.freeLook = false;
  }

  acceptContract(contractId, silent = false) {
    const c = this.contracts.find((x) => x.id === contractId && !x.completed);
    if (!c) return false;
    this.activeMission = c;

    // If lander is ALREADY sitting on the origin pad, auto-load cargo immediately!
    if (this.lander.landedPad && this.lander.landedPad.id === c.fromPadId && !c.pickedUp) {
      c.pickedUp = true;
      if (!silent) {
        this.audio.playPickup();
        this.addPopup(this.lander.x, this.lander.y - 16, 'CARGO LOADED!', '#6ef3ff');
      }
    }
    this.cb.onHudUpdate(this);
    this.syncMusicState();
    return true;
  }

  syncMusicState() {
    const onMission = Boolean(this.activeMission) && this.mode !== 'title' && this.mode !== 'gameover';
    this.audio.setMissionMusic(onMission);
  }

  startSectorDraft() {
    this.clearInputs();
    this.audio.updateThruster(0);
    this.pendingDraftChoices = rollPerkChoices(this.runStats, 3);
    this.mode = 'draft';
    this.cb.onOverlayChange('draft');
  }

  chooseDraftPerk(perkId) {
    const perk = this.pendingDraftChoices.find((p) => p.id === perkId);
    if (perk) {
      perk.apply(this.runStats);
      this.runStats.perkList.push(perk.id);
      this.audio.playUpgrade();
      this.syncLanderStats(true, this.runStats.healNow || 0);
      this.runStats.healNow = 0;
    }
    const nextSec = this.runStats.sector + 1;
    this.loadSector(nextSec, false);
    if (nextSec > this.meta.bestSector) {
      this.meta.bestSector = nextSec;
      this.cb.onSaveMeta();
    }
    this.mode = 'playing';
    if (this.contracts.length > 0) {
      this.acceptContract(this.contracts[0].id, true);
    }
    this.cb.onHudUpdate(this);
    this.cb.onOverlayChange(null);
    this.cb.onToast(`SECTOR ${nextSec} — DEEPER CAVES AWAIT!`, false);
  }

  openBaseHangar() {
    if (this.mode !== 'playing') return;
    this.clearInputs();
    this.audio.updateThruster(0);
    this.mode = 'base';
    this.cb.onOverlayChange('base');
  }

  resumeFromOverlay() {
    this.clearInputs();
    this.mode = 'playing';
    this.syncMusicState();
    this.cb.onOverlayChange(null);
    this.cb.onHudUpdate(this);
  }

  pauseGame() {
    if (this.mode !== 'playing') return;
    this.clearInputs();
    this.audio.updateThruster(0);
    this.mode = 'paused';
    this.cb.onOverlayChange('paused');
  }

  openDebugMenu() {
    if (this.mode !== 'playing' && this.mode !== 'paused' && this.mode !== 'base') return;
    this.clearInputs();
    this.audio.updateThruster(0);
    this.mode = 'debug';
    this.cb.onOverlayChange('debug');
  }

  // --- DEBUG MENU HELPERS ---
  triggerMeteorStorm(skipWarning = false) {
    this.meteorStorm.dir = Math.random() < 0.5 ? -1 : 1;
    this.meteorStorm.spawnAcc = 0;
    if (skipWarning) {
      this.meteorStorm.phase = 'active';
      this.meteorStorm.timer = 15;
      this.cb.onToast('☄ METEOR STORM ACTIVE! TAKE COVER!', true);
    } else {
      this.meteorStorm.phase = 'warning';
      this.meteorStorm.timer = 2.8;
      this.audio.playWarning();
      this.cb.onToast('☄ METEOR STORM INCOMING — TAKE COVER!', true);
    }
  }

  stopMeteorStorm() {
    this.meteorStorm.phase = 'idle';
    this.meteorStorm.timer = 50 + Math.random() * 35;
    this.meteors = [];
  }

  debugSwitchChassis(chassisId) {
    const ch = CHASSIS_LIST.find((c) => c.id === chassisId);
    if (!ch) return;
    if (!this.meta.unlockedChassis.includes(ch.id)) {
      this.meta.unlockedChassis.push(ch.id);
    }
    this.meta.selectedChassis = ch.id;
    this.cb.onSaveMeta();

    this.runStats.chassisId = ch.id;
    this.runStats.chassis = ch;
    this.runStats.cargoMassMult = ch.stats.cargoMassFactor;
    this.runStats.lightLevel = Math.max(this.runStats.upgrades.light, ch.stats.bonusLight || 0);
    if (ch.stats.bonusRadar) this.runStats.perks.radar = true;
    this.lander.chassisId = ch.id;
    this.syncLanderStats(true, 999);
    this.audio.playUpgrade();
    this.cb.onHudUpdate(this);
  }

  debugAdvanceSector() {
    const nextSec = this.runStats.sector + 1;
    this.loadSector(nextSec, false);
    if (nextSec > this.meta.bestSector) {
      this.meta.bestSector = nextSec;
      this.cb.onSaveMeta();
    }
    if (this.contracts.length > 0) {
      this.acceptContract(this.contracts[0].id, true);
    }
    this.mode = 'playing';
    this.syncMusicState();
    this.cb.onHudUpdate(this);
    this.cb.onOverlayChange(null);
    this.cb.onToast(`DEBUG: ADVANCED TO SECTOR ${nextSec}`, false);
  }

  debugUpgradeStat(upgradeId) {
    const up = WORKSHOP_UPGRADES.find((u) => u.id === upgradeId);
    if (!up) return;
    if (up.getLevel(this.runStats) >= up.maxLevel) return;
    up.buy(this.runStats);
    this.syncLanderStats(up.id === 'fuel', up.id === 'hull' ? 25 : 0);
    this.audio.playUpgrade();
    this.cb.onHudUpdate(this);
  }

  debugMaxAllStats() {
    for (const up of WORKSHOP_UPGRADES) {
      while (up.getLevel(this.runStats) < up.maxLevel) {
        up.buy(this.runStats);
      }
    }
    this.syncLanderStats(true, 999);
    this.audio.playUpgrade();
    this.cb.onHudUpdate(this);
  }

  debugRefillAll() {
    this.lander.fuel = this.lander.maxFuel;
    this.lander.hull = this.lander.maxHull;
    this.audio.playUpgrade();
    this.cb.onHudUpdate(this);
  }

  debugAddCurrency() {
    this.runStats.credits += 500;
    this.meta.starCores += 20;
    this.cb.onSaveMeta();
    this.audio.playCrystal();
    this.cb.onHudUpdate(this);
  }

  returnToTitle() {
    this.clearInputs();
    this.audio.updateThruster(0);
    this.mode = 'title';
    this.loadSector(1, true);
    this.syncMusicState();
    this.cb.onOverlayChange('title');
    this.cb.onHudUpdate(this);
  }

  // --- ONSCREEN THRUSTER BUTTONS, KEYBOARD, & CAMERA PAN / PINCH-ZOOM ---
  pressThrusterButton(pointerId, side) {
    if (this.mode !== 'playing') return;
    this.audio.unlock();
    if (this.camera.freeLook) {
      this.camera.freeLook = false;
      this.camera.snapTimer = 0.35;
      this.cb.onCameraStateChange?.(this);
    }
    this.buttonPointers.set(pointerId, side);
    this.recomputeInputs();
  }

  releaseThrusterButton(pointerId) {
    if (this.buttonPointers.delete(pointerId)) {
      this.recomputeInputs();
    }
  }

  panCameraByScreenDelta(dxCss, dyCss) {
    if (this.mode !== 'playing') return;
    const scale = Math.max(0.5, this.renderer.pixelScale * this.camera.zoom);
    this.camera.freeLook = true;
    this.camera.x -= dxCss / scale;
    this.camera.y -= dyCss / scale;
    this.clampCamera();
    this.cb.onCameraStateChange?.(this);
  }

  zoomCameraByFactor(factor, clientX = null, clientY = null) {
    if (this.mode !== 'playing') return;
    const prevZoom = this.camera.targetZoom;
    const nextZoom = Math.max(0.42, Math.min(1.85, prevZoom * factor));
    if (Math.abs(nextZoom - prevZoom) < 0.0005) return;

    // Keep the world point under the pinch/cursor anchor steady when free-looking
    if (clientX !== null && clientY !== null && this.camera.freeLook) {
      const rect = this.renderer.canvas.getBoundingClientRect();
      const nx = (clientX - rect.left) / Math.max(1, rect.width) - 0.5;
      const ny = (clientY - rect.top) / Math.max(1, rect.height) - 0.5;
      const dxWorldBefore = (nx * this.renderer.vw) / prevZoom;
      const dyWorldBefore = (ny * this.renderer.vh) / prevZoom;
      const dxWorldAfter = (nx * this.renderer.vw) / nextZoom;
      const dyWorldAfter = (ny * this.renderer.vh) / nextZoom;
      this.camera.x += dxWorldBefore - dxWorldAfter;
      this.camera.y += dyWorldBefore - dyWorldAfter;
    }

    this.camera.targetZoom = nextZoom;
    this.camera.zoom = nextZoom;
    this.clampCamera();
    this.cb.onCameraStateChange?.(this);
  }

  refocusCamera() {
    this.camera.freeLook = false;
    this.camera.targetZoom = 1.0;
    this.cb.onCameraStateChange?.(this);
  }

  isCameraOffset() {
    return this.camera.freeLook || Math.abs(this.camera.targetZoom - 1.0) > 0.03;
  }

  clampCamera() {
    if (!this.world) return;
    const halfW = this.renderer.vw / (2 * this.camera.zoom);
    const halfH = this.renderer.vh / (2 * this.camera.zoom);
    // Allow panning out over the infinite synthwave ocean beyond both coastlines!
    const oceanPad = 170;
    const minX = -oceanPad + halfW;
    const maxX = this.world.widthPx + oceanPad - halfW;

    if (minX >= maxX) {
      this.camera.x = this.world.widthPx / 2;
    } else {
      this.camera.x = Math.max(minX, Math.min(maxX, this.camera.x));
    }

    if (halfH * 2 >= this.world.heightPx) {
      this.camera.y = this.world.heightPx / 2;
    } else {
      this.camera.y = Math.max(halfH, Math.min(this.world.heightPx - halfH, this.camera.y));
    }
  }

  handleKeyDown(code) {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space', 'KeyA', 'KeyD', 'KeyW'].includes(code)) {
      this.audio.unlock();
      if (this.mode === 'playing' && this.camera.freeLook) {
        this.camera.freeLook = false;
        this.camera.snapTimer = 0.35;
        this.cb.onCameraStateChange?.(this);
      }
      this.keys.add(code);
      this.recomputeInputs();
    } else if (code === 'KeyC' && this.mode === 'playing') {
      this.audio.playClick();
      this.refocusCamera();
    } else if (code === 'Escape' || code === 'KeyP') {
      if (this.mode === 'playing') this.pauseGame();
      else if (this.mode === 'paused' || this.mode === 'base' || this.mode === 'debug') this.resumeFromOverlay();
    } else if (code === 'F9' || code === 'Backquote') {
      if (this.mode === 'debug') this.resumeFromOverlay();
      else if (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'base') this.openDebugMenu();
    } else if (code === 'KeyB' && this.mode === 'playing' && this.lander.landedPad?.isBase) {
      this.openBaseHangar();
    }
  }

  handleKeyUp(code) {
    if (this.keys.delete(code)) {
      this.recomputeInputs();
    }
  }

  clearInputs() {
    this.buttonPointers.clear();
    this.keys.clear();
    this.inputs.left = false;
    this.inputs.right = false;
    this.cb.onInputsChange?.(this.inputs);
  }

  recomputeInputs() {
    let l = false;
    let r = false;
    for (const side of this.buttonPointers.values()) {
      if (side === 'left') l = true;
      if (side === 'right') r = true;
    }
    const keyLeft = this.keys.has('ArrowLeft') || this.keys.has('KeyA');
    const keyRight = this.keys.has('ArrowRight') || this.keys.has('KeyD');
    // Keyboard arrows/A-D steer nose left (fires right pod) and nose right (fires left pod)
    if (keyLeft) r = true;
    if (keyRight) l = true;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW') || this.keys.has('Space')) {
      l = true;
      r = true;
    }
    this.inputs.left = l;
    this.inputs.right = r;
    this.cb.onInputsChange?.(this.inputs);
  }

  // --- MAIN LOOP ---
  start() {
    this.lastFrame = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
      this.lastFrame = now;
      this.accumulator += dt;
      while (this.accumulator >= FIXED_DT) {
        this.step(FIXED_DT);
        this.accumulator -= FIXED_DT;
      }
      this.renderer.render(this);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  step(dt) {
    this.time += dt;

    // Animated scenic camera sweep on Title screen!
    if (this.mode === 'title') {
      const span = this.world.widthPx * 0.34;
      const cx = this.world.widthPx * 0.5 + Math.sin(this.time * 0.14) * span;
      const cy = 44 * TILE_SIZE + Math.sin(this.time * 0.22) * 145 + 75;
      this.camera.x += (cx - this.camera.x) * 0.04;
      this.camera.y += (cy - this.camera.y) * 0.04;
      this.updateParticles(dt);
      return;
    }

    if (this.mode !== 'playing') {
      this.updateParticles(dt);
      return;
    }

    this.updateLanderPhysics(dt);
    this.updateMeteorStorm(dt);
    this.updateCollectibles(dt);
    this.updateParticles(dt);
    this.updatePopups(dt);
    this.updateCamera(dt);

    if (this.baseAutoOpenTimer > 0) {
      this.baseAutoOpenTimer -= dt;
      if (this.baseAutoOpenTimer <= 0 && this.lander.landedPad?.isBase && !this.activeMission) {
        this.openBaseHangar();
      }
    }
  }

  updateLanderPhysics(dt) {
    const l = this.lander;
    if (l.crashed) {
      this.audio.updateThruster(0);
      return;
    }

    if (l.hurtTimer > 0) l.hurtTimer = Math.max(0, l.hurtTimer - dt);

    const ch = this.runStats.chassis.stats;
    const left = this.inputs.left && l.fuel > 0;
    const right = this.inputs.right && l.fuel > 0;
    const both = left && right;
    const anyThrust = left || right;

    // Compute cargo mass multiplier
    const cargoMass =
      this.activeMission && this.activeMission.pickedUp
        ? this.activeMission.mass * this.runStats.cargoMassMult
        : 0;
    const totalMass = 1 + cargoMass;
    const thrustPower = (ch.thrust * this.runStats.thrustMult) / totalMass;

    // If landed on a pad, stay docked until player thrusts upward!
    if (l.landedPad) {
      l.vx = 0;
      l.vy = 0;
      l.angVel = 0;
      l.angle *= 0.8;
      l.leftFlame = 0;
      l.rightFlame = 0;

      // Refill fuel smoothly at ANY landing pad; refill hull ONLY at Base!
      if (l.fuel < l.maxFuel) {
        l.fuel = Math.min(l.maxFuel, l.fuel + 85 * dt);
      }
      if (l.landedPad.isBase && l.hull < l.maxHull) {
        l.hull = Math.min(l.maxHull, l.hull + 65 * dt);
      }

      if (anyThrust) {
        // Liftoff!
        l.landedPad = null;
        l.y -= 2;
        l.vy = -18;
        this.baseAutoOpenTimer = 0;
        this.cb.onHudUpdate(this);
      } else {
        this.audio.updateThruster(0);
        return;
      }
    }

    // Classic 360° Dual-Thruster Physics:
    // Left pod fires -> rotates CW; Right pod fires -> rotates CCW; Both -> full thrust along heading
    const gyro = 1 + this.runStats.gyroBonus;
    let thrustMag = 0;
    const torque = ch.turnRate * 1.9 * gyro;
    if (both) {
      l.angVel *= Math.pow(0.18, dt);
      thrustMag = 1.0;
      l.leftFlame = 1.0;
      l.rightFlame = 1.0;
    } else if (left) {
      l.angVel += torque * dt;
      thrustMag = 0.76;
      l.leftFlame = 0.95;
      l.rightFlame = 0;
    } else if (right) {
      l.angVel -= torque * dt;
      thrustMag = 0.76;
      l.leftFlame = 0;
      l.rightFlame = 0.95;
    } else {
      l.angVel *= Math.pow(0.45, dt);
      l.leftFlame = 0;
      l.rightFlame = 0;
    }

    // Full 360° rotation!
    l.angVel = Math.max(-5.2, Math.min(5.2, l.angVel));
    l.angle += l.angVel * dt;
    while (l.angle > Math.PI) l.angle -= Math.PI * 2;
    while (l.angle < -Math.PI) l.angle += Math.PI * 2;

    // Apply thrust force + burn fuel + spawn exhaust particles
    if (thrustMag > 0) {
      const ax = Math.sin(l.angle) * thrustPower * thrustMag;
      const ay = -Math.cos(l.angle) * thrustPower * thrustMag;
      l.vx += ax * dt;
      l.vy += ay * dt;

      let burnFactor = both ? 1.0 : 0.62;
      if (!both && this.runStats.perks.ecoSingle) burnFactor *= 0.78;
      l.fuel = Math.max(0, l.fuel - ch.fuelBurn * this.runStats.burnMult * burnFactor * dt);

      this.spawnThrusterParticles(l, thrustMag);
    }

    this.audio.updateThruster(thrustMag);

    // Lunar Gravity
    l.vy += GRAVITY * dt;

    // Gentle Surface Wind when flying above ground!
    if (l.y < 48 * TILE_SIZE) {
      l.vx += (this.world.surfaceWind / totalMass) * 0.42 * dt;
    }

    // Bioluminescent Cave Updraft Vents!
    for (const up of this.world.updrafts) {
      if (
        Math.abs(l.x - up.x) < up.width * 0.65 &&
        l.y < up.bottomY &&
        l.y > up.bottomY - up.height
      ) {
        const liftMult = this.runStats.perks.sporeSails ? 2.0 : 1.0;
        l.vy -= (up.strength * liftMult / totalMass) * dt;
        if (this.runStats.perks.sporeSails) {
          l.fuel = Math.min(l.maxFuel, l.fuel + 10 * dt);
        }
      }
    }

    // Mild atmospheric drag to keep cave navigation silky
    const drag = Math.pow(0.76, dt);
    l.vx *= drag;
    l.vy *= Math.pow(0.92, dt);

    // Speed clamp
    const maxSpd = 185;
    const spd = Math.hypot(l.vx, l.vy);
    if (spd > maxSpd) {
      l.vx = (l.vx / spd) * maxSpd;
      l.vy = (l.vy / spd) * maxSpd;
    }

    // Integrate & resolve world/tile collisions in sub-steps for rock-solid precision
    const subSteps = 2;
    for (let s = 0; s < subSteps; s++) {
      l.x += (l.vx * dt) / subSteps;
      l.y += (l.vy * dt) / subSteps;

      // Soft coastal airspace bounds + ocean wave splash/buoyancy
      const padMargin = -18;
      if (l.x < padMargin) { l.x = padMargin; l.vx = Math.abs(l.vx) * 0.4; }
      if (l.x > this.world.widthPx - padMargin) { l.x = this.world.widthPx - padMargin; l.vx = -Math.abs(l.vx) * 0.4; }
      if (l.y < 14) { l.y = 14; l.vy = Math.abs(l.vy) * 0.3; }

      // Ocean wave interaction at the coastlines (gentle buoyancy & neon cyan splash!)
      const seaY = this.world.seaLevelPx;
      const overOcean = l.x < 14 * TILE_SIZE || l.x > this.world.widthPx - 14 * TILE_SIZE;
      if (overOcean && l.y + 7 >= seaY) {
        if (l.vy > 32) {
          this.applyImpactDamage(l.vy, 0);
        }
        l.y = seaY - 7;
        l.vy = Math.min(l.vy, -14);
        l.vx *= 0.84;
        this.spawnSparkBurst(l.x, seaY, '#00f5ff', 6);
      }

      if (this.resolveTerrainCollision(l)) break;
    }

    // Check stranded with 0 fuel & stopped off-pad
    if (l.fuel <= 0 && !l.landedPad && Math.hypot(l.vx, l.vy) < 6) {
      this.strandedTimer += dt;
      if (this.strandedTimer > 2.4) {
        this.triggerGameOver('OUT OF FUEL — STRANDED');
      }
    } else {
      this.strandedTimer = 0;
    }
  }

  resolveTerrainCollision(l) {
    // 1. Check gentle Landing Pad touchdown first!
    for (const pad of this.world.pads) {
      const footY = l.y + 8;
      if (
        l.x >= pad.leftPx + 3 &&
        l.x <= pad.rightPx - 3 &&
        footY >= pad.y - 1 &&
        footY <= pad.y + 8 &&
        l.vy >= -4
      ) {
        const impactSpeed = Math.hypot(l.vx, l.vy);
        const angleOk = Math.abs(l.angle) <= l.safeLandingAngle;
        if (impactSpeed <= l.safeLandingSpeed && angleOk) {
          this.onSafePadLanding(pad, impactSpeed);
          return true;
        } else {
          // Hard landing on pad! Damage + bounce
          l.y = pad.y - 9;
          l.vy = -Math.max(24, Math.abs(l.vy) * 0.42);
          l.vx *= 0.6;
          this.applyImpactDamage(impactSpeed, !angleOk ? 14 : 0);
          return true;
        }
      }
    }

    // 2. Tile grid collision against solid terrain
    const r = l.radius;
    const minTx = Math.floor((l.x - r) / TILE_SIZE);
    const maxTx = Math.floor((l.x + r) / TILE_SIZE);
    const minTy = Math.floor((l.y - r) / TILE_SIZE);
    const maxTy = Math.floor((l.y + r) / TILE_SIZE);

    let hitCount = 0;
    let pushX = 0;
    let pushY = 0;

    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const t = this.world.getTile(tx, ty);
        if (t === TILE.AIR) continue;

        const rx = tx * TILE_SIZE;
        const ry = ty * TILE_SIZE;
        const closestX = Math.max(rx, Math.min(l.x, rx + TILE_SIZE));
        const closestY = Math.max(ry, Math.min(l.y, ry + TILE_SIZE));
        const dx = l.x - closestX;
        const dy = l.y - closestY;
        const distSq = dx * dx + dy * dy;

        if (distSq < r * r) {
          const dist = Math.sqrt(distSq) || 0.01;
          const overlap = r - dist;
          pushX += (dx / dist) * overlap;
          pushY += (dy / dist) * overlap;
          hitCount++;
        }
      }
    }

    if (hitCount > 0) {
      const nx = pushX / hitCount;
      const ny = pushY / hitCount;
      const nLen = Math.hypot(nx, ny) || 1;
      const ux = nx / nLen;
      const uy = ny / nLen;

      // Push lander out of rock
      l.x += nx * 1.15;
      l.y += ny * 1.15;

      const impactSpeed = Math.hypot(l.vx, l.vy);
      // Reflect velocity along surface normal
      const dot = l.vx * ux + l.vy * uy;
      if (dot < 0) {
        const bounce = 0.42;
        l.vx = (l.vx - (1 + bounce) * dot * ux) * 0.72;
        l.vy = (l.vy - (1 + bounce) * dot * uy) * 0.72;
      }

      // Gentle scrape vs real impact
      if (impactSpeed > 22) {
        this.applyImpactDamage(impactSpeed, 0);
      } else {
        this.spawnSparkBurst(l.x - ux * 6, l.y - uy * 6, '#d98f62', 4);
      }
      return true;
    }

    return false;
  }

  onSafePadLanding(pad, impactSpeed) {
    const l = this.lander;
    l.y = pad.y - 8;
    l.vx = 0;
    l.vy = 0;
    l.angle = 0;
    l.angVel = 0;
    l.landedPad = pad;

    this.audio.playLanding();
    this.spawnLandingDust(l.x, pad.y);

    // Notify player when refilling fuel (any pad) or hull (Base only)
    if (pad.isBase && l.hull < l.maxHull - 1) {
      this.addPopup(l.x, l.y - 26, 'HULL + FUEL REFILL', '#5be85e');
    } else if (l.fuel < l.maxFuel - 3) {
      this.addPopup(l.x, l.y - 26, 'REFUELING...', '#ffca4f');
    }

    // Mission Pickup / Delivery Resolution!
    const m = this.activeMission;
    if (m && !m.pickedUp && m.fromPadId === pad.id) {
      m.pickedUp = true;
      this.audio.playPickup();
      const label = m.type === 'colonist' ? 'COLONIST ABOARD!' : 'CARGO LOADED!';
      this.addPopup(l.x, l.y - 18, label, '#6ef3ff');
      this.cb.onToast(`${label} FLY TO ${m.toName}`, false);
    } else if (m && m.pickedUp && m.toPadId === pad.id) {
      m.completed = true;
      this.activeMission = null;
      this.syncMusicState();

      // Calculate Payout + Soft Landing Bonus + Fragile Intact Bonus
      const softBonus = impactSpeed < l.safeLandingSpeed * 0.55 ? 20 : 0;
      const fragileMult = m.fragile ? (0.4 + 0.6 * (m.integrity / 100)) : 1.0;
      const payout = Math.round((m.reward * fragileMult + softBonus) * this.runStats.payoutMult);

      this.runStats.credits += payout;
      this.runStats.totalEarned += payout;
      this.runStats.deliveriesCompleted++;
      this.runStats.sectorDeliveries++;
      this.meta.totalDeliveries++;
      this.cb.onSaveMeta();

      this.audio.playDelivery();
      this.addPopup(l.x, l.y - 18, `+${payout} CR`, '#ffca4f');
      if (softBonus > 0) {
        this.addPopup(l.x, l.y - 28, 'BUTTER LANDING!', '#5be85e');
      }
      this.spawnSparkBurst(l.x, l.y - 4, '#5be85e', 16);

      if (this.runStats.sectorDeliveries >= this.runStats.sectorQuota) {
        this.cb.onToast('QUOTA MET! RETURN TO BASE FOR UPGRADE DRAFT!', false);
      } else {
        const leftCount = this.runStats.sectorQuota - this.runStats.sectorDeliveries;
        this.cb.onToast(`DELIVERY COMPLETE! ${leftCount} MORE FOR SECTOR QUOTA`, false);
      }
    }

    // If landed at Home Base with no active mission, open Command/Workshop shortly!
    if (pad.isBase && !this.activeMission) {
      this.baseAutoOpenTimer = 0.65;
    }

    this.cb.onHudUpdate(this);
  }

  applyImpactDamage(speed, extraDmg) {
    const l = this.lander;
    if (l.hurtTimer > 0) return;

    const raw = Math.max(8, (speed - 18) * 0.68 + extraDmg);
    const dmg = Math.round(raw * this.runStats.damageMult);
    l.hull = Math.max(0, l.hull - dmg);
    l.hurtTimer = 0.55;
    this.shake = Math.min(7, 2.5 + dmg * 0.14);

    // Damage fragile cargo if carrying one!
    if (this.activeMission && this.activeMission.pickedUp && this.activeMission.fragile) {
      const cargoHit = this.runStats.perks.shockBay ? Math.round(dmg * 0.25) : Math.round(dmg * 0.9);
      this.activeMission.integrity = Math.max(10, this.activeMission.integrity - cargoHit);
      this.addPopup(l.x, l.y - 22, 'CARGO BUMPED!', '#ff6b57');
    }

    this.audio.playHit();
    this.addPopup(l.x, l.y - 12, `-${dmg} HULL`, '#ff5d4d');
    this.spawnSparkBurst(l.x, l.y, '#ffca4f', 12);

    if (l.hull <= 0) {
      this.triggerGameOver('HULL BREACHED');
    }
    this.cb.onHudUpdate(this);
  }

  triggerGameOver(reason) {
    const l = this.lander;
    l.crashed = true;
    this.clearInputs();
    this.audio.updateThruster(0);
    this.audio.playCrash();
    this.shake = 10;
    this.spawnSparkBurst(l.x, l.y, '#ff6b57', 28);
    this.spawnSparkBurst(l.x, l.y, '#ffca4f', 20);

    // Award permanent Star Cores based on roguelike run progress!
    const coresEarned = Math.max(
      1,
      (this.runStats.sector - 1) * 2 +
        Math.floor(this.runStats.deliveriesCompleted * 0.75) +
        Math.floor(this.runStats.crystalsCollected / 4)
    );
    this.runStats.lastRunReason = reason;
    this.syncMusicState();
    this.runStats.coresEarned = coresEarned;
    this.meta.starCores += coresEarned;
    if (this.runStats.sector > this.meta.bestSector) {
      this.meta.bestSector = this.runStats.sector;
    }
    this.cb.onSaveMeta();

    setTimeout(() => {
      if (this.lander.crashed) {
        this.mode = 'gameover';
        this.cb.onOverlayChange('gameover');
      }
    }, 850);
  }

  updateMeteorStorm(dt) {
    const st = this.meteorStorm;
    const l = this.lander;

    if (st.phase === 'idle') {
      st.timer -= dt;
      if (st.timer <= 0) {
        this.triggerMeteorStorm(false);
      }
    } else if (st.phase === 'warning') {
      st.timer -= dt;
      if (st.timer <= 0) {
        st.phase = 'active';
        st.timer = 13 + Math.min(7, this.runStats.sector * 1.4);
        st.spawnAcc = 0;
      }
    } else if (st.phase === 'active') {
      st.timer -= dt;
      st.spawnAcc += dt;
      const interval = Math.max(0.22, 0.42 - this.runStats.sector * 0.03);
      if (st.spawnAcc >= interval) {
        st.spawnAcc = 0;
        const focusX = this.camera.freeLook ? this.camera.x : l.x;
        const spawnX = focusX + (Math.random() - 0.5) * 440 - st.dir * 120;
        this.meteors.push({
          x: spawnX,
          y: -16 - Math.random() * 24,
          vx: st.dir * (56 + Math.random() * 34),
          vy: 108 + Math.random() * 48,
          r: 3.2 + Math.random() * 2.2,
          rot: Math.random() * Math.PI * 2,
          rotSpd: (Math.random() - 0.5) * 8
        });
      }
      if (st.timer <= 0) {
        st.phase = 'idle';
        st.timer = Math.max(32, 62 - this.runStats.sector * 4) + Math.random() * 32;
        this.cb.onToast('METEOR STORM PASSED — SKIES CLEAR', false);
      }
    }

    // Update falling meteors (trail embers, collide with terrain for cave shelter, collide with lander)
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.rot += m.rotSpd * dt;

      if (Math.random() < 0.65) {
        this.particles.push({
          x: m.x - m.vx * 0.02,
          y: m.y - m.vy * 0.02,
          vx: -m.vx * 0.15 + (Math.random() - 0.5) * 18,
          vy: -m.vy * 0.15 + (Math.random() - 0.5) * 18,
          life: 0.25 + Math.random() * 0.18,
          maxLife: 0.43,
          size: 1.6,
          color: Math.random() < 0.5 ? '#ff2e97' : '#ffcf54'
        });
      }

      // Check hit against airborne/outpost lander (Base pad has protective dome shield; otherwise INSTA-KILL!)
      if (!l.crashed && !l.landedPad?.isBase) {
        const dist = Math.hypot(m.x - l.x, m.y - l.y);
        if (dist < m.r + l.radius + 1) {
          l.hull = 0;
          this.spawnSparkBurst(m.x, m.y, '#ff2e97', 24);
          this.spawnSparkBurst(m.x, m.y, '#ffcf54', 18);
          this.spawnSparkBurst(m.x, m.y, '#00f5ff', 14);
          this.meteors.splice(i, 1);
          this.triggerGameOver('OBLITERATED BY METEOR');
          this.cb.onHudUpdate(this);
          continue;
        }
      }

      // Check solid terrain collision (caves & cliff overhangs shield you!)
      const tx = Math.floor(m.x / TILE_SIZE);
      const ty = Math.floor(m.y / TILE_SIZE);
      if (tx >= 0 && tx < this.world.cols && ty >= 0 && ty < this.world.rows) {
        if (this.world.getTile(tx, ty) !== TILE.AIR) {
          this.spawnSparkBurst(m.x, m.y, '#ff59a3', 10);
          this.spawnSparkBurst(m.x, m.y, '#ffcf54', 7);
          const dCam = Math.hypot(m.x - this.camera.x, m.y - this.camera.y);
          if (dCam < 220) {
            this.shake = Math.max(this.shake, 2.2);
            this.audio.playMeteorImpact();
          }
          this.meteors.splice(i, 1);
          continue;
        }
      }

      // Splash into ocean or fall off bottom
      if (m.y >= this.world.seaLevelPx && (m.x < 16 * TILE_SIZE || m.x > this.world.widthPx - 16 * TILE_SIZE)) {
        this.spawnSparkBurst(m.x, this.world.seaLevelPx, '#00f5ff', 8);
        this.meteors.splice(i, 1);
        continue;
      }

      if (m.y > this.world.heightPx + 40) {
        this.meteors.splice(i, 1);
      }
    }
  }

  updateCollectibles(dt) {
    const l = this.lander;
    if (l.crashed) return;
    const pullR = this.runStats.scoopRadius;

    for (const c of this.world.collectibles) {
      if (c.collected) continue;
      const dx = l.x - c.x;
      const dy = l.y - c.y;
      const dist = Math.hypot(dx, dy);

      // Gentle magnetic pull when within scoop radius
      if (dist < pullR + 18 && dist > 1) {
        const pull = (pullR > 20 ? 110 : 48) * dt;
        c.x += (dx / dist) * pull;
        c.y += (dy / dist) * pull;
      }

      if (dist < 13) {
        c.collected = true;
        const val = Math.round(c.value * this.runStats.crystalMult);
        this.runStats.credits += val;
        this.runStats.totalEarned += val;
        this.runStats.crystalsCollected++;
        this.audio.playCrystal();
        this.addPopup(c.x, c.y - 8, `+${val} CR`, '#6ef3ff');
        this.spawnSparkBurst(c.x, c.y, '#6ef3ff', 10);
        this.cb.onHudUpdate(this);
      }
    }
  }

  updateCamera(dt) {
    const l = this.lander;
    // Smooth zoom interpolation (for smooth Refocus reset!)
    const zoomLerp = 1 - Math.pow(0.002, dt);
    this.camera.zoom += (this.camera.targetZoom - this.camera.zoom) * zoomLerp;
    if (Math.abs(this.camera.targetZoom - this.camera.zoom) < 0.002) {
      this.camera.zoom = this.camera.targetZoom;
    }

    if (!this.camera.freeLook) {
      // Smooth look-ahead based on lander velocity (snaps back fast right after panning!)
      const lookX = l.vx * 0.36;
      const lookY = l.vy * 0.34;
      const targetX = l.x + lookX;
      const targetY = l.y + lookY;

      let lerp = 1 - Math.pow(0.012, dt);
      if (this.camera.snapTimer > 0) {
        this.camera.snapTimer = Math.max(0, this.camera.snapTimer - dt);
        lerp = 1 - Math.pow(0.00008, dt);
      }
      this.camera.x += (targetX - this.camera.x) * lerp;
      this.camera.y += (targetY - this.camera.y) * lerp;
    }

    this.clampCamera();

    if (this.shake > 0) {
      this.camera.x += (Math.random() - 0.5) * this.shake * 2;
      this.camera.y += (Math.random() - 0.5) * this.shake * 2;
      this.shake = Math.max(0, this.shake - 18 * dt);
    }
  }

  // --- PARTICLES & FLOATING POPUPS ---
  spawnThrusterParticles(l, power) {
    const sin = Math.sin(l.angle);
    const cos = Math.cos(l.angle);
    const count = power > 0.85 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const side = Math.random() < 0.5 ? -5 : 5;
      const wx = l.x + side * cos - 6 * sin;
      const wy = l.y + side * sin + 6 * cos;
      this.particles.push({
        x: wx,
        y: wy,
        vx: l.vx * 0.25 - sin * (55 + Math.random() * 35) + (Math.random() - 0.5) * 18,
        vy: l.vy * 0.25 + cos * (55 + Math.random() * 35) + (Math.random() - 0.5) * 18,
        life: 0.22 + Math.random() * 0.16,
        maxLife: 0.36,
        size: Math.random() < 0.4 ? 2 : 1,
        color: Math.random() < 0.45 ? PALETTE.flameMid : Math.random() < 0.7 ? PALETTE.flameOuter : '#c7d5e2'
      });
    }
  }

  spawnLandingDust(x, y) {
    for (let i = 0; i < 10; i++) {
      const dir = i < 5 ? -1 : 1;
      this.particles.push({
        x: x + dir * (4 + Math.random() * 6),
        y: y - 1,
        vx: dir * (18 + Math.random() * 26),
        vy: -(8 + Math.random() * 14),
        life: 0.35 + Math.random() * 0.2,
        maxLife: 0.55,
        size: 2,
        color: '#c7d5e2'
      });
    }
  }

  spawnSparkBurst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 24 + Math.random() * 68;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.3 + Math.random() * 0.35,
        maxLife: 0.65,
        size: Math.random() < 0.5 ? 2 : 1,
        color
      });
    }
  }

  addPopup(x, y, text, color) {
    this.popups.push({ x, y, text, color, life: 1.25, maxLife: 1.25 });
  }

  updateParticles(dt) {
    // Ambient floating surface pollen / cave bioluminescent spores
    if (this.particles.length < 95 && Math.random() < 0.28) {
      const inCave = this.camera.y > 46 * TILE_SIZE;
      this.particles.push({
        x: this.camera.x + (Math.random() - 0.5) * this.renderer.vw,
        y: this.camera.y + (Math.random() - 0.5) * this.renderer.vh,
        vx: inCave ? (Math.random() - 0.5) * 8 : this.world.surfaceWind * 0.6,
        vy: inCave ? -(4 + Math.random() * 8) : 5 + Math.random() * 6,
        life: 1.8 + Math.random() * 1.4,
        maxLife: 3.0,
        size: 1,
        color: inCave ? (Math.random() < 0.5 ? '#6ef3ff' : '#9bf54c') : '#d8ff9e'
      });
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
  }

  updatePopups(dt) {
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.y -= 18 * dt;
      pop.life -= dt;
      if (pop.life <= 0) this.popups.splice(i, 1);
    }
  }
}
