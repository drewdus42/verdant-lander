// Core Physics, Controls, Collision, Mission Flow & Particle Engine for Verdant Lander

import { TILE, PALETTE } from './palette.js';
import { generateSector, spawnEasterEggOnWorld, TILE_SIZE } from './worldGen.js';
import { WORLD_THEMES, getWorldTheme, getNextWorldThemeId, pickRandomAlternateWorldThemeId } from './worldThemes.js';
import { generateSectorContracts } from './missions.js';
import { IssUrineMonitor } from './issTelemetry.js';
import {
  CHASSIS_LIST,
  WORKSHOP_UPGRADES,
  PERK_POOL,
  createInitialRunStats,
  rollPerkChoices,
  loadAutoSave,
  writeAutoSave,
  clearAutoSave,
  computeReviveCost,
  DEFAULT_KEY_BINDS
} from './upgrades.js';

const GRAVITY = 56;
const FIXED_DT = 1 / 60;
const CARGO_ROPE_LEN = 11.5;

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

    this.runStats = createInitialRunStats();
    this.world = null;
    this.contracts = [];
    this.activeMission = null;
    this.pendingDraftChoices = [];

    this.inputs = { left: false, right: false };
    this.gpInputs = { left: false, right: false };
    this.buttonPointers = new Map(); // pointerId -> 'left' | 'right' (onscreen thruster buttons)
    this.keys = new Set();

    this.particles = [];
    this.atomicBlasts = [];
    this.popups = [];
    this.meteors = [];
    this.meteorStorm = { phase: 'idle', timer: 48, spawnAcc: 0, dir: 1 };
    this.shake = 0;
    this.strandedTimer = 0;
    this.baseAutoOpenTimer = 0;
    this.autoSaveTimer = 0;
    this.hudTimerTick = 0;
    this.baseTab = 'missions';
    this.pauseTab = 'audio';

    // Debug-console cheats (session only - deliberately never persisted to the save)
    this.debugInfiniteFuel = false;
    this.debugInfiniteHealth = false;
    this.debugNoCaveDarkness = false;
    this.godModeNotifyAt = -10;
    this.worldThemeId = meta?.settings?.worldThemeId || WORLD_THEMES[0].id;

    // Landing-beam crystal harvesting, combat laser & point-defense meteor laser
    this.harvestBeams = [];
    this.defenseBeams = [];
    this.harvestCd = 0;
    this.pointDefenseCd = 0;

    // Rotating Base mission board (3 options at a time), Winch World Objects (cargo/relics/boulders),
    // Unified Random Events (meteor_storm, alien_invasion, tentacle_infestation, gravity_storm), Reentry & Stunts
    this.offeredContractIds = [];
    this.worldObjects = [];
    this.attachedObj = null;
    this.activeEvent = null;
    this.eventCooldown = 44;
    this.alienPods = [];
    this.alienBolts = [];
    this.lightningBolts = [];
    this.padTentacles = [];
    this.oreNodes = [];
    this.castawayIsland = null;
    this.launchedSatellite = null;
    this.mysteryCrate = null;
    this.reentryIntensity = 0;
    this.stuntTracker = { spinAcc: 0, hangAcc: 0 };
    this.yellowRainTimer = 0;
    this.issUrine = { status: 'CONNECTING', level: null, prevLevel: null, lastUpdated: null, recycleCount: 0 };
    this.issMonitor = new IssUrineMonitor({
      onUpdate: (snap) => {
        this.issUrine = snap;
      },
      onRecycleDrop: () => {
        // Automatic ISS yellow rain disabled for now
      }
    });
    this.issMonitor.start();

    const savedZoom = this.meta?.settings?.cameraZoom ?? 1.0;
    this.camera = { x: 800, y: 260, zoom: savedZoom, targetZoom: savedZoom, freeLook: false };
    this.lander = this.makeFreshLander(800, 260);
    // Dynamic hanging cargo crate on a short tether rope
    this.cargoBody = { active: false, x: 800, y: 270, vx: 0, vy: 0, angle: 0, ax: 800, ay: 264 };

    // Build an initial scenic world for the live Title Screen backdrop!
    this.loadSector(1, true);
  }

  makeFreshLander(x, y) {
    const ch = this.runStats.chassis.stats;
    const maxFuel = Math.max(45, Math.round(ch.maxFuel + this.runStats.bonusFuel));
    const maxHull = Math.max(35, Math.round(ch.maxHull + this.runStats.bonusHull));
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
      safeLandingSpeed: Math.max(24, ch.safeSpeed + this.runStats.safeSpeedBonus),
      safeLandingAngle: ch.safeAngle,
      leftFlame: 0,
      rightFlame: 0,
      landedPad: null,
      landedGround: false,
      inWater: false,
      hurtTimer: 0,
      healLock: 0,
      empTimer: 0,
      chuteOpen: false,
      chuteUsedThisFlight: false,
      crashed: false
    };
  }

  syncLanderStats(refillFuel = false, healBonus = 0) {
    const ch = this.runStats.chassis.stats;
    const newMaxFuel = Math.max(45, Math.round(ch.maxFuel + this.runStats.bonusFuel));
    const newMaxHull = Math.max(35, Math.round(ch.maxHull + this.runStats.bonusHull));
    const fuelDiff = Math.max(0, newMaxFuel - this.lander.maxFuel);
    const hullDiff = Math.max(0, newMaxHull - this.lander.maxHull);

    this.lander.maxFuel = newMaxFuel;
    this.lander.maxHull = newMaxHull;
    this.lander.safeLandingSpeed = Math.max(24, ch.safeSpeed + this.runStats.safeSpeedBonus);
    this.lander.safeLandingAngle = ch.safeAngle;
    this.lander.fuel = Math.min(newMaxFuel, this.lander.fuel);
    this.lander.hull = Math.min(newMaxHull, this.lander.hull);

    if (refillFuel) {
      this.lander.fuel = newMaxFuel;
    } else if (fuelDiff > 0) {
      this.lander.fuel = Math.min(newMaxFuel, this.lander.fuel + fuelDiff);
    }

    if (hullDiff > 0 || healBonus > 0) {
      this.lander.hull = Math.min(newMaxHull, this.lander.hull + hullDiff + healBonus);
    }
  }

  // --- AUTO-SAVE & CONTINUE RUN ---
  getAutoSaveSummary() {
    return loadAutoSave();
  }

  saveRunAutoSave() {
    if (!this.world || this.mode === 'title') return;
    const rs = { ...this.runStats };
    delete rs.chassis; // Rehydrated from CHASSIS_LIST on restore
    const snapshot = {
      savedAt: Date.now(),
      worldSeed: this.world.seed,
      runStats: rs,
      collectedCrystalIds: this.world.collectibles.filter((c) => c.collected).map((c) => c.id),
      harvestedOutcrops: this.world.props.filter((p) => p.harvested).map((p) => ({ x: p.x, y: p.y })),
      meteorCrystals: this.world.collectibles
        .filter((c) => c.fromMeteor && !c.collected)
        .map((c) => ({ id: c.id, x: c.x, y: c.y, bobPhase: c.bobPhase })),
      contracts: this.contracts,
      offeredContractIds: this.offeredContractIds,
      worldObjects: this.worldObjects.filter((o) => !o.destroyed),
      attachedObjId: this.attachedObj ? this.attachedObj.id : null,
      activeEvent: this.activeEvent,
      alienPods: this.alienPods,
      padTentacles: this.padTentacles,
      oreNodes: this.oreNodes,
      mysteryCrate: this.mysteryCrate,
      activeMissionId: this.activeMission ? this.activeMission.id : null,
      pendingDraftIds: this.pendingDraftChoices.map((p) => p.id),
      savedMode: this.mode === 'draft' ? 'draft' : this.mode === 'gameover' ? 'gameover' : 'playing',
      lander: {
        x: this.lander.x,
        y: this.lander.y,
        vx: this.lander.vx,
        vy: this.lander.vy,
        angle: this.lander.angle,
        angVel: this.lander.angVel,
        fuel: this.lander.fuel,
        hull: this.lander.hull,
        crashed: this.lander.crashed,
        landedPadId: this.lander.landedPad ? this.lander.landedPad.id : null,
        landedGround: Boolean(this.lander.landedGround)
      },
      camera: {
        x: this.camera.x,
        y: this.camera.y,
        zoom: this.camera.zoom
      }
    };
    writeAutoSave(snapshot);
  }

  continueSavedRun() {
    const snap = loadAutoSave();
    if (!snap) {
      this.startNewRun();
      return;
    }

    const ch = CHASSIS_LIST.find((c) => c.id === snap.runStats.chassisId) || CHASSIS_LIST[0];
    this.runStats = {
      ...createInitialRunStats(),
      ...snap.runStats,
      chassisId: ch.id,
      chassis: ch,
      ownedChassis: Array.isArray(snap.runStats.ownedChassis) && snap.runStats.ownedChassis.length > 0
        ? snap.runStats.ownedChassis
        : [ch.id],
      perks: snap.runStats.perks || {},
      perkList: Array.isArray(snap.runStats.perkList) ? snap.runStats.perkList : [],
      upgrades: { ...createInitialRunStats().upgrades, ...(snap.runStats.upgrades || {}) }
    };

    // Deterministically regenerate the EXACT same sector from saved worldSeed!
    this.world = generateSector(this.runStats.sector, snap.worldSeed);
    this.renderer.bakeWorldTerrain(this.world, this.worldThemeId);

    const collectedSet = new Set(snap.collectedCrystalIds || []);
    for (const c of this.world.collectibles) {
      if (collectedSet.has(c.id)) c.collected = true;
    }
    if (Array.isArray(snap.harvestedOutcrops)) {
      for (const h of snap.harvestedOutcrops) {
        for (const p of this.world.props) {
          if (!p.harvested && p.type === 'crystal_cluster' && Math.abs(p.x - h.x) < 1 && Math.abs(p.y - h.y) < 1) {
            p.harvested = true;
          }
        }
      }
    }
    if (Array.isArray(snap.meteorCrystals)) {
      for (const mc of snap.meteorCrystals) {
        this.world.collectibles.push({
          id: mc.id,
          x: mc.x,
          y: mc.y,
          amount: 1,
          collected: false,
          bobPhase: mc.bobPhase || 0,
          fromMeteor: true
        });
      }
    }

    this.contracts = Array.isArray(snap.contracts) && snap.contracts.length > 0
      ? snap.contracts
      : generateSectorContracts(this.world, this.runStats.sector);
    this.offeredContractIds = Array.isArray(snap.offeredContractIds) && snap.offeredContractIds.length > 0
      ? snap.offeredContractIds
      : [];
    if (this.offeredContractIds.length === 0) {
      this.rollOfferedContracts(3);
    }
    this.worldObjects = Array.isArray(snap.worldObjects) ? snap.worldObjects : [];
    this.attachedObj = snap.attachedObjId
      ? this.worldObjects.find((o) => o.id === snap.attachedObjId && !o.destroyed) || null
      : null;
    if (this.worldObjects.filter((o) => o.kind === 'boulder' && !o.destroyed).length === 0) {
      this.spawnBoulders(7);
    }
    this.activeEvent = snap.activeEvent || null;
    this.eventCooldown = 36 + Math.random() * 24;
    this.alienPods = Array.isArray(snap.alienPods) ? snap.alienPods : [];
    this.alienBolts = [];
    this.defenseBeams = [];
    this.padTentacles = Array.isArray(snap.padTentacles) ? snap.padTentacles : [];
    this.oreNodes = Array.isArray(snap.oreNodes) ? snap.oreNodes : [];
    this.mysteryCrate = snap.mysteryCrate || null;
    this.reentryIntensity = 0;
    this.stuntTracker = { spinAcc: 0, hangAcc: 0 };
    this.yellowRainTimer = 0;
    this.activeMission = snap.activeMissionId
      ? this.contracts.find((c) => c.id === snap.activeMissionId && !c.completed) || null
      : null;

    this.particles = [];
    this.popups = [];
    this.meteors = [];
    this.meteorStorm = { phase: 'idle', timer: 38 + Math.random() * 28, spawnAcc: 0, dir: 1 };
    this.strandedTimer = 0;
    this.baseAutoOpenTimer = 0;
    this.autoSaveTimer = 0;
    this.hudTimerTick = 0;
    this.baseTab = 'missions';
    this.pauseTab = 'audio';

    const sl = snap.lander;
    this.lander = this.makeFreshLander(sl.x, sl.y);
    this.lander.vx = sl.vx || 0;
    this.lander.vy = sl.vy || 0;
    this.lander.angle = sl.angle || 0;
    this.lander.angVel = sl.angVel || 0;
    this.lander.fuel = Math.max(0, Math.min(this.lander.maxFuel, sl.fuel ?? this.lander.maxFuel));
    this.lander.hull = Math.max(0, Math.min(this.lander.maxHull, sl.hull ?? this.lander.maxHull));
    this.lander.crashed = Boolean(sl.crashed);
    this.lander.landedPad = sl.landedPadId
      ? this.world.pads.find((p) => p.id === sl.landedPadId) || null
      : null;
    this.lander.landedGround = !this.lander.landedPad && Boolean(sl.landedGround);

    this.camera.x = snap.camera?.x ?? this.lander.x;
    this.camera.y = snap.camera?.y ?? this.lander.y;
    const savedZoom = this.meta?.settings?.cameraZoom ?? snap.camera?.zoom ?? 1.0;
    this.camera.zoom = savedZoom;
    this.camera.targetZoom = savedZoom;
    this.camera.freeLook = false;
    this.resetCargoBody();

    this.clearInputs();
    if (snap.savedMode === 'draft') {
      this.pendingDraftChoices = rollPerkChoices(this.runStats, 3);
      this.mode = 'draft';
      this.cb.onOverlayChange('draft');
    } else if (snap.savedMode === 'gameover' || this.lander.crashed || this.lander.hull <= 0) {
      this.lander.crashed = true;
      this.mode = 'gameover';
      this.cb.onOverlayChange('gameover');
    } else if (!this.lander.landedPad && !this.lander.landedGround) {
      // Resuming mid-flight: pause cleanly so the player doesn't plummet before touching controls
      this.mode = 'paused';
      this.cb.onOverlayChange('paused');
    } else {
      this.mode = 'playing';
      this.cb.onOverlayChange(null);
    }
    this.syncMusicState();
    this.cb.onHudUpdate(this);
  }

  startNewRun() {
    clearAutoSave();
    // Every new run always begins fresh in the MK-1 SPARROW with NO pre-selected active mission!
    this.runStats = createInitialRunStats();
    this.loadSector(1, false);
    this.mode = 'playing';
    this.clearInputs();
    this.resetCargoBody();
    this.baseTab = 'missions';
    this.cb.onHudUpdate(this);
    this.openBaseHangar();
  }

  // Purchase or swap Lander Chassis at Base using Crystals!
  buyOrEquipChassis(chassisId) {
    const ch = CHASSIS_LIST.find((c) => c.id === chassisId);
    if (!ch) return { ok: false, reason: 'UNKNOWN SHIP' };

    const owned = this.runStats.ownedChassis.includes(ch.id);
    if (!owned) {
      if (this.runStats.crystals < ch.costCrystals) {
        return { ok: false, reason: `NEED ${ch.costCrystals} ◆ CRYSTALS` };
      }
      this.runStats.crystals -= ch.costCrystals;
      this.runStats.ownedChassis.push(ch.id);
    }

    this.applyChassisToRun(ch);
    this.audio.playUpgrade();
    this.saveRunAutoSave();
    this.cb.onHudUpdate(this);
    return { ok: true, bought: !owned, name: ch.name };
  }

  applyChassisToRun(ch) {
    const prevCh = this.runStats.chassis;
    // Remove previous chassis innate bonuses cleanly before applying new chassis
    this.runStats.gyroBonus = Math.max(0, this.runStats.gyroBonus - (prevCh.stats.bonusGyro || 0)) + (ch.stats.bonusGyro || 0);
    this.runStats.scoopRadius = Math.max(16, this.runStats.scoopRadius - (prevCh.stats.bonusScoop || 0)) + (ch.stats.bonusScoop || 0);
    this.runStats.bonusCrystalChance = Math.max(0, this.runStats.bonusCrystalChance - (prevCh.stats.bonusCrystalChance || 0)) + (ch.stats.bonusCrystalChance || 0);

    this.runStats.chassisId = ch.id;
    this.runStats.chassis = ch;
    this.runStats.cargoMassMult = ch.stats.cargoMassFactor * (this.runStats.perks.shockBay ? 0.55 : 1.0);
    this.runStats.lightLevel = Math.max(this.runStats.upgrades.light, ch.stats.bonusLight || 0);
    if (ch.stats.bonusRadar) this.runStats.perks.radar = true;
    this.runStats.payoutMult = (this.runStats.perkList.filter((id) => id === 'blood_contract' || id === 'contract_broker').length > 0 ? 1.55 : 1.0) * (ch.stats.bonusPayoutMult || 1.0);

    this.lander.chassisId = ch.id;
    this.syncLanderStats(true, 999);
  }

  getReviveCost() {
    return computeReviveCost(this.runStats.sector, this.runStats.revivesUsed || 0);
  }

  reviveWithCrystals() {
    const cost = this.getReviveCost();
    if (this.runStats.crystals < cost) return false;

    this.runStats.crystals -= cost;
    this.runStats.revivesUsed = (this.runStats.revivesUsed || 0) + 1;

    const basePad = this.world.pads[0];
    this.lander = this.makeFreshLander(basePad.x, basePad.y - 8);
    this.lander.landedPad = basePad;
    this.lander.crashed = false;
    this.lander.hurtTimer = 1.2;
    this.meteors = [];
    this.strandedTimer = 0;

    // Reset fragile cargo integrity cleanly if they were hauling one
    if (this.activeMission && this.activeMission.pickedUp) {
      this.activeMission.integrity = 100;
    }
    this.resetCargoBody();

    this.camera.x = basePad.x;
    this.camera.y = basePad.y - 26;
    this.camera.freeLook = false;

    this.mode = 'playing';
    this.audio.playUpgrade();
    this.syncMusicState();
    this.saveRunAutoSave();
    this.cb.onOverlayChange(null);
    this.cb.onHudUpdate(this);
    this.cb.onToast(`LANDER RESTORED AT BASE (-${cost} ◆)`, false);
    return true;
  }

  resetCargoBody() {
    const l = this.lander;
    const ax = l.x - Math.sin(l.angle) * 4.2;
    const ay = l.y + Math.cos(l.angle) * 4.2;
    this.cargoBody = {
      active: Boolean(this.attachedObj && !this.attachedObj.destroyed && !this.attachedObj.isPassenger),
      ax,
      ay,
      x: ax,
      y: ay + CARGO_ROPE_LEN * 0.75,
      vx: l.vx,
      vy: l.vy,
      angle: 0
    };
  }

  loadSector(sectorNum, isTitlePreview = false) {
    this.runStats.sector = sectorNum;
    this.runStats.sectorDeliveries = 0;
    this.runStats.sectorQuota = 3;

    this.world = generateSector(sectorNum);
    this.renderer.bakeWorldTerrain(this.world, this.worldThemeId);
    this.contracts = generateSectorContracts(this.world, sectorNum);
    this.activeMission = null;
    this.worldObjects = [];
    this.attachedObj = null;
    this.activeEvent = null;
    this.eventCooldown = 42 + Math.random() * 28;
    this.alienPods = [];
    this.alienBolts = [];
    this.lightningBolts = [];
    this.defenseBeams = [];
    this.padTentacles = [];
    this.oreNodes = [];
    this.castawayIsland = null;
    this.launchedSatellite = null;
    this.mysteryCrate = null;
    this.reentryIntensity = 0;
    this.stuntTracker = { spinAcc: 0, hangAcc: 0 };
    this.yellowRainTimer = 0;
    this.rollOfferedContracts(3);
    if (!isTitlePreview) {
      this.spawnBoulders(7);
      this.spawnMysteryCrate();
    }
    this.particles = [];
    this.atomicBlasts = [];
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
    const savedZoom = this.meta?.settings?.cameraZoom ?? this.camera.zoom ?? 1.0;
    this.camera.x = basePad.x;
    this.camera.y = basePad.y - 26;
    this.camera.zoom = savedZoom;
    this.camera.targetZoom = savedZoom;
    this.camera.freeLook = false;
  }

  isContractEligible(c) {
    if (!c || c.completed) return false;
    if (c.type === 'meteor_intercept' && !this.runStats.perks?.pointDefense) return false;
    return true;
  }

  // Rotate up to 3 random available contracts at Base (called at sector start & after every mission completion!)
  rollOfferedContracts(count = 3) {
    let pool = this.contracts.filter((c) => this.isContractEligible(c));
    // If the sector pool ran dry, generate a fresh batch so Base always has 3 options
    if (pool.length === 0 && this.world) {
      const fresh = generateSectorContracts(this.world, this.runStats.sector);
      const stamp = Date.now() % 100000;
      fresh.forEach((c) => { c.id = `${c.id}_r${stamp}`; });
      this.contracts.push(...fresh);
      pool = fresh.filter((c) => this.isContractEligible(c));
    }
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    this.offeredContractIds = shuffled.slice(0, Math.min(count, shuffled.length)).map((c) => c.id);
  }

  getOfferedContracts() {
    const offered = this.offeredContractIds
      .map((id) => this.contracts.find((c) => c.id === id && this.isContractEligible(c)))
      .filter(Boolean);
    if (offered.length === 0 && this.contracts.some((c) => this.isContractEligible(c))) {
      this.rollOfferedContracts(3);
      return this.offeredContractIds
        .map((id) => this.contracts.find((c) => c.id === id && this.isContractEligible(c)))
        .filter(Boolean);
    }
    return offered;
  }

  spawnAlienPods(count = 3) {
    this.alienPods = [];
    if (!this.world) return;
    const { cols, rows, surfaceY, shorelineDist, pads } = this.world;
    const minTx = (shorelineDist || 30) + 12;
    const maxTx = cols - minTx;
    const candidates = [];

    for (let tx = minTx; tx <= maxTx; tx += 3) {
      // Keep well clear of Base and all surface landing pads & 1.5x domes
      const nearPad = pads.some(
        (p) =>
          !p.isCave &&
          tx >= (p.shelfLeft ?? p.tileX - 3) - 6 &&
          tx <= (p.shelfRight ?? p.tileX + p.tileW + 2) + 6
      );
      if (nearPad) continue;
      // Find actual top solid surface tile (clear of sinkholes & ponds)
      let ty = 10;
      while (ty < rows - 6 && this.world.getTile(tx, ty) === TILE.AIR) ty++;
      if (ty >= this.world.seaLevelPx / TILE_SIZE - 1) continue;
      if (this.world.getWater && this.world.getWater(tx, ty - 1) > 0) continue;
      // Check reasonably flat footing
      const leftH = surfaceY[Math.max(0, tx - 1)] || ty;
      const rightH = surfaceY[Math.min(cols - 1, tx + 1)] || ty;
      if (Math.abs(leftH - ty) <= 2 && Math.abs(rightH - ty) <= 2) {
        if (!this.isSpotOccupied(tx * TILE_SIZE + 4, ty * TILE_SIZE, 22)) {
          candidates.push({ tx, ty });
        }
      }
    }

    candidates.sort(() => Math.random() - 0.5);
    const chosen = [];
    for (const cand of candidates) {
      if (chosen.length >= count) break;
      if (chosen.some((c) => Math.abs(c.tx - cand.tx) < 22)) continue;
      chosen.push(cand);
    }
    // Fallback if island is tight
    for (const cand of candidates) {
      if (chosen.length >= count) break;
      if (!chosen.includes(cand)) chosen.push(cand);
    }

    chosen.forEach((c, idx) => {
      const groundY = c.ty * TILE_SIZE;
      this.alienPods.push({
        id: `pod_${idx}_${Date.now()}`,
        x: c.tx * TILE_SIZE + 4,
        y: groundY,
        fallY: groundY - 170 - idx * 55,
        landed: false,
        destroyed: false,
        hp: 8.0,
        maxHp: 8.0,
        hitFlash: 0,
        fireCd: 1.2 + Math.random() * 0.8,
        pulsePhase: Math.random() * Math.PI * 2
      });
    });
  }

  // 50/50 chance per sector to spawn 1 Heavy Mystery Relic Crate on surface or in caves!
  spawnMysteryCrate(force = false) {
    this.mysteryCrate = null;
    if (!this.world) return;
    if (!force && Math.random() >= 0.5) return;

    const { cols, rows, surfaceY, shorelineDist, pads } = this.world;
    const minTx = (shorelineDist || 30) + 12;
    const maxTx = cols - minTx;
    const wantCave = Math.random() < 0.5;
    const candidates = [];

    if (wantCave) {
      // Search cave floors (below surface + 10 tiles) with at least 4 tiles of headroom
      for (let tx = minTx; tx <= maxTx; tx += 3) {
        const surf = surfaceY[tx] || 40;
        for (let ty = surf + 12; ty < rows - 5; ty++) {
          if (this.world.getTile(tx, ty) !== TILE.AIR &&
              this.world.getTile(tx, ty - 1) === TILE.AIR &&
              this.world.getTile(tx, ty - 2) === TILE.AIR &&
              this.world.getTile(tx, ty - 3) === TILE.AIR &&
              this.world.getTile(tx, ty - 4) === TILE.AIR) {
            if (this.world.getWater && this.world.getWater(tx, ty - 1) > 0) continue;
            const nearPad = pads.some((p) => Math.abs(p.x - (tx * TILE_SIZE + 4)) < 56 && Math.abs(p.y - ty * TILE_SIZE) < 40);
            if (nearPad) continue;
            if (this.isSpotOccupied(tx * TILE_SIZE + 4, ty * TILE_SIZE, 20)) continue;
            candidates.push({ tx, ty, isCave: true });
            break;
          }
        }
      }
    }

    // Surface candidates (or fallback if no cave candidate found)
    if (candidates.length === 0) {
      for (let tx = minTx; tx <= maxTx; tx += 3) {
        const nearPad = pads.some((p) => !p.isCave && Math.abs(tx - Math.round(p.x / TILE_SIZE)) < 12);
        if (nearPad) continue;
        let ty = 10;
        while (ty < rows - 6 && this.world.getTile(tx, ty) === TILE.AIR) ty++;
        if (ty >= this.world.seaLevelPx / TILE_SIZE - 1) continue;
        if (this.world.getWater && this.world.getWater(tx, ty - 1) > 0) continue;
        const leftH = surfaceY[Math.max(0, tx - 1)] || ty;
        const rightH = surfaceY[Math.min(cols - 1, tx + 1)] || ty;
        if (Math.abs(leftH - ty) <= 1 && Math.abs(rightH - ty) <= 1) {
          if (!this.isSpotOccupied(tx * TILE_SIZE + 4, ty * TILE_SIZE, 20)) {
            candidates.push({ tx, ty, isCave: false });
          }
        }
      }
    }

    if (candidates.length === 0) return;
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    const crateObj = {
      id: `relic_${Date.now()}`,
      kind: 'relic_crate',
      x: pick.tx * TILE_SIZE + 4,
      y: pick.ty * TILE_SIZE - 4.2,
      vx: 0,
      vy: 0,
      r: 4.2,
      mass: 0.48,
      cargoStyle: 'relic',
      explosive: false,
      fragile: false,
      isCave: pick.isCave,
      attached: false,
      droppedInAir: false,
      inWater: false,
      resting: true,
      destroyed: false
    };
    this.worldObjects.push(crateObj);
    this.mysteryCrate = crateObj;
  }

  // Scatter heavy boulders across surface & caves that can be attached and dropped on alien pods/tentacles!
  isSpotOccupied(wx, wy, minGapPx = 20) {
    if (!this.world) return false;
    const tx = Math.floor(wx / TILE_SIZE);
    const ty = Math.floor(wy / TILE_SIZE);
    for (const p of this.world.pads || []) {
      const left = (p.shelfLeft ?? p.tileX - 3) - 2;
      const right = (p.shelfRight ?? p.tileX + p.tileW + 2) + 2;
      if (tx >= left && tx <= right && Math.abs(ty - p.tileY) <= 6) return true;
    }
    for (const p of this.world.props || []) {
      if (p.harvested) continue;
      if (Math.hypot((p.x + 4) - wx, p.y - wy) < minGapPx) return true;
    }
    for (const o of this.worldObjects || []) {
      if (o.destroyed || o.attached) continue;
      if (Math.hypot(o.x - wx, o.y - wy) < minGapPx) return true;
    }
    for (const o of this.oreNodes || []) {
      if (o.mined) continue;
      if (Math.hypot(o.x - wx, o.y - wy) < minGapPx) return true;
    }
    for (const pod of this.alienPods || []) {
      if (pod.destroyed) continue;
      if (Math.hypot(pod.x - wx, pod.y - wy) < minGapPx) return true;
    }
    return false;
  }

  spawnBoulders(count = 7) {
    if (!this.world) return;
    const { cols, rows, surfaceY, shorelineDist, pads } = this.world;
    const minTx = (shorelineDist || 30) + 10;
    const maxTx = cols - minTx;
    const surfaceSpots = [];
    const caveSpots = [];

    for (let tx = minTx; tx <= maxTx; tx += 4) {
      const nearSurfPad = pads.some((p) => !p.isCave && Math.abs(tx - Math.round(p.x / TILE_SIZE)) < 10);
      if (!nearSurfPad) {
        let ty = 10;
        while (ty < rows - 6 && this.world.getTile(tx, ty) === TILE.AIR) ty++;
        if (ty < this.world.seaLevelPx / TILE_SIZE - 1 && !(this.world.getWater && this.world.getWater(tx, ty - 1) > 0)) {
          if (!this.isSpotOccupied(tx * TILE_SIZE + 4, ty * TILE_SIZE, 20)) {
            surfaceSpots.push({ tx, ty });
          }
        }
      }
      const surf = surfaceY[tx] || 40;
      for (let ty = surf + 12; ty < rows - 5; ty++) {
        if (this.world.getTile(tx, ty) !== TILE.AIR &&
            this.world.getTile(tx, ty - 1) === TILE.AIR &&
            this.world.getTile(tx, ty - 2) === TILE.AIR &&
            this.world.getTile(tx, ty - 3) === TILE.AIR) {
          if (this.world.getWater && this.world.getWater(tx, ty - 1) > 0) continue;
          const nearCavePad = pads.some((p) => Math.abs(p.x - (tx * TILE_SIZE + 4)) < 48 && Math.abs(p.y - ty * TILE_SIZE) < 32);
          if (!nearCavePad && !this.isSpotOccupied(tx * TILE_SIZE + 4, ty * TILE_SIZE, 20)) {
            caveSpots.push({ tx, ty });
          }
          break;
        }
      }
    }

    surfaceSpots.sort(() => Math.random() - 0.5);
    caveSpots.sort(() => Math.random() - 0.5);
    const chosen = [];
    const addFrom = (arr, limit) => {
      for (const s of arr) {
        if (chosen.length >= limit) break;
        if (chosen.some((c) => Math.hypot(c.tx - s.tx, c.ty - s.ty) < 16)) continue;
        chosen.push(s);
      }
    };
    addFrom(surfaceSpots, Math.min(count, 4));
    addFrom(caveSpots, count);
    addFrom(surfaceSpots, count);

    chosen.forEach((s, i) => {
      this.worldObjects.push({
        id: `boulder_${i}_${Date.now()}`,
        kind: 'boulder',
        x: s.tx * TILE_SIZE + 4,
        y: s.ty * TILE_SIZE - 5.2,
        vx: 0,
        vy: 0,
        r: 5.2,
        mass: 0.54,
        cargoStyle: 'boulder',
        explosive: false,
        fragile: false,
        attached: false,
        droppedInAir: false,
        inWater: false,
        resting: true,
        destroyed: false
      });
    });
  }

  getNearbyAttachable() {
    const l = this.lander;
    if (l.crashed || this.attachedObj) return null;
    let best = null;
    let bestD = 38;
    for (const o of this.worldObjects) {
      if (o.destroyed || o.attached) continue;
      const d = Math.hypot(o.x - l.x, o.y - l.y);
      if (d < bestD) {
        bestD = d;
        best = o;
      }
    }
    return best;
  }

  getAltitudeMeters() {
    const base = this.world?.pads?.find((p) => p.isBase);
    const refY = base ? base.y : (this.world?.seaLevelPx || 52 * TILE_SIZE);
    return Math.max(0, Math.round((refY - this.lander.y) / 4));
  }

  getWinchState() {
    const m = this.activeMission;
    if (m && m.type === 'satellite_launch' && !m.launched && m.boosterDetached) {
      return { mode: 'detach', obj: { kind: 'satellite_payload' } };
    }
    if (this.attachedObj && !this.attachedObj.destroyed) {
      return { mode: 'detach', obj: this.attachedObj };
    }
    const near = this.getNearbyAttachable();
    if (near) {
      return { mode: 'attach', obj: near };
    }
    return { mode: 'none', obj: null };
  }

  toggleWinch() {
    if (this.mode !== 'playing' || this.lander.crashed) return;
    const satM = this.activeMission;
    if (satM && satM.type === 'satellite_launch' && !satM.launched && satM.boosterDetached) {
      this.launchOrbitalSatellite();
      return;
    }
    if (this.attachedObj && !this.attachedObj.destroyed) {
      this.detachCurrentObject(false);
      return;
    }
    const near = this.getNearbyAttachable();
    if (!near) return;

    near.attached = true;
    near.resting = false;
    near.droppedInAir = false;
    this.attachedObj = near;
    this.resetCargoBody();
    this.audio.playPickup();

    const l = this.lander;
    if (near.kind === 'mission_cargo' && this.activeMission && near.missionId === this.activeMission.id) {
      const m = this.activeMission;
      m.pickedUp = true;
      if (!m.departedStartPad) {
        m.flightTime = 0;
        m.departedStartPad = false;
      }
      if (m.type === 'thrill_seeker') {
        m.flips = 0;
        m.hangTime = 0;
        m.stuntBonus = 0;
        this.stuntTracker = { spinAcc: 0, hangAcc: 0 };
      }
      const label = m.type === 'thrill_seeker'
        ? 'THRILL-SEEKER ABOARD!'
        : m.type === 'colonist'
          ? 'COLONIST ABOARD!'
          : m.cargoStyle === 'crashed_warhead'
            ? 'WARHEAD ATTACHED!'
            : m.explosive
              ? 'DYNAMITE ATTACHED!'
              : 'CARGO ATTACHED!';
      this.addPopup(l.x, l.y - 18, label, m.explosive ? '#ff59a3' : '#6ef3ff');
      this.cb.onToast(`${label} DELIVER TO ${m.toName}`, false);
    } else if (near.kind === 'relic_crate') {
      this.addPopup(l.x, l.y - 18, 'HEAVY RELIC CRATE!', '#ffcf54');
      this.cb.onToast('HEAVY RELIC CRATE ATTACHED! BRING TO BASE FOR A PERK OR 50 ₵!', false);
    } else if (near.kind === 'boulder') {
      this.addPopup(l.x, l.y - 18, 'HEAVY BOULDER ATTACHED!', '#c7d5e2');
      this.cb.onToast('HEAVY BOULDER ATTACHED!', false);
    }
    this.saveRunAutoSave();
    this.cb.onHudUpdate(this);
  }

  detachCurrentObject(silent = false) {
    const obj = this.attachedObj;
    if (!obj) return;
    const l = this.lander;
    obj.attached = false;
    obj.x = this.cargoBody.active ? this.cargoBody.x : l.x;
    obj.y = this.cargoBody.active ? this.cargoBody.y : l.y + 6;
    obj.vx = this.cargoBody.active ? this.cargoBody.vx : l.vx;
    obj.vy = this.cargoBody.active ? this.cargoBody.vy : l.vy;
    obj.resting = false;
    obj.inWater = Boolean(this.getWaterAt(obj.x, obj.y));
    obj.droppedInAir = !(l.landedPad || l.landedGround);

    this.attachedObj = null;
    this.cargoBody.active = false;
    if (obj.kind === 'mission_cargo' && this.activeMission && obj.missionId === this.activeMission.id) {
      this.activeMission.pickedUp = false;
    }
    if (!silent) {
      this.audio.playClick();
      this.addPopup(l.x, l.y - 16, 'DETACHED', '#ffcf54');
    }
    this.saveRunAutoSave();
    this.cb.onHudUpdate(this);
  }

  abandonActiveMission(reason) {
    if (!this.activeMission) return;
    const mId = this.activeMission.id;
    // Remove all remaining mission cargo objects for this mission
    for (const o of this.worldObjects) {
      if (o.kind === 'mission_cargo' && o.missionId === mId) {
        o.destroyed = true;
        if (this.attachedObj === o) {
          this.attachedObj = null;
          this.cargoBody.active = false;
        }
      }
    }
    this.activeMission.pickedUp = false;
    this.activeMission = null;
    this.rollOfferedContracts(3);
    this.audio.playHit();
    this.cb.onToast(reason, true);
    this.saveRunAutoSave();
    this.cb.onHudUpdate(this);
  }

  openMysteryCrate() {
    const picks = rollPerkChoices(this.runStats, 1);
    const perk = picks[0];
    if (perk) {
      perk.apply(this.runStats);
      this.runStats.perkList.push(perk.id);
      const heal = this.runStats.healNow || 0;
      this.runStats.healNow = 0;
      this.syncLanderStats(false, heal);
      this.audio.playUpgrade();
      this.cb.onToast(`RELIC PERK: ${perk.name} (${perk.boon} / ${perk.curse})`, false);
    }
    this.mode = 'base';
    this.saveRunAutoSave();
    this.cb.onOverlayChange('base');
    this.cb.onHudUpdate(this);
  }

  sellMysteryCrate() {
    this.runStats.credits += 50;
    this.runStats.totalEarned += 50;
    this.audio.playCrystal();
    this.cb.onToast('SOLD MYSTERY RELIC CRATE FOR +50 ₵!', false);
    this.mode = 'base';
    this.saveRunAutoSave();
    this.cb.onOverlayChange('base');
    this.cb.onHudUpdate(this);
  }

  spawnPadTentacles(pad, count = 5) {
    this.padTentacles = [];
    if (!pad) return;
    const span = Math.max(18, pad.widthPx - 8);
    for (let i = 0; i < count; i++) {
      const frac = count > 1 ? i / (count - 1) : 0.5;
      const rx = pad.leftPx + 4 + frac * span + (Math.random() - 0.5) * 3;
      this.padTentacles.push({
        id: `tent_${i}_${Date.now()}`,
        padId: pad.id,
        padName: pad.name,
        x: rx,
        y: pad.y,
        len: 16 + Math.random() * 10,
        phase: Math.random() * Math.PI * 2,
        speed: 3.4 + Math.random() * 1.8,
        hp: 4.0,
        maxHp: 4.0,
        hitFlash: 0,
        lashCd: 0.75 + Math.random() * 0.6,
        destroyed: false
      });
    }
  }

  acceptContract(contractId, silent = false) {
    const c = this.contracts.find((x) => x.id === contractId && !x.completed);
    if (!c) return false;

    // Clean up any previous mission cargo objects
    for (const o of this.worldObjects) {
      if (o.kind === 'mission_cargo') {
        o.destroyed = true;
        if (this.attachedObj === o) {
          this.attachedObj = null;
          this.cargoBody.active = false;
        }
      }
    }

    this.activeMission = c;
    c.pickedUp = false;
    c.departedStartPad = false;
    c.flightTime = 0;
    this.stuntTracker = { spinAcc: 0, hangAcc: 0 };

    this.castawayIsland = null;
    this.launchedSatellite = null;
    this.lander.boosterActive = false;

    if (c.type === 'water_haul') {
      c.waterProgress = 0;
      c.pickedUp = false;
      this.oreNodes = [];
    } else if (c.type === 'ore_mine') {
      c.oresMined = 0;
      c.oresDelivered = 0;
      c.pickedUp = false;
      this.spawnOreNodes(c.oreCount || 3, c.oreColor, c.oreHiColor);
    } else if (c.type === 'pod_recovery') {
      this.oreNodes = [];
      c.pickedUp = false;
      this.spawnRecoveryObject(c);
    } else if (c.type === 'thermal_core') {
      this.oreNodes = [];
      c.pickedUp = false;
      c.thermalTimer = c.thermalMax || 26;
      const fromPad = this.world.pads.find((p) => p.id === c.fromPadId);
      if (fromPad) {
        this.worldObjects.push({
          id: `cargo_${c.id}`,
          kind: 'mission_cargo',
          missionId: c.id,
          sourcePadId: fromPad.id,
          x: fromPad.leftPx + 10,
          y: fromPad.y - 4.2,
          vx: 0,
          vy: 0,
          r: 4.2,
          mass: c.mass || 0.28,
          cargoStyle: 'thermal_core',
          explosive: false,
          fragile: false,
          isPassenger: false,
          attached: false,
          droppedInAir: false,
          inWater: false,
          resting: true,
          destroyed: false
        });
      }
    } else if (c.type === 'meteor_intercept') {
      this.oreNodes = [];
      c.meteorsSpawned = 0;
      c.meteorsDestroyed = 0;
      c.baseHits = 0;
      c.meteorCd = 1.4;
    } else if (c.type === 'satellite_launch') {
      this.oreNodes = [];
      c.boosterDetached = false;
      c.launched = false;
      this.lander.boosterActive = true;
    } else if (c.type === 'cast_away') {
      this.oreNodes = [];
      c.pickedUp = false;
      this.spawnCastawayIsland(c);
    } else if (c.type === 'multi_pickup') {
      this.oreNodes = [];
      c.deliveredPadIds = Array.isArray(c.deliveredPadIds) ? c.deliveredPadIds : [];
      c.collectedPadIds = [...c.deliveredPadIds];
      for (const pid of c.sourcePadIds) {
        if (c.deliveredPadIds.includes(pid)) continue;
        const pad = this.world.pads.find((p) => p.id === pid);
        if (!pad) continue;
        this.worldObjects.push({
          id: `cargo_${c.id}_${pid}`,
          kind: 'mission_cargo',
          missionId: c.id,
          sourcePadId: pid,
          x: pad.leftPx + 10,
          y: pad.y - 4.2,
          vx: 0,
          vy: 0,
          r: 4.2,
          mass: c.mass || 0.22,
          cargoStyle: c.cargoStyle || 'standard',
          explosive: false,
          fragile: false,
          attached: false,
          droppedInAir: false,
          inWater: false,
          resting: true,
          destroyed: false
        });
      }
    } else {
      const fromPad = this.world.pads.find((p) => p.id === c.fromPadId);
      if (fromPad) {
        this.worldObjects.push({
          id: `cargo_${c.id}`,
          kind: 'mission_cargo',
          missionId: c.id,
          sourcePadId: fromPad.id,
          x: fromPad.leftPx + 10,
          y: fromPad.y - 4.2,
          vx: 0,
          vy: 0,
          r: 4.2,
          mass: c.mass || 0.2,
          cargoStyle: c.cargoStyle || 'standard',
          explosive: Boolean(c.explosive),
          fragile: Boolean(c.fragile),
          isPassenger: c.type === 'colonist' || c.type === 'thrill_seeker',
          attached: false,
          droppedInAir: false,
          inWater: false,
          resting: true,
          destroyed: false
        });
      }
    }

    if (!silent) {
      const msg = c.type === 'water_haul'
        ? `CONTRACT ACCEPTED: ${c.title} — LAND IN WATER TO SIPHON`
        : c.type === 'ore_mine'
          ? `CONTRACT ACCEPTED: ${c.title} — MINE 3 ORE FORMATIONS`
          : c.type === 'pod_recovery'
            ? `CONTRACT ACCEPTED: ${c.title} — TOW BACK TO ${c.toName}`
            : c.type === 'thermal_core'
              ? `CONTRACT ACCEPTED: ${c.title} — COOL IN WATER OR DROP BEFORE 0s!`
              : c.type === 'meteor_intercept'
                ? `CONTRACT ACCEPTED: ${c.title} — SHOOT DOWN INCOMING METEORS!`
                : c.type === 'satellite_launch'
                  ? `CONTRACT ACCEPTED: ${c.title} — CLIMB TO ${c.goalAltM}M & DETACH!`
                  : c.type === 'cast_away'
                    ? `CONTRACT ACCEPTED: ${c.title} — RESCUE SURVIVOR OFFSHORE!`
                    : `CONTRACT ACCEPTED: ${c.title} — PRESS ATTACH AT ${c.fromName}`;
      this.cb.onToast(msg, false);
    }
    this.saveRunAutoSave();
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
    this.saveRunAutoSave();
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
    const quotaMet = this.runStats.sectorDeliveries >= this.runStats.sectorQuota;
    if (quotaMet) {
      const nextSec = this.runStats.sector + 1;
      this.loadSector(nextSec, false);
      if (nextSec > this.meta.bestSector) {
        this.meta.bestSector = nextSec;
        this.cb.onSaveMeta();
      }
      this.mode = 'playing';
      this.resetCargoBody();
      this.saveRunAutoSave();
      this.cb.onHudUpdate(this);
      this.cb.onOverlayChange(null);
      this.cb.onToast(`SECTOR ${nextSec} — VISIT BASE FOR MISSIONS!`, false);
    } else {
      this.mode = 'playing';
      this.saveRunAutoSave();
      this.cb.onHudUpdate(this);
      this.cb.onOverlayChange(null);
      if (perk) {
        this.cb.onToast(`PERK INSTALLED: ${perk.name}`, false);
      }
    }
  }

  openBaseHangar() {
    if (this.mode !== 'playing') return;
    this.clearInputs();
    this.audio.updateThruster(0);
    this.mode = 'base';
    this.saveRunAutoSave();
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
    this.saveRunAutoSave();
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
    // Never auto-spawn a meteor shower while docked at Base!
    if (!skipWarning && this.lander.landedPad?.isBase) return;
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
    if (!this.runStats.ownedChassis.includes(ch.id)) {
      this.runStats.ownedChassis.push(ch.id);
    }
    this.applyChassisToRun(ch);
    this.audio.playUpgrade();
    this.saveRunAutoSave();
    this.cb.onHudUpdate(this);
  }

  debugAdvanceSector(delta = 1) {
    const nextSec = this.runStats.sector + delta;
    this.loadSector(nextSec, false);
    if (nextSec > this.meta.bestSector) {
      this.meta.bestSector = nextSec;
      this.cb.onSaveMeta();
    }
    this.resetCargoBody();
    this.mode = 'playing';
    this.syncMusicState();
    this.saveRunAutoSave();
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
    this.saveRunAutoSave();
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
    this.saveRunAutoSave();
    this.cb.onHudUpdate(this);
  }

  toggleDebugInfiniteFuel() {
    this.debugInfiniteFuel = !this.debugInfiniteFuel;
    const l = this.lander;
    if (this.debugInfiniteFuel && l) l.fuel = l.maxFuel;
    this.audio.playClick();
    this.cb.onHudUpdate(this);
    return this.debugInfiniteFuel;
  }

  toggleDebugInfiniteHealth() {
    this.debugInfiniteHealth = !this.debugInfiniteHealth;
    const l = this.lander;
    if (this.debugInfiniteHealth && l) {
      l.hull = l.maxHull;
      l.crashed = false;
    }
    this.audio.playClick();
    this.cb.onHudUpdate(this);
    return this.debugInfiniteHealth;
  }

  debugRefillAll() {
    this.lander.fuel = this.lander.maxFuel;
    this.lander.hull = this.lander.maxHull;
    this.audio.playUpgrade();
    this.saveRunAutoSave();
    this.cb.onHudUpdate(this);
  }

  debugAddCurrency() {
    this.runStats.credits += 500;
    this.runStats.crystals += 20;
    this.audio.playCrystal();
    this.saveRunAutoSave();
    this.cb.onHudUpdate(this);
  }

  debugGiveParachute() {
    if (!this.runStats.perks.parachute) {
      const p = PERK_POOL.find((x) => x.id === 'parachute');
      if (p) {
        p.apply(this.runStats);
        this.runStats.perkList.push(p.id);
        this.syncLanderStats(false, 0);
      }
    }
    this.lander.chuteOpen = false;
    this.lander.chuteUsedThisFlight = false;
    this.audio.playUpgrade();
    this.saveRunAutoSave();
    this.cb.onHudUpdate(this);
  }

  debugGiveBoost() {
    if (!this.runStats.perks.afterburner) {
      const p = PERK_POOL.find((x) => x.id === 'afterburner');
      if (p) {
        p.apply(this.runStats);
        this.runStats.perkList.push(p.id);
        this.syncLanderStats(false, 0);
      }
    }
    this.audio.playUpgrade();
    this.saveRunAutoSave();
    this.cb.onHudUpdate(this);
  }

  toggleParachute() {
    const l = this.lander;
    if (this.mode !== 'playing' || l.crashed || !this.runStats.perks.parachute) return;
    if (l.landedPad || l.landedGround) return;

    if (l.chuteOpen) {
      // Repack mid-air; cannot redeploy until after landing!
      l.chuteOpen = false;
      this.audio.playClick();
      this.addPopup(l.x, l.y - 18, 'CHUTE REPACKED', '#ffcf54');
      this.cb.onHudUpdate(this);
    } else if (!l.chuteUsedThisFlight) {
      l.chuteOpen = true;
      l.chuteUsedThisFlight = true;
      this.audio.playPickup();
      this.spawnSparkBurst(l.x, l.y - 10, '#00ffaa', 10);
      this.addPopup(l.x, l.y - 18, 'CHUTE DEPLOYED!', '#00ffaa');
      this.cb.onHudUpdate(this);
    }
  }

  refreshMissions(costCrystals = 0) {
    if (costCrystals > 0) {
      if (this.runStats.crystals < costCrystals) return false;
      this.runStats.crystals -= costCrystals;
    }
    // Backfill any missing salvage variants (e.g. crashed_warhead) into existing autosaved sectors
    if (this.world && !this.contracts.some((c) => c.cargoStyle === 'crashed_warhead')) {
      const freshBatch = generateSectorContracts(this.world, this.runStats.sector);
      const stamp = Date.now() % 100000;
      for (const fc of freshBatch) {
        if (fc.type === 'pod_recovery' && !this.contracts.some((c) => c.cargoStyle === fc.cargoStyle)) {
          fc.id = `${fc.id}_bf${stamp}`;
          this.contracts.push(fc);
        }
      }
    }
    const prevIds = new Set(this.offeredContractIds || []);
    const open = this.contracts.filter((c) => this.isContractEligible(c));
    // Prefer fresh contracts not currently offered when possible
    const fresh = open.filter((c) => !prevIds.has(c.id));
    if (fresh.length >= 3) {
      for (let i = fresh.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [fresh[i], fresh[j]] = [fresh[j], fresh[i]];
      }
      this.offeredContractIds = fresh.slice(0, 3).map((c) => c.id);
    } else {
      this.rollOfferedContracts(3);
    }
    if (this.activeMission && !this.offeredContractIds.includes(this.activeMission.id)) {
      this.activeMission = null;
      this.oreNodes = [];
      this.cargoBody.active = Boolean(this.attachedObj && !this.attachedObj.destroyed);
    }
    this.audio.playClick();
    this.saveRunAutoSave();
    this.cb.onHudUpdate(this);
    return true;
  }

  debugRefreshMissions() {
    return this.refreshMissions(0);
  }

  debugSpawnEasterEgg() {
    const w = this.world;
    if (!w) return null;
    const prevProp = w.props.find((p) =>
      ['statue_liberty', 'stargate', 'monolith', 'delorean', 'walle', 'r2d2', 'portal_cube', 'xeno_egg', 'xwing_pond'].includes(p.type)
    );
    const prevType = w.skyEasterEgg?.type || w.oceanEasterEgg?.type || prevProp?.type || null;
    const chosen = spawnEasterEggOnWorld(w, Math.random, prevType);
    this.audio.playClick();
    return chosen;
  }

  abandonRunToTitle() {
    clearAutoSave();
    this.returnToTitle(false);
  }

  returnToTitle(keepAutoSave = true) {
    if (keepAutoSave && (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'base')) {
      this.saveRunAutoSave();
    }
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
    const scale = Math.max(0.3, this.renderer.pixelScale * this.camera.zoom);
    this.camera.freeLook = true;
    this.camera.x -= dxCss / scale;
    this.camera.y -= dyCss / scale;
    this.clampCamera();
    this.cb.onCameraStateChange?.(this);
  }

  zoomCameraByFactor(factor, clientX = null, clientY = null) {
    if (this.mode !== 'playing') return;
    const prevZoom = this.camera.targetZoom;
    const nextZoom = Math.max(0.28, Math.min(1.85, prevZoom * factor));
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
    this.persistCameraZoom(nextZoom);
    this.clampCamera();
    this.cb.onCameraStateChange?.(this);
  }

  persistCameraZoom(zoom) {
    if (!this.meta?.settings) return;
    this.meta.settings.cameraZoom = zoom;
    if (this._zoomSaveTimer) clearTimeout(this._zoomSaveTimer);
    this._zoomSaveTimer = setTimeout(() => {
      this._zoomSaveTimer = null;
      this.cb.onSaveMeta?.();
    }, 180);
  }

  refocusCamera() {
    this.camera.freeLook = false;
    this.camera.targetZoom = 1.0;
    this.persistCameraZoom(1.0);
    this.cb.onCameraStateChange?.(this);
  }

  isCameraOffset() {
    return this.camera.freeLook || Math.abs(this.camera.targetZoom - 1.0) > 0.03;
  }

  clampCamera() {
    if (!this.world) return;
    const halfW = this.renderer.vw / (2 * this.camera.zoom);
    const halfH = this.renderer.vh / (2 * this.camera.zoom);
    const maxY = this.world.heightPx - halfH;

    // Always clamp bottom cave floor
    if (this.camera.y > maxY) {
      this.camera.y = maxY;
    }

    // Manual panning (freeLook) is clamped to the playable map extents
    // (while still allowing the lander itself to be followed infinitely into space & open ocean!)
    if (this.camera.freeLook) {
      const mapMinX = halfW;
      const mapMaxX = this.world.widthPx - halfW;
      if (mapMinX >= mapMaxX) {
        const cx = this.world.widthPx * 0.5;
        const minX = Math.min(cx, this.lander.x);
        const maxX = Math.max(cx, this.lander.x);
        this.camera.x = Math.max(minX, Math.min(maxX, this.camera.x));
      } else {
        const minX = Math.min(mapMinX, this.lander.x);
        const maxX = Math.max(mapMaxX, this.lander.x);
        this.camera.x = Math.max(minX, Math.min(maxX, this.camera.x));
      }

      const mapMinY = Math.min(halfH, maxY);
      const minY = Math.min(mapMinY, this.lander.y);
      this.camera.y = Math.max(minY, Math.min(maxY, this.camera.y));
    }
  }

  getKeyBinds() {
    return this.meta?.settings?.keyBinds || DEFAULT_KEY_BINDS;
  }

  hasBoundKey(action, code) {
    const list = this.getKeyBinds()[action] || DEFAULT_KEY_BINDS[action] || [];
    return list.includes(code);
  }

  isActionKeyHeld(action) {
    const list = this.getKeyBinds()[action] || DEFAULT_KEY_BINDS[action] || [];
    return list.some((c) => this.keys.has(c));
  }

  handleKeyDown(code) {
    if (this.hasBoundKey('winch', code)) {
      if (this.mode === 'playing') {
        this.toggleWinch();
      }
      return;
    }
    if (this.hasBoundKey('chute', code)) {
      if (this.mode === 'playing') {
        this.toggleParachute();
      }
      return;
    }
    if (this.hasBoundKey('steerLeft', code) || this.hasBoundKey('steerRight', code) || this.hasBoundKey('thrustBoth', code)) {
      this.audio.unlock();
      if (this.mode === 'playing' && this.camera.freeLook) {
        this.camera.freeLook = false;
        this.camera.snapTimer = 0.35;
        this.cb.onCameraStateChange?.(this);
      }
      this.keys.add(code);
      this.recomputeInputs();
    } else if (this.hasBoundKey('boost', code) || this.hasBoundKey('zoomIn', code) || this.hasBoundKey('zoomOut', code)) {
      this.audio.unlock();
      this.keys.add(code);
      this.recomputeInputs();
    } else if (this.hasBoundKey('recenter', code) && this.mode === 'playing') {
      this.audio.playClick();
      this.refocusCamera();
    } else if (this.hasBoundKey('pause', code)) {
      if (this.mode === 'playing') this.pauseGame();
      else if (this.mode === 'paused' || this.mode === 'base' || this.mode === 'debug') this.resumeFromOverlay();
    } else if (code === 'F9' || code === 'Backquote') {
      if (this.mode === 'debug') this.resumeFromOverlay();
      else if (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'base') this.openDebugMenu();
    } else if (this.hasBoundKey('base', code) && this.mode === 'playing' && this.lander.landedPad?.isBase) {
      this.openBaseHangar();
    } else if (code === 'KeyT' && this.mode === 'playing' && this.runStats?.chassis?.stats?.padTeleport) {
      this.teleportToPad(this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? -1 : 1);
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
    this.gpInputs.left = false;
    this.gpInputs.right = false;
    this.gpInputs.boost = false;
    this.touchBoost = false;
    this.inputs.left = false;
    this.inputs.right = false;
    this.inputs.boost = false;
    this.cb.onInputsChange?.(this.inputs);
  }

  setGamepadBoost(on) {
    const b = Boolean(on);
    if (b === this.gpInputs.boost) return;
    this.gpInputs.boost = b;
    this.recomputeInputs();
  }

  setTouchBoost(on) {
    const b = Boolean(on);
    if (b === this.touchBoost) return;
    this.touchBoost = b;
    this.recomputeInputs();
  }

  setGamepadThrusters(left, right) {
    const l = Boolean(left);
    const r = Boolean(right);
    if (l === this.gpInputs.left && r === this.gpInputs.right) return;
    if ((l || r) && this.mode === 'playing' && this.camera.freeLook) {
      this.camera.freeLook = false;
      this.camera.snapTimer = 0.35;
      this.cb.onCameraStateChange?.(this);
    }
    this.gpInputs.left = l;
    this.gpInputs.right = r;
    this.recomputeInputs();
  }

  recomputeInputs() {
    let l = this.gpInputs.left;
    let r = this.gpInputs.right;
    for (const side of this.buttonPointers.values()) {
      if (side === 'left') l = true;
      if (side === 'right') r = true;
    }
    const keyLeft = this.isActionKeyHeld('steerLeft');
    const keyRight = this.isActionKeyHeld('steerRight');
    // Keyboard arrows/A-D steer nose left (fires right pod) and nose right (fires left pod)
    if (keyLeft) r = true;
    if (keyRight) l = true;
    if (this.isActionKeyHeld('thrustBoth')) {
      l = true;
      r = true;
    }
    this.inputs.left = l;
    this.inputs.right = r;
    this.inputs.boost = Boolean(this.gpInputs.boost || this.touchBoost || this.isActionKeyHeld('boost'));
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
      this.updateAtomicBlasts(dt);
      return;
    }

    this.updateLanderPhysics(dt);
    this.updateCargoRope(dt);
    this.updateWorldObjects(dt);
    this.updateWaterHaul(dt);
    this.updateRandomEvents(dt);
    this.updateThrillSeeker(dt);

    // Trigger HUD update immediately whenever Attach/Detach winch or airborne Parachute availability changes!
    const ws = this.getWinchState();
    const chuteKey = `${Boolean(this.runStats.perks?.parachute)}:${Boolean(this.lander.landedPad || this.lander.landedGround)}:${this.lander.chuteOpen}:${this.lander.chuteUsedThisFlight}`;
    const warpKey = this.runStats?.chassis?.stats?.padTeleport ? `${this.canPadTeleport().ready}` : '';
    const wKey = `${ws.mode}:${ws.obj ? ws.obj.id : ''}|${chuteKey}|${warpKey}`;
    if (wKey !== this._lastWinchKey) {
      this._lastWinchKey = wKey;
      this.cb.onHudUpdate(this);
    }
    this.updateAlienPods(dt);
    this.updateMeteorStorm(dt);
    this.updateSpecialMissions(dt);
    this.updatePropInteractions(dt);
    this.updateCollectibles(dt);
    this.updateCrystalHarvest(dt);
    this.updateYellowRain(dt);
    this.updateParticles(dt);
    this.updateAtomicBlasts(dt);
    this.updatePopups(dt);

    // Smooth keyboard zoom (Up/Down arrows by default)
    const kZoomIn = this.isActionKeyHeld('zoomIn') ? 1 : 0;
    const kZoomOut = this.isActionKeyHeld('zoomOut') ? 1 : 0;
    if (kZoomIn !== kZoomOut) {
      this.zoomCameraByFactor(Math.exp((kZoomIn - kZoomOut) * 1.45 * dt), null, null);
    }

    this.updateCamera(dt);

    // Track active delivery speed-bonus timer & live mission HUD timers (thermal core, altitude, meteor intercept)
    const needsLiveHud =
      this.activeMission &&
      !this.lander.crashed &&
      ((this.activeMission.pickedUp && this.activeMission.departedStartPad) ||
        (this.activeMission.type === 'thermal_core' && this.activeMission.thermalStarted) ||
        this.activeMission.type === 'satellite_launch' ||
        this.activeMission.type === 'meteor_intercept');
    if (needsLiveHud) {
      if (this.activeMission.pickedUp && this.activeMission.departedStartPad) {
        this.activeMission.flightTime = (this.activeMission.flightTime || 0) + dt;
      }
      this.hudTimerTick += dt;
      if (this.hudTimerTick >= 0.2) {
        this.hudTimerTick = 0;
        this.cb.onHudUpdate(this);
      }
    }

    // Periodic silent auto-save during flight so closing the app never loses progress
    this.autoSaveTimer += dt;
    if (this.autoSaveTimer >= 4.0) {
      this.autoSaveTimer = 0;
      this.saveRunAutoSave();
    }

    if (this.baseAutoOpenTimer > 0) {
      this.baseAutoOpenTimer -= dt;
      if (this.baseAutoOpenTimer <= 0 && this.lander.landedPad?.isBase && !this.activeMission) {
        this.openBaseHangar();
      }
    }
  }

  // Unified O(1) water check: infinite ocean coastlines OR any algorithmic pond / tapered stream cell!
  getWaterAt(x, y) {
    if (!this.world) return null;
    const shorePx = (this.world.shorelineDist || 30) * TILE_SIZE;
    if ((x < shorePx || x > this.world.widthPx - shorePx) && y >= this.world.seaLevelPx) {
      return { surfaceY: this.world.seaLevelPx, isOcean: true, isPond: true };
    }
    if (this.world.getWater) {
      const tx = Math.floor(x / TILE_SIZE);
      const ty = Math.floor(y / TILE_SIZE);
      const w = this.world.getWater(tx, ty);
      if (w === 9) {
        let topTy = ty;
        while (topTy > 0 && this.world.getWater(tx, topTy - 1) === 9) topTy--;
        return { surfaceY: topTy * TILE_SIZE + 1.5, isOcean: false, isPond: true };
      }
      if (w >= 1 && w <= 7) {
        const surfY = (ty + 1) * TILE_SIZE - (w / 7) * 0.78 * TILE_SIZE;
        if (y >= surfY) {
          return { surfaceY: surfY, isOcean: false, isPond: false };
        }
      }
    }
    return null;
  }

  updateLanderPhysics(dt) {
    const l = this.lander;
    if (l.crashed) {
      this.audio.updateThruster(0);
      return;
    }

    if (l.hurtTimer > 0) l.hurtTimer = Math.max(0, l.hurtTimer - dt);
    if (l.healLock > 0) l.healLock = Math.max(0, l.healLock - dt);
    if (l.empTimer > 0) l.empTimer = Math.max(0, l.empTimer - dt);

    const ch = this.runStats.chassis.stats;
    const empDown = l.empTimer > 0;
    const left = !empDown && this.inputs.left && l.fuel > 0;
    const right = !empDown && this.inputs.right && l.fuel > 0;
    const both = left && right;
    const anyThrust = left || right;

    // Compute cargo mass multiplier from attached winch object OR internal water/ore tank!
    let cargoMass = this.attachedObj && !this.attachedObj.destroyed
      ? (this.attachedObj.mass || 0.25) * this.runStats.cargoMassMult
      : 0;
    const mAct = this.activeMission;
    if (mAct) {
      if (mAct.type === 'water_haul' && mAct.pickedUp) {
        cargoMass += (mAct.mass || 0.45) * this.runStats.cargoMassMult;
      }
    }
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
      if (l.landedPad.isBase && !(l.healLock > 0) && l.hull < l.maxHull) {
        l.hull = Math.min(l.maxHull, l.hull + 65 * dt);
      }

      if (anyThrust) {
        // Start delivery speed timer the instant the lander lifts off from its start pad!
        const departedPadId = l.landedPad.id;
        if (
          this.activeMission &&
          this.activeMission.pickedUp &&
          !this.activeMission.departedStartPad &&
          departedPadId === this.activeMission.fromPadId
        ) {
          this.activeMission.departedStartPad = true;
          this.activeMission.flightTime = 0;
          this.hudTimerTick = 0;
        }
        // Liftoff!
        l.landedPad = null;
        l.landedGround = false;
        l.y -= 2;
        l.vy = -18;
        this.baseAutoOpenTimer = 0;
        this.cb.onHudUpdate(this);
      } else {
        this.audio.updateThruster(0);
        return;
      }
    } else if (l.landedGround) {
      // Resting safely on natural ground (no refuel, no hull repair!)
      l.vx = 0;
      l.vy = 0;
      l.angVel = 0;
      l.angle *= 0.8;
      l.leftFlame = 0;
      l.rightFlame = 0;

      if (l.fuel <= 0) {
        this.audio.updateThruster(0);
        this.strandedTimer += dt;
        const water = this.getWaterAt(l.x, l.y + 4);
        if (this.strandedTimer > (water ? 1.8 : 2.2)) {
          this.triggerGameOver(water?.isOcean ? 'OUT OF FUEL — LOST AT SEA' : water ? 'OUT OF FUEL — SUBMERGED' : 'OUT OF FUEL — STRANDED');
        }
        return;
      }

      if (anyThrust) {
        l.landedGround = false;
        l.y -= 2;
        l.vy = -18;
        this.cb.onHudUpdate(this);
      } else {
        this.audio.updateThruster(0);
        return;
      }
    }

    // Classic 360° Dual-Thruster Physics:
    // Left pod fires -> rotates CW; Right pod fires -> rotates CCW; Both -> full thrust along heading
    const gyro = Math.max(0.45, 1 + this.runStats.gyroBonus);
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

    // Apply thrust force + burn fuel + spawn exhaust particles (plus twin side boosters if attached!)
    if (l.boosterActive && !l.landedPad && !l.landedGround) {
      const mSat = this.activeMission;
      const altM = this.getAltitudeMeters();
      const boostPower = thrustPower * 1.55;
      const sin = Math.sin(l.angle);
      const cos = Math.cos(l.angle);
      l.vx += sin * boostPower * dt;
      l.vy += -cos * boostPower * dt;
      if (Math.random() < 0.9) {
        for (const sx of [-8.8, 8.8]) {
          const nx = l.x + sx * cos - 8 * sin;
          const ny = l.y + sx * sin + 8 * cos;
          this.particles.push({
            x: nx,
            y: ny,
            vx: l.vx * 0.2 - sin * 44 + (Math.random() - 0.5) * 12,
            vy: l.vy * 0.2 + cos * 44 + (Math.random() - 0.5) * 12,
            life: 0.26 + Math.random() * 0.18,
            maxLife: 0.44,
            size: 1.9,
            color: Math.random() < 0.5 ? '#ff9d3b' : '#ffcf54'
          });
        }
      }
      if (mSat && mSat.type === 'satellite_launch' && altM >= mSat.boosterDetachAltM) {
        l.boosterActive = false;
        mSat.boosterDetached = true;
        this.audio.playClick();
        this.spawnSparkBurst(l.x - 9 * cos, l.y - 9 * sin, '#ffcf54', 10);
        this.spawnSparkBurst(l.x + 9 * cos, l.y + 9 * sin, '#ffcf54', 10);
        this.addPopup(l.x, l.y - 18, 'SRB SEPARATION!', '#00f5ff');
        this.cb.onToast(`SIDE BOOSTERS DETACHED! CLIMB TO ${mSat.goalAltM}M & PRESS DETACH`, false);
        this.cb.onHudUpdate(this);
      }
    }

    if (thrustMag > 0) {
      const boosting = Boolean(this.runStats.perks?.afterburner && this.inputs.boost && l.fuel > 0 && !(l.empTimer > 0));
      l.boosting = boosting;
      const boostThrustMult = boosting ? 2.0 : 1.0;
      const boostBurnMult = boosting ? 1.5 : 1.0;
      if (boosting) {
        l.leftFlame *= 1.45;
        l.rightFlame *= 1.45;
      }
      const ax = Math.sin(l.angle) * thrustPower * thrustMag * boostThrustMult;
      const ay = -Math.cos(l.angle) * thrustPower * thrustMag * boostThrustMult;
      l.vx += ax * dt;
      l.vy += ay * dt;

      let burnFactor = both ? 1.0 : 0.62;
      if (!both && this.runStats.perks.ecoSingle) burnFactor *= 0.78;
      burnFactor *= boostBurnMult;
      if (this.debugInfiniteFuel) {
        l.fuel = l.maxFuel;
      } else {
        l.fuel = Math.max(0, l.fuel - ch.fuelBurn * this.runStats.burnMult * burnFactor * dt);
      }

      this.spawnThrusterParticles(l, thrustMag * (boosting ? 1.5 : 1.0), boosting);

      // Low-altitude thruster wash kicks up surface dust poofs!
      if (!l.landedPad && !l.landedGround && !l.inWater && this.world) {
        const txBase = Math.floor(l.x / TILE_SIZE);
        const startTy = Math.floor((l.y + 6) / TILE_SIZE);
        for (let dy = 0; dy <= 3; dy++) {
          const ty = startTy + dy;
          const tile = this.world.getTile(txBase, ty);
          if (tile !== TILE.AIR) {
            const groundY = ty * TILE_SIZE;
            const clearance = groundY - (l.y + 6);
            if (clearance >= 0 && clearance < 26 && Math.random() < (0.55 - clearance * 0.014) * thrustMag) {
              const dir = Math.random() < 0.5 ? -1 : 1;
              const dustCol = tile === TILE.SAND ? '#e3b587' : '#c7d5e2';
              this.particles.push({
                x: l.x + dir * (2 + Math.random() * 5),
                y: groundY - 1.5,
                vx: dir * (20 + Math.random() * 28),
                vy: -(4 + Math.random() * 10),
                life: 0.28 + Math.random() * 0.22,
                maxLife: 0.5,
                size: 1.8 + Math.random() * 1.1,
                color: dustCol
              });
            }
            break;
          }
        }
      }
    } else {
      l.boosting = false;
    }

    // Damaged hull sparks/smoke wisps when hull is below 45%
    const hullFrac = l.hull / Math.max(1, l.maxHull);
    if (hullFrac < 0.45 && Math.random() < (0.45 - hullFrac) * 0.55) {
      this.particles.push({
        x: l.x + (Math.random() - 0.5) * 9,
        y: l.y + (Math.random() - 0.5) * 6,
        vx: l.vx * 0.2 + (Math.random() - 0.5) * 18,
        vy: l.vy * 0.2 - 8 - Math.random() * 14,
        life: 0.26 + Math.random() * 0.22,
        maxLife: 0.48,
        size: Math.random() < 0.4 ? 1.5 : 1.1,
        color: Math.random() < 0.45 ? '#ff9d3b' : '#52406e'
      });
    }

    this.audio.updateThruster(thrustMag);

    // Check if submerged in the infinite ocean OR any inland/cave pond!
    const waterHit = this.getWaterAt(l.x, l.y + 4);
    const submerged = Boolean(waterHit);
    const waterSurfaceY = waterHit ? waterHit.surfaceY : this.world.seaLevelPx;

    if (submerged && !l.inWater) {
      // Splashing into water! Gentle entry slips smoothly below the waves; hard belly-flop takes splash damage (Spectral phases right through!)
      this.spawnSparkBurst(l.x, waterSurfaceY, '#00f5ff', 10);
      if (!ch.phaseGhost) {
        if (l.vy > l.safeLandingSpeed * 1.15) {
          this.applyImpactDamage(l.vy * 0.85, 0);
        }
        l.vy *= 0.55;
        l.vx *= 0.72;
      }
    } else if (!submerged && l.inWater) {
      // Breaching back up out of the water!
      this.spawnSparkBurst(l.x, l.lastWaterY || this.world.seaLevelPx, '#7dffdf', 8);
    }
    l.inWater = submerged;
    if (submerged) l.lastWaterY = waterSurfaceY;

    // Noticeable downward current + cyan mist spray when flying through a cascading waterfall (Spectral phases right through!)
    if (!ch.phaseGhost && this.world.waterfalls) {
      for (const wf of this.world.waterfalls) {
        if (
          Math.abs(l.x - wf.x) < wf.width * 0.5 + 5.5 &&
          l.y >= wf.topY - 2 &&
          l.y <= wf.bottomY + 2
        ) {
          l.vy += (118 / totalMass) * dt;
          if (Math.random() < 0.65) {
            this.particles.push({
              x: l.x + (Math.random() - 0.5) * 11,
              y: l.y + (Math.random() - 0.5) * 6,
              vx: l.vx * 0.25 + (Math.random() - 0.5) * 28,
              vy: 18 + Math.random() * 24,
              life: 0.35 + Math.random() * 0.25,
              maxLife: 0.6,
              size: 1.2,
              color: Math.random() < 0.6 ? '#7df9ff' : '#ffffff'
            });
          }
          break;
        }
      }
    }

    // Lunar Gravity (goes to 0 during a Zero-G Gravity Storm; halved for MK-4 Stingray when unladen; partially offset by buoyancy underwater)
    let curGravity = this.isZeroGravity() ? 0 : GRAVITY;
    if (ch.unladenGravityMult && cargoMass <= 0) {
      curGravity *= ch.unladenGravityMult;
    }
    l.vy += (submerged ? curGravity * 0.62 : curGravity) * dt;

    // Gentle Surface Wind in lower atmosphere (fades out cleanly as you ascend into space; none underwater!)
    if (!submerged && l.y < 48 * TILE_SIZE && l.y > -260) {
      const atmoFactor = l.y >= 40 ? 1 : Math.max(0, (l.y + 260) / 300);
      l.vx += (this.world.surfaceWind / totalMass) * 0.42 * atmoFactor * dt;

      // Dust Storm gale pushes the lander left or right when flying outside the caves!
      if (this.activeEvent?.type === 'dust_storm' && (this.activeEvent.intensity || 0) > 0.02) {
        const ltx = Math.max(0, Math.min(this.world.cols - 1, Math.floor(l.x / TILE_SIZE)));
        const surfPx = (this.world.surfaceY?.[ltx] ?? 48) * TILE_SIZE;
        if (l.y <= surfPx + 8) {
          const dustPush = this.activeEvent.dir * 42 * this.activeEvent.intensity;
          l.vx += (dustPush / totalMass) * atmoFactor * dt;
        }
      }
    }

    // Fluid drag: mild atmospheric drag in air, heavy viscous friction underwater (Spectral has no water drag!), strong drag when parachute open!
    if (submerged && !ch.phaseGhost) {
      if (l.chuteOpen) l.chuteOpen = false;
      l.vx *= Math.pow(0.08, dt);
      l.vy *= Math.pow(0.14, dt);
      l.angVel *= Math.pow(0.28, dt);
      if (Math.random() < (thrustMag > 0 ? 0.55 : 0.14)) {
        this.particles.push({
          x: l.x + (Math.random() - 0.5) * 10,
          y: l.y + 2,
          vx: (Math.random() - 0.5) * 8,
          vy: -(14 + Math.random() * 14),
          life: 0.45 + Math.random() * 0.35,
          maxLife: 0.8,
          size: 1.1,
          color: '#7df9ff'
        });
      }
    } else {
      const drag = Math.pow(0.76, dt);
      l.vx *= drag;
      l.vy *= Math.pow(0.92, dt);

      // Deployed drogue parachute: slows descent & horizontal drift and gently uprights the lander
      if (l.chuteOpen && !l.landedPad && !l.landedGround && !this.isZeroGravity()) {
        l.vx *= Math.pow(0.32, dt);
        if (l.vy > 22) {
          l.vy += (26 - l.vy) * Math.min(1, 3.8 * dt);
        }
        l.angle += (0 - l.angle) * Math.min(1, 3.2 * dt);
        l.angVel *= Math.pow(0.15, dt);
      }
    }

    // Speed clamp
    const maxSpd = submerged && !ch.phaseGhost ? 95 : 280;
    const spd = Math.hypot(l.vx, l.vy);
    if (spd > maxSpd) {
      l.vx = (l.vx / spd) * maxSpd;
      l.vy = (l.vy / spd) * maxSpd;
    }

    // High-speed atmospheric reentry plasma glow, embers & thermal hull drain!
    const reentryThresh = 184 * (ch.reentryThresholdMult || 1.0);
    const atmoDensity = l.y < -360 ? 0 : l.y > -60 ? 1 : (l.y + 360) / 300;
    const targetReentry = !submerged && !l.landedPad && !l.landedGround && spd > reentryThresh
      ? Math.min(1, (spd - reentryThresh) / 76) * atmoDensity
      : 0;
    this.reentryIntensity += (targetReentry - this.reentryIntensity) * Math.min(1, 10 * dt);

    if (this.reentryIntensity > 0.08 && !this.debugInfiniteHealth) {
      const heatMult = this.runStats.heatShieldMult ?? 1.0;
      l.hull = Math.max(0, l.hull - this.reentryIntensity * 18 * heatMult * dt);
      if (l.hull <= 0) {
        this.triggerGameOver('BURNED UP ON REENTRY!');
        return;
      }
    }

    if (this.reentryIntensity > 0.16 && spd > 1) {
      const vxN = l.vx / spd;
      const vyN = l.vy / spd;
      const perpX = -vyN;
      const perpY = vxN;
      const emitCount = this.reentryIntensity > 0.55 ? 2 : 1;
      for (let i = 0; i < emitCount; i++) {
        if (Math.random() > 0.45 + this.reentryIntensity * 0.5) continue;
        const side = (Math.random() - 0.5) * 12;
        this.particles.push({
          x: l.x + vxN * 5 + perpX * side,
          y: l.y + vyN * 5 + perpY * side,
          vx: -vxN * (45 + Math.random() * 55) + perpX * (side * 3.2),
          vy: -vyN * (45 + Math.random() * 55) + perpY * (side * 3.2),
          life: 0.14 + Math.random() * 0.16,
          maxLife: 0.30,
          size: 1.1 + this.reentryIntensity * 0.9,
          color: Math.random() < 0.32 ? '#fff799' : Math.random() < 0.72 ? '#ff9d3b' : '#ff2e97'
        });
      }
    }

    // Integrate & resolve world/tile collisions in sub-steps for rock-solid precision
    const subSteps = 2;
    for (let s = 0; s < subSteps; s++) {
      l.x += (l.vx * dt) / subSteps;
      l.y += (l.vy * dt) / subSteps;

      if (this.resolveTerrainCollision(l)) break;
    }

    // Check stranded with 0 fuel (sinking in ocean/pond OR stopped/slow off-pad)
    if (l.fuel <= 0 && !l.landedPad && (submerged || Math.hypot(l.vx, l.vy) < 12)) {
      this.strandedTimer += dt;
      if (submerged && this.strandedTimer > 2.0) {
        this.triggerGameOver(waterHit?.isOcean ? 'OUT OF FUEL — LOST AT SEA' : 'OUT OF FUEL — SUBMERGED');
      } else if (this.strandedTimer > 2.2) {
        this.triggerGameOver('OUT OF FUEL — STRANDED');
      }
    } else {
      this.strandedTimer = 0;
    }
  }

  // Rigid-body center-of-mass torque when landing/contacting at an angle
  // Low center of mass (H = 2.6 vs W = 9.2) gives a wide ~74° self-righting stance onto the legs!
  applyContactTorque(l, nx, ny, impactSpeed) {
    const isTurning = Boolean(this.inputs.left) !== Boolean(this.inputs.right) && l.fuel > 0 && !(l.empTimer > 0);
    // Smoothly settle when nearly upright or resting upside down (unless player is actively rolling)
    const distFromInverted = Math.abs(Math.abs(l.angle) - Math.PI);
    if (
      !isTurning &&
      ((Math.abs(l.angle) < 0.06 && Math.abs(l.angVel) < 0.5) ||
        (distFromInverted < 0.14 && Math.abs(l.angVel) < 0.7 && impactSpeed < 14))
    ) {
      l.angVel *= 0.45;
      return;
    }

    const cos = Math.cos(l.angle);
    const sin = Math.sin(l.angle);
    // 4-point hull: two footpads (W=9.2, H=2.6) + two top dome shoulders (±4.5, -7.2)
    const pts = [
      [-9.2, 2.6],
      [9.2, 2.6],
      [-4.5, -7.2],
      [4.5, -7.2],
    ];
    let cx = 0;
    let cy = 0;
    let maxDepth = -Infinity;
    for (const [px, py] of pts) {
      const wx = px * cos - py * sin;
      const wy = px * sin + py * cos;
      const depth = -(wx * nx + wy * ny);
      if (depth > maxDepth) {
        maxDepth = depth;
        cx = wx;
        cy = wy;
      }
    }

    // Torque tau = r x F = cx * ny - cy * nx (normal impulse) + damped tangential friction
    const normalImpulse = Math.min(55, Math.max(0, impactSpeed));
    const torqueScale = isTurning && cos < 0.1 ? 0.2 : 1.0;
    const normalTorque = (cx * ny - cy * nx) * normalImpulse * 0.022 * torqueScale;
    const tx = -ny;
    const ty = nx;
    const tangVel = l.vx * tx + l.vy * ty;
    const frictionTorque = -(cx * ty - cy * tx) * tangVel * 0.01;

    l.angVel = Math.max(-4.2, Math.min(4.2, l.angVel * (isTurning ? 0.92 : 0.72) + normalTorque + frictionTorque));
  }

  resolveTerrainCollision(l) {
    // 0. Check Cast Away offshore island landing surface
    if (this.castawayIsland) {
      const isl = this.castawayIsland;
      const footY = l.y + 8;
      if (
        l.x >= isl.x - isl.halfW &&
        l.x <= isl.x + isl.halfW &&
        footY >= isl.y - 1 &&
        footY <= isl.y + 9 &&
        l.vy > 0
      ) {
        const impactSpeed = Math.hypot(l.vx, l.vy);
        if (impactSpeed <= l.safeLandingSpeed && Math.abs(l.angle) <= l.safeLandingAngle) {
          l.y = isl.y - 8;
          l.vx = 0;
          l.vy = 0;
          l.angle = 0;
          l.angVel = 0;
          l.landedGround = true;
          this.audio.playLanding();
          this.spawnLandingDust(l.x, isl.y);
          return true;
        }
      }
    }

    // 1. Check gentle Landing Pad touchdown first!
    // Pads are thin platforms: only a fast DOWNWARD hit is lethal. Skimming sideways across
    // one (or brushing its side) must never count as slamming into rock.
    for (const pad of this.world.pads) {
      const footY = l.y + 8;
      if (
        l.x >= pad.leftPx - 2 &&
        l.x <= pad.rightPx + 2 &&
        footY >= pad.y - 1 &&
        footY <= pad.y + 9 &&
        l.vy > 0
      ) {
        const impactSpeed = Math.hypot(l.vx, l.vy);
        const verticalImpact = Math.max(0, l.vy);
        const angleOk = Math.abs(l.angle) <= l.safeLandingAngle;
        if (impactSpeed <= l.safeLandingSpeed && angleOk) {
          this.onSafePadLanding(pad, impactSpeed);
          return true;
        } else if (verticalImpact > l.safeLandingSpeed * 1.45 && !this.debugInfiniteHealth && !this.runStats.chassis.stats.phaseGhost) {
          // Red FAST! warning speed straight down onto the pad -> INSTA-KILL!
          l.hull = 0;
          this.spawnSparkBurst(l.x, l.y, '#ff3864', 24);
          this.triggerGameOver('HIGH-VELOCITY IMPACT');
          this.cb.onHudUpdate(this);
          return true;
        } else {
          // Hard landing (yellow) or bad angle: apply center-of-mass rotation torque & damped bounce
          const isTurning = Boolean(this.inputs.left) !== Boolean(this.inputs.right) && l.fuel > 0 && !(l.empTimer > 0);
          this.applyContactTorque(l, 0, -1, verticalImpact);
          l.y = pad.y - 8.05;
          l.vy = isTurning && Math.cos(l.angle) < 0.1 ? -14 : (verticalImpact > 8 ? -Math.min(40, verticalImpact * 0.35) : 0);
          l.vx *= 0.72;
          if (verticalImpact > 22) {
            this.applyImpactDamage(verticalImpact, !angleOk ? 8 : 0);
          }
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
        // PAD tiles are a thin platform already handled by the pad-surface check above.
        // Treating them as rock made their edges invisible walls that could insta-kill.
        if (t === TILE.AIR || t === TILE.PAD) continue;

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
      const normalImpact = Math.max(0, -dot);

      // RED FAST! warning speed on terrain collision -> INSTA-KILL (God mode / Spectral bounce instead of dying)
      if (impactSpeed > l.safeLandingSpeed * 1.45 && !this.debugInfiniteHealth && !this.runStats.chassis.stats.phaseGhost) {
        l.hull = 0;
        this.spawnSparkBurst(l.x, l.y, '#ff3864', 26);
        this.spawnSparkBurst(l.x, l.y, '#ffcf54', 18);
        this.triggerGameOver('HIGH-VELOCITY IMPACT');
        this.cb.onHudUpdate(this);
        return true;
      }

      // Safe gentle touchdown on natural ground (top-facing terrain, safe speed & angle -> land without refuel/heal!)
      const angleOk = Math.abs(l.angle) <= l.safeLandingAngle;
      if (uy < -0.65 && l.vy >= -6 && impactSpeed <= l.safeLandingSpeed && angleOk) {
        const centerTx = Math.floor(l.x / TILE_SIZE);
        let groundTy = Math.floor((l.y + 8.5) / TILE_SIZE);
        // Find exact solid tile top right beneath the lander
        for (let ty = Math.max(0, groundTy - 1); ty <= groundTy + 1; ty++) {
          if (
            this.world.getTile(centerTx, ty) !== TILE.AIR ||
            this.world.getTile(Math.floor((l.x - 4) / TILE_SIZE), ty) !== TILE.AIR ||
            this.world.getTile(Math.floor((l.x + 4) / TILE_SIZE), ty) !== TILE.AIR
          ) {
            groundTy = ty;
            break;
          }
        }
        const groundY = groundTy * TILE_SIZE;
        l.y = groundY - 8;
        l.vx = 0;
        l.vy = 0;
        l.angle = 0;
        l.angVel = 0;
        l.landedGround = true;
        if (l.chuteOpen || l.chuteUsedThisFlight) {
          l.chuteOpen = false;
          l.chuteUsedThisFlight = false;
        }
        this.audio.playLanding();
        this.spawnLandingDust(l.x, groundY);
        this.saveRunAutoSave();
        this.cb.onHudUpdate(this);
        return true;
      }

      // Carrying volatile dynamite? ANY non-landing terrain collision detonates it!
      if (this.activeMission && this.activeMission.explosive && this.activeMission.pickedUp) {
        this.detonateDynamite();
        return true;
      }

      // Apply center-of-mass contact torque so angled impacts naturally rotate/right/tip the lander
      const isTurning = Boolean(this.inputs.left) !== Boolean(this.inputs.right) && l.fuel > 0 && !(l.empTimer > 0);
      this.applyContactTorque(l, ux, uy, normalImpact);

      if (dot < 0) {
        const bounce = normalImpact > 22 ? 0.38 : 0.08;
        l.vx = (l.vx - (1 + bounce) * dot * ux) * 0.72;
        l.vy = (l.vy - (1 + bounce) * dot * uy) * 0.72;
      }
      if (isTurning && uy < -0.5 && Math.cos(l.angle) < 0.1 && l.vy > -12) {
        l.vy = -12;
      }

      // YELLOW FAST! warning speed -> damage scaled to velocity vector (normal impact + speed)
      if (impactSpeed > l.safeLandingSpeed) {
        const vectorMag = normalImpact * 0.75 + impactSpeed * 0.25;
        this.applyImpactDamage(vectorMag, 0);
      } else if (impactSpeed > 26 && normalImpact > 18) {
        // Minor scrape bump below yellow threshold
        this.applyImpactDamage(normalImpact * 0.5, 0);
      } else if (normalImpact > 10) {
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
    if (l.chuteOpen || l.chuteUsedThisFlight) {
      l.chuteOpen = false;
      l.chuteUsedThisFlight = false;
    }

    this.audio.playLanding();
    this.spawnLandingDust(l.x, pad.y);

    // Notify player when refilling fuel (any pad) or hull (Base only)
    if (pad.isBase && l.hull < l.maxHull - 1) {
      this.addPopup(l.x, l.y - 26, 'HULL + FUEL REFILL', '#5be85e');
    } else if (l.fuel < l.maxFuel - 3) {
      this.addPopup(l.x, l.y - 26, 'REFUELING...', '#ffca4f');
    }

    const m = this.activeMission;
    const att = this.attachedObj;

    // Check if lander is carrying internal water cargo or finished meteor intercept at Base!
    if (m && m.type === 'water_haul' && m.pickedUp && pad.id === m.toPadId) {
      this.completeActiveMission(pad, impactSpeed);
    } else if (m && m.type === 'meteor_intercept' && pad.isBase && (m.meteorsDestroyed + m.baseHits >= m.totalMeteors)) {
      m.reward = Math.max(0, Math.round(80 * (1 - (m.baseHits || 0) / (m.totalMeteors || 5))));
      this.completeActiveMission(pad, impactSpeed);
    }

    if (att && !att.destroyed) {
      if (att.kind === 'relic_crate' && pad.isBase) {
        att.destroyed = true;
        att.attached = false;
        this.attachedObj = null;
        this.cargoBody.active = false;
        this.clearInputs();
        this.audio.updateThruster(0);
        this.audio.playDelivery();
        this.mode = 'crate';
        this.baseAutoOpenTimer = 0;
        this.saveRunAutoSave();
        this.cb.onOverlayChange('crate');
        this.cb.onHudUpdate(this);
        return;
      }

      if (att.kind === 'mission_cargo' && m && att.missionId === m.id && pad.id === m.toPadId) {
        const srcPadId = att.sourcePadId;
        att.destroyed = true;
        att.attached = false;
        this.attachedObj = null;
        this.cargoBody.active = false;

        if (m.type === 'ore_mine') {
          m.oresDelivered = (m.oresDelivered || 0) + 1;
          m.pickedUp = false;
          const cratePay = Math.round(20 * this.runStats.payoutMult);
          this.runStats.credits += cratePay;
          this.runStats.totalEarned += cratePay;
          this.audio.playDelivery();
          this.spawnSparkBurst(l.x, l.y - 4, m.oreColor || '#ffcf54', 16);
          this.addPopup(l.x, l.y - 20, `+${cratePay} ₵ (${m.oresDelivered}/${m.oreCount || 3})`, '#ffca4f');

          if (m.oresDelivered >= (m.oreCount || 3)) {
            m.completed = true;
            this.activeMission = null;
            this.oreNodes = [];
            this.runStats.deliveriesCompleted++;
            this.runStats.sectorDeliveries++;
            this.meta.totalDeliveries++;
            this.cb.onSaveMeta();
            this.rollOfferedContracts(3);
            this.syncMusicState();
            const msg = this.runStats.sectorDeliveries >= this.runStats.sectorQuota
              ? `ALL ${m.oreType || 'ORE'} DELIVERED! QUOTA MET — ASCEND AT BASE!`
              : `ALL ${m.oreType || 'ORE'} DELIVERED! (${this.runStats.sectorQuota - this.runStats.sectorDeliveries} FOR QUOTA)`;
            this.cb.onToast(msg, false);
          } else {
            this.cb.onToast(`${m.oreType || 'ORE'} CRATE ${m.oresDelivered}/${m.oreCount || 3} DELIVERED (+${cratePay} ₵)!`, false);
          }
        } else if (m.type === 'multi_pickup') {
          m.deliveredPadIds = Array.isArray(m.deliveredPadIds) ? m.deliveredPadIds : [];
          if (srcPadId && !m.deliveredPadIds.includes(srcPadId)) {
            m.deliveredPadIds.push(srcPadId);
          }
          m.collectedPadIds = [...m.deliveredPadIds];
          m.pickedUp = false;
          const got = m.deliveredPadIds.length;
          const total = (m.sourcePadIds || []).length || 3;
          if (got >= total) {
            this.completeActiveMission(pad, impactSpeed);
          } else {
            this.audio.playDelivery();
            this.spawnSparkBurst(l.x, l.y - 4, '#00ffaa', 14);
            this.addPopup(l.x, l.y - 18, `DELIVERED ${got}/${total}!`, '#00ffaa');
            const leftNames = m.sourcePadIds
              .map((id, idx) => (m.deliveredPadIds.includes(id) ? null : m.sourcePadNames[idx]))
              .filter(Boolean)
              .join(', ');
            this.cb.onToast(`CRATE ${got}/${total} DELIVERED! NEXT PICKUP: ${leftNames}`, false);
          }
        } else {
          this.completeActiveMission(pad, impactSpeed);
        }
      }
    }

    // If landed at Home Base with no active mission, open Command/Workshop shortly!
    if (pad.isBase && !this.activeMission) {
      this.baseAutoOpenTimer = 0.65;
    }

    this.saveRunAutoSave();
    this.cb.onHudUpdate(this);
  }

  completeActiveMission(destPad = null, impactSpeed = 0) {
    const m = this.activeMission;
    if (!m) return;
    const l = this.lander;
    m.completed = true;
    this.activeMission = null;
    this.oreNodes = [];
    this.castawayIsland = null;
    l.boosterActive = false;
    this.cargoBody.active = Boolean(this.attachedObj && !this.attachedObj.destroyed);
    this.syncMusicState();

    // Rotate 3 fresh random mission options at Base every time a mission is completed!
    this.rollOfferedContracts(3);

    const softBonus = destPad && impactSpeed < l.safeLandingSpeed * 0.55 ? 4 : 0;
    const fragileMult = m.fragile ? (0.4 + 0.6 * (m.integrity / 100)) : 1.0;

    // Distance-Scaled Speed Bonus (for pad deliveries)
    let speedBonus = 0;
    const flightTime = Math.max(0.5, m.flightTime || 0);
    if (destPad && m.type !== 'invasion') {
      const fromPad = this.world.pads.find((p) => p.id === m.fromPadId);
      const rawDistM = fromPad ? Math.hypot(destPad.x - fromPad.x, destPad.y - fromPad.y) / 8 : 80;
      const effectiveDistM = rawDistM * (destPad.isCave || fromPad?.isCave ? 1.25 : 1.0);
      const parTime = Math.max(9, effectiveDistM / 5.0 + 5.5);
      const speedRatio = m.departedStartPad
        ? Math.max(0, Math.min(1, (parTime - flightTime) / (parTime * 0.75)))
        : 0;
      const maxSpeedBonus = Math.round(2 + effectiveDistM * 0.08);
      speedBonus = Math.round(maxSpeedBonus * speedRatio);
    }

    const stuntBonus = m.type === 'thrill_seeker' ? Math.round(m.stuntBonus || 0) : 0;
    const payout = Math.round((m.reward * fragileMult + softBonus + speedBonus + stuntBonus) * this.runStats.payoutMult);
    const scaledSpeedBonus = Math.round(speedBonus * this.runStats.payoutMult);
    const scaledStuntBonus = Math.round(stuntBonus * this.runStats.payoutMult);

    this.runStats.credits += payout;
    this.runStats.totalEarned += payout;
    const bonusCrystals = m.crystalReward || 0;
    if (bonusCrystals > 0) {
      this.runStats.crystals += bonusCrystals;
      this.runStats.crystalsCollected += bonusCrystals;
    }
    this.runStats.deliveriesCompleted++;
    this.runStats.sectorDeliveries++;
    this.meta.totalDeliveries++;
    this.cb.onSaveMeta();

    this.audio.playDelivery();
    this.addPopup(l.x, l.y - 18, `+${payout} ₵`, '#ffca4f');
    let popupOffsetY = 28;
    if (bonusCrystals > 0) {
      this.addPopup(l.x, l.y - popupOffsetY, `+${bonusCrystals} ◆ CRYSTALS!`, '#00f5ff');
      popupOffsetY += 10;
    }
    if (scaledStuntBonus > 0) {
      this.addPopup(l.x, l.y - popupOffsetY, `STUNT BONUS +${scaledStuntBonus} ₵!`, '#ff59a3');
      popupOffsetY += 10;
    }
    if (scaledSpeedBonus > 0) {
      this.addPopup(l.x, l.y - popupOffsetY, `SPEED +${scaledSpeedBonus} ₵ (${flightTime.toFixed(1)}s)`, '#00f5ff');
      popupOffsetY += 10;
    }
    if (softBonus > 0) {
      this.addPopup(l.x, l.y - popupOffsetY, 'BUTTER LANDING!', '#5be85e');
    }
    this.spawnSparkBurst(l.x, l.y - 4, '#5be85e', 16);

    const extraMsg = scaledStuntBonus > 0
      ? ` · STUNTS +${scaledStuntBonus} ₵!`
      : scaledSpeedBonus > 0
        ? ` · SPEED +${scaledSpeedBonus} ₵!`
        : '';
    const doneLabel = m.type === 'invasion'
      ? 'INVASION REPELLED!'
      : m.type === 'tentacles'
        ? 'PAD INFESTATION CLEARED!'
        : 'MISSION COMPLETE!';
    if (this.runStats.sectorDeliveries >= this.runStats.sectorQuota) {
      this.cb.onToast(`${doneLabel}${extraMsg} QUOTA MET — RETURN TO BASE TO ASCEND!`, false);
    } else {
      const leftCount = this.runStats.sectorQuota - this.runStats.sectorDeliveries;
      this.cb.onToast(`${doneLabel}${extraMsg} (+${payout} ₵ · ${leftCount} FOR QUOTA)`, false);
    }
    this.saveRunAutoSave();
    this.cb.onHudUpdate(this);
  }

  isCarryingWarhead() {
    if (this.attachedObj && !this.attachedObj.destroyed && this.attachedObj.cargoStyle === 'crashed_warhead') {
      return true;
    }
    return Boolean(
      this.activeMission &&
      this.activeMission.cargoStyle === 'crashed_warhead' &&
      this.activeMission.pickedUp
    );
  }

  detonateDynamite() {
    const l = this.lander;
    if (l.crashed || this.runStats.chassis.stats.phaseGhost) return;
    const isWarhead = this.isCarryingWarhead();
    if (this.debugInfiniteHealth) {
      this.addPopup(l.x, l.y - 18, isWarhead ? 'WARHEAD SHIELDED (GOD)' : 'DYNAMITE SHIELDED (GOD)', '#ffcf54');
      return;
    }
    l.hull = 0;
    if (isWarhead) {
      if (this.attachedObj) {
        this.attachedObj.destroyed = true;
        this.attachedObj = null;
      }
      this.spawnAtomicBlast(l.x, l.y);
      this.addPopup(l.x, l.y - 24, '☢ WARHEAD DETONATED!', '#fff066');
      this.triggerGameOver('OBLITERATED BY ATOMIC WARHEAD', 2400, { atomicTriggered: true });
    } else {
      this.shake = 14;
      this.spawnSparkBurst(l.x, l.y, '#fff799', 26);
      this.spawnSparkBurst(l.x, l.y, '#ff9d3b', 28);
      this.spawnSparkBurst(l.x, l.y, '#ff2e97', 24);
      this.addPopup(l.x, l.y - 20, 'BOOM! DYNAMITE DETONATED!', '#ff3864');
      this.triggerGameOver('DYNAMITE DETONATED ON IMPACT');
    }
    this.cb.onHudUpdate(this);
  }

  // True when nothing solid sits between a blast centre and a target (rock/caves shelter you)
  hasBlastLineOfSight(x0, y0, x1, y1) {
    const steps = 9;
    const len = Math.hypot(x1 - x0, y1 - y0);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      // Point-blank range is never "sheltered": the impact point sits inside the tile it hit
      if (len * t < 14) continue;
      const tx = Math.floor((x0 + (x1 - x0) * t) / TILE_SIZE);
      const ty = Math.floor((y0 + (y1 - y0) * t) / TILE_SIZE);
      const tile = this.world.getTile(tx, ty);
      if (tile !== TILE.AIR && tile !== TILE.PAD) return false;
    }
    return true;
  }

  // Radial shockwave from a meteor hitting terrain: nearby landers take falloff damage + knockback
  meteorBlast(bx, by) {
    const BLAST_RADIUS = 54;
    this.spawnSparkBurst(bx, by, '#ffcf54', 16);
    this.spawnSparkBurst(bx, by, '#ff6b57', 12);
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 52 + Math.random() * 46;
      this.particles.push({
        x: bx,
        y: by,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.7 - 12,
        life: 0.34 + Math.random() * 0.2,
        maxLife: 0.54,
        size: 2.1,
        gravity: 60,
        color: i % 2 ? '#ff59a3' : '#ffcf54'
      });
    }

    const l = this.lander;
    if (l.crashed || this.runStats.chassis.stats.phaseGhost) return;
    const dist = Math.hypot(l.x - bx, l.y - by);
    if (dist > BLAST_RADIUS) return;
    if (!this.hasBlastLineOfSight(bx, by, l.x, l.y)) return;
    const falloff = 1 - dist / BLAST_RADIUS;
    this.applyBlastDamage(9 + 27 * falloff, bx, by);
  }

  // Grow a crystal outcrop where a meteor slammed into terrain (never on pads or dome shelves)
  spawnMeteorOutcrop(tx, ty) {
    const isPadOrDome = (x, y) =>
      this.world.pads.some(
        (p) =>
          x >= (p.shelfLeft ?? p.tileX - 3) - 1 &&
          x <= (p.shelfRight ?? p.tileX + p.tileW + 2) + 1 &&
          Math.abs(y - p.tileY) <= 4
      );
    const aboveIsAir = (x, y) => {
      const t = this.world.getTile(x, y);
      return this.world.getTile(x, y - 1) === TILE.AIR && t !== TILE.AIR && t !== TILE.PAD && !isPadOrDome(x, y);
    };
    let px = -1;
    let py = -1;
    if (aboveIsAir(tx, ty)) {
      px = tx;
      py = ty;
    } else {
      for (let d = 1; d <= 5 && px < 0; d++) {
        const candidates = [
          [tx - d, ty],
          [tx + d, ty],
          [tx, ty - d]
        ];
        for (const [cx, cy] of candidates) {
          if (cx < 1 || cx >= this.world.cols - 1 || cy < 1 || cy >= this.world.rows - 1) continue;
          if (aboveIsAir(cx, cy)) {
            px = cx;
            py = cy;
            break;
          }
        }
      }
    }
    if (px < 0) return null;

    // Keep the same standoff as generated outcrops so strikes never seed a cluster
    const gap = this.world.outcropMinGap || 8;
    const tooClose = this.world.props.some(
      (p) =>
        p.type === 'crystal_cluster' &&
        !p.harvested &&
        Math.hypot(p.x / TILE_SIZE - px, p.y / TILE_SIZE - py) < gap
    );
    if (tooClose) return null;

    const prop = {
      type: 'crystal_cluster',
      x: px * TILE_SIZE,
      y: py * TILE_SIZE,
      scale: 0.7 + Math.random() * 0.6,
      flip: Math.random() < 0.5,
      fromMeteor: true
    };
    this.world.props.push(prop);
    this.spawnSparkBurst(prop.x + 4, prop.y - 6, '#00f5ff', 14);
    this.addPopup(prop.x + 4, prop.y - 14, 'OUTCROP SEEDED', '#00f5ff');
    return prop;
  }

  applyBlastDamage(amount, srcX, srcY) {
    const l = this.lander;
    if (this.activeMission && this.activeMission.explosive && this.activeMission.pickedUp) {
      this.detonateDynamite();
      return;
    }
    if (this.debugInfiniteHealth || this.runStats.chassis.stats.phaseGhost) {
      if (this.debugInfiniteHealth) l.hull = l.maxHull;
      return;
    }
    if (l.hurtTimer > 0) return;

    const dmg = Math.max(4, Math.round(amount * this.runStats.damageMult));
    l.hull = Math.max(0, l.hull - dmg);
    l.hurtTimer = 0.5;
    l.healLock = Math.max(l.healLock || 0, 2.4);

    // Shove the lander away from the impact
    const dx = l.x - srcX;
    const dy = l.y - srcY;
    const d = Math.hypot(dx, dy) || 1;
    const kick = 14 + 34 * Math.max(0, 1 - d / 70);
    l.vx += (dx / d) * kick;
    l.vy += (dy / d) * kick - 10;

    this.shake = Math.min(8, this.shake + 2.8);
    this.spawnSparkBurst(l.x, l.y, '#ff6b57', 10);
    this.addPopup(l.x, l.y - 14, `-${dmg} HULL`, '#ff5d4d');
    this.audio.playHit();

    if (l.hull <= 0) this.triggerGameOver('CAUGHT IN METEOR BLAST');
    this.cb.onHudUpdate(this);
  }

  applyImpactDamage(speed, extraDmg) {
    const l = this.lander;
    if (this.activeMission && this.activeMission.explosive && this.activeMission.pickedUp) {
      this.detonateDynamite();
      return;
    }
    if (this.debugInfiniteHealth || this.runStats.chassis.stats.phaseGhost) {
      if (this.debugInfiniteHealth) l.hull = l.maxHull;
      return;
    }
    if (l.hurtTimer > 0) return;

    const raw = Math.max(8, (speed - 18) * 0.68 + extraDmg);
    const chDmg = this.runStats.chassis.stats.chassisDamageMult || 1.0;
    const chImpDmg = this.runStats.chassis.stats.impactDamageMult || 1.0;
    const dmg = Math.round(raw * this.runStats.damageMult * chDmg * chImpDmg);
    l.hull = Math.max(0, l.hull - dmg);
    l.hurtTimer = 0.55;
    l.healLock = Math.max(l.healLock || 0, 1.6);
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

  canPadTeleport() {
    const l = this.lander;
    if (this.mode !== 'playing' || !this.world || !this.world.pads?.length) {
      return { visible: false, ready: false, landed: false, carrying: false };
    }
    if (!this.runStats?.chassis?.stats?.padTeleport) {
      return { visible: false, ready: false, landed: false, carrying: false };
    }
    const landed = Boolean(l.landedPad || l.landedGround);
    const carrying = Boolean(
      (this.attachedObj && !this.attachedObj.destroyed) ||
      (this.activeMission && this.activeMission.pickedUp)
    );
    return {
      visible: true,
      landed,
      carrying,
      ready: !l.crashed && landed && !carrying && this.world.pads.length > 1
    };
  }

  teleportToNextPad() {
    return this.teleportToPad(1);
  }

  teleportToPad(dir = 1) {
    const state = this.canPadTeleport();
    if (!state.visible) return false;
    const l = this.lander;
    if (l.crashed) return false;
    if (!state.landed) {
      this.addPopup(l.x, l.y - 22, 'LAND TO WARP!', '#ff3864');
      return false;
    }
    if (state.carrying) {
      this.addPopup(l.x, l.y - 22, 'UNLOAD CARGO TO WARP!', '#ff3864');
      return false;
    }
    const pads = this.world.pads;
    if (!pads || pads.length < 2) return false;

    const sortedPads = [...pads].sort((a, b) => a.x - b.x);
    const step = dir < 0 ? -1 : 1;
    let nextIdx = 0;
    if (l.landedPad) {
      const curIdx = sortedPads.indexOf(l.landedPad);
      nextIdx = curIdx >= 0 ? (curIdx + step + sortedPads.length) % sortedPads.length : 0;
    } else if (step > 0) {
      const rightIdx = sortedPads.findIndex((p) => p.x > l.x + 8);
      nextIdx = rightIdx >= 0 ? rightIdx : 0;
    } else {
      let leftIdx = -1;
      for (let i = sortedPads.length - 1; i >= 0; i--) {
        if (sortedPads[i].x < l.x - 8) {
          leftIdx = i;
          break;
        }
      }
      nextIdx = leftIdx >= 0 ? leftIdx : sortedPads.length - 1;
    }
    const targetPad = sortedPads[nextIdx];

    this.spawnSparkBurst(l.x, l.y, '#c084fc', 16);
    this.spawnSparkBurst(l.x, l.y, '#00f5ff', 10);

    l.x = targetPad.x;
    l.inWater = false;
    l.landedGround = false;
    this.onSafePadLanding(targetPad, 0);
    this.resetCargoBody();
    this.camera.x = l.x;
    this.camera.y = l.y;
    this.camera.targetX = l.x;
    this.camera.targetY = l.y;

    this.spawnSparkBurst(l.x, l.y, '#c084fc', 18);
    this.spawnSparkBurst(l.x, l.y, '#00f5ff', 12);
    this.addPopup(l.x, l.y - 28, `PHASE WARP → ${targetPad.name || 'PAD'}`, '#c084fc');
    this.cb.onHudUpdate(this);
    return true;
  }

  triggerGameOver(reason, delayMs = 850, { atomicTriggered = false } = {}) {
    const l = this.lander;
    if (this.debugInfiniteHealth) {
      // God mode: absorb the lethal hit, refill the lander and keep flying.
      // Feedback is throttled so a lander pinned inside a hazard can't spam popups/particles.
      l.hull = l.maxHull;
      l.fuel = l.maxFuel;
      l.hurtTimer = Math.max(l.hurtTimer, 0.35);
      l.crashed = false;
      if (this.time - this.godModeNotifyAt > 1.2) {
        this.godModeNotifyAt = this.time;
        this.shake = Math.min(6, this.shake + 1.5);
        this.spawnSparkBurst(l.x, l.y, '#00f5ff', 10);
        this.addPopup(l.x, l.y - 20, 'GOD MODE', '#00f5ff');
      }
      this.cb.onHudUpdate(this);
      return;
    }
    if (l.crashed) return;
    l.crashed = true;
    const isFuelLoss = String(reason || '').startsWith('OUT OF FUEL');
    if (!atomicTriggered && !isFuelLoss && this.isCarryingWarhead()) {
      if (this.attachedObj) {
        this.attachedObj.destroyed = true;
        this.attachedObj = null;
      }
      this.spawnAtomicBlast(l.x, l.y);
      this.addPopup(l.x, l.y - 24, '☢ WARHEAD DETONATED!', '#fff066');
      reason = 'OBLITERATED BY ATOMIC WARHEAD';
      delayMs = Math.max(delayMs, 2400);
    }
    this.cargoBody.active = false;
    this.clearInputs();
    this.audio.updateThruster(0);
    this.audio.playCrash();
    this.shake = Math.max(this.shake, 10);
    this.spawnSparkBurst(l.x, l.y, '#ff6b57', 28);
    this.spawnSparkBurst(l.x, l.y, '#ffca4f', 20);

    this.runStats.lastRunReason = reason;
    this.syncMusicState();
    if (this.runStats.sector > this.meta.bestSector) {
      this.meta.bestSector = this.runStats.sector;
      this.cb.onSaveMeta();
    }

    setTimeout(() => {
      if (this.lander.crashed) {
        this.mode = 'gameover';
        // Save gameover state if player has enough crystals to revive, otherwise clear dead autosave
        if (this.runStats.crystals >= this.getReviveCost()) {
          this.saveRunAutoSave();
        } else {
          clearAutoSave();
        }
        this.cb.onOverlayChange('gameover');
      }
    }, delayMs);
  }

  // Dynamic short-rope tethered cargo pendulum simulation for the attached winch object
  updateCargoRope(dt) {
    const l = this.lander;
    const att = this.attachedObj;
    const carrying = Boolean(!l.crashed && att && !att.destroyed);
    const cb = this.cargoBody;
    if (!carrying || att.isPassenger) {
      if (att && att.isPassenger) {
        att.x = l.x;
        att.y = l.y;
      }
      cb.active = false;
      return;
    }

    // Belly winch anchor on the lander
    const ax = l.x - Math.sin(l.angle) * 4.2;
    const ay = l.y + Math.cos(l.angle) * 4.2;
    cb.ax = ax;
    cb.ay = ay;

    if (!cb.active) {
      cb.active = true;
      cb.x = ax;
      cb.y = ay + CARGO_ROPE_LEN * 0.72;
      cb.vx = l.vx;
      cb.vy = l.vy;
      cb.angle = 0;
    }

    // When docked on a pad or landed on ground, let the object rest neatly right below the lander!
    if (l.landedPad || l.landedGround) {
      const restY = l.landedPad ? l.landedPad.y - 2.6 : l.y + 5.4;
      cb.x += (l.x - cb.x) * Math.min(1, 14 * dt);
      cb.y += (restY - cb.y) * Math.min(1, 14 * dt);
      cb.vx = 0;
      cb.vy = 0;
      cb.angle *= 0.8;
      att.x = cb.x;
      att.y = cb.y;
      return;
    }

    // Lunar gravity (0 during Zero-G Gravity Storm!) + drag on the hanging object
    const cbInWater = Boolean(this.getWaterAt(cb.x, cb.y));
    const curG = this.isZeroGravity() ? 0 : GRAVITY;
    cb.vy += (cbInWater ? curG * 0.55 : curG) * dt;
    cb.vx *= Math.pow(cbInWater ? 0.08 : 0.72, dt);
    cb.vy *= Math.pow(cbInWater ? 0.14 : 0.88, dt);

    cb.x += cb.vx * dt;
    cb.y += cb.vy * dt;

    // Enforce short tether rope length constraint (pendulum swing!)
    const dx = cb.x - ax;
    const dy = cb.y - ay;
    const dist = Math.hypot(dx, dy) || 0.001;
    if (dist > CARGO_ROPE_LEN) {
      const nx = dx / dist;
      const ny = dy / dist;
      cb.x = ax + nx * CARGO_ROPE_LEN;
      cb.y = ay + ny * CARGO_ROPE_LEN;

      // Remove outward radial relative velocity along the taut rope
      const relVx = cb.vx - l.vx;
      const relVy = cb.vy - l.vy;
      const outVel = relVx * nx + relVy * ny;
      if (outVel > 0) {
        cb.vx -= nx * outVel;
        cb.vy -= ny * outVel;
      }
      cb.angle = Math.atan2(nx, ny);
    }
    att.x = cb.x;
    att.y = cb.y;
  }

  // Free-falling physics for detached mission cargo, relic crates, and boulders!
  updateWorldObjects(dt) {
    if (!this.world || !this.worldObjects.length) return;
    const zeroG = this.isZeroGravity();

    for (const obj of this.worldObjects) {
      if (obj.destroyed || obj.attached || obj.resting) continue;

      const waterHit = this.getWaterAt(obj.x, obj.y);
      if (waterHit && !obj.inWater) {
        // Splashed into ocean or pond: dampen velocity so it sinks gently without exploding!
        obj.inWater = true;
        obj.droppedInAir = false;
        obj.vx *= 0.35;
        obj.vy *= 0.35;
        this.spawnSparkBurst(obj.x, waterHit.surfaceY, '#00f5ff', 10);
        this.spawnSparkBurst(obj.x, waterHit.surfaceY, '#ffffff', 6);
        this.audio.playLanding();
      } else if (!waterHit && obj.inWater) {
        obj.inWater = false;
      }

      const g = zeroG ? 0 : (obj.inWater ? GRAVITY * 0.3 : GRAVITY);
      obj.vy += g * dt;
      if (obj.inWater) {
        obj.vx *= Math.pow(0.08, dt);
        obj.vy *= Math.pow(0.16, dt);
      } else {
        obj.vx *= Math.pow(0.86, dt);
        obj.vy *= Math.pow(0.98, dt);
      }

      obj.x += obj.vx * dt;
      obj.y += obj.vy * dt;

      // Falling Boulder crushes Alien Drop Pods & Pad Tentacles!
      if (obj.kind === 'boulder' && !obj.resting) {
        let crushedSomething = false;
        for (const pod of this.alienPods) {
          if (!pod.landed || pod.destroyed) continue;
          if (Math.hypot(obj.x - pod.x, obj.y - (pod.y - 6)) < 18) {
            this.destroyAlienPod(pod, 'CRUSHED BY BOULDER!');
            crushedSomething = true;
            break;
          }
        }
        if (!crushedSomething && this.padTentacles.length > 0) {
          const hitTent = this.padTentacles.find(
            (t) => !t.destroyed && Math.hypot(obj.x - t.x, obj.y - (t.y - t.len * 0.45)) < 18
          );
          if (hitTent) {
            for (const t of this.padTentacles) {
              if (!t.destroyed && Math.hypot(obj.x - t.x, obj.y - (t.y - t.len * 0.45)) < 26) {
                this.destroyPadTentacle(t);
              }
            }
            this.addPopup(obj.x, obj.y - 16, 'CRUSHED BY BOULDER!', '#b3ff4d');
            crushedSomething = true;
          }
        }
        if (crushedSomething) {
          obj.destroyed = true;
          this.spawnSparkBurst(obj.x, obj.y, '#c7d5e2', 16);
          this.spawnSparkBurst(obj.x, obj.y, '#ffcf54', 10);
          continue;
        }
      }

      // Check solid terrain / pad floor collision
      const tx = Math.floor(obj.x / TILE_SIZE);
      const ty = Math.floor((obj.y + obj.r) / TILE_SIZE);
      if (tx >= 0 && tx < this.world.cols && ty >= 0 && ty < this.world.rows && this.world.getTile(tx, ty) !== TILE.AIR) {
        const impactSpd = Math.hypot(obj.vx, obj.vy);
        obj.y = ty * TILE_SIZE - obj.r;

        if (obj.inWater) {
          // Gently settles on the bottom of ocean/pond — never explodes!
          obj.vx = 0;
          obj.vy = 0;
          obj.resting = true;
          obj.droppedInAir = false;
        } else if (obj.explosive && obj.droppedInAir) {
          // Explosive cargo dropped from ANY height in air explodes!
          const isWarhead = obj.cargoStyle === 'crashed_warhead';
          obj.destroyed = true;
          if (isWarhead) {
            this.spawnAtomicBlast(obj.x, obj.y);
            this.addPopup(obj.x, obj.y - 24, '☢ WARHEAD DETONATED!', '#fff066');
            if (this.activeMission && obj.missionId === this.activeMission.id) {
              this.abandonActiveMission('WARHEAD DETONATED ON DROP — MISSION ABANDONED!');
            }
          } else {
            this.shake = Math.max(this.shake, 10);
            this.spawnSparkBurst(obj.x, obj.y, '#fff799', 22);
            this.spawnSparkBurst(obj.x, obj.y, '#ff9d3b', 24);
            this.spawnSparkBurst(obj.x, obj.y, '#ff2e97', 18);
            this.audio.playCrash();
            this.addPopup(obj.x, obj.y - 16, 'BOOM! DYNAMITE DETONATED!', '#ff3864');
            if (this.activeMission && obj.missionId === this.activeMission.id) {
              this.abandonActiveMission('DYNAMITE DETONATED ON DROP — MISSION ABANDONED!');
            }
          }
        } else if (obj.kind === 'mission_cargo' && impactSpd > 82) {
          // Regular cargo dropped from too high shatters & abandons mission!
          obj.destroyed = true;
          this.shake = Math.max(this.shake, 6);
          this.spawnSparkBurst(obj.x, obj.y, '#ffcf54', 18);
          this.spawnSparkBurst(obj.x, obj.y, '#ff59a3', 14);
          this.audio.playCrash();
          this.addPopup(obj.x, obj.y - 16, 'CARGO SHATTERED!', '#ff3864');
          if (this.activeMission && obj.missionId === this.activeMission.id) {
            this.abandonActiveMission('CARGO DESTROYED ON DROP — MISSION ABANDONED!');
          }
        } else if (obj.kind === 'boulder' && impactSpd > 105) {
          obj.destroyed = true;
          this.shake = Math.max(this.shake, 4);
          this.spawnSparkBurst(obj.x, obj.y, '#c7d5e2', 16);
          this.audio.playMeteorImpact();
          this.addPopup(obj.x, obj.y - 12, 'BOULDER SHATTERED', '#c7d5e2');
        } else {
          // Survived landing on dry ground -> emit dust poofs and rest!
          if (impactSpd > 14) {
            this.spawnLandingDust(obj.x, ty * TILE_SIZE);
          }
          obj.vx = 0;
          obj.vy = 0;
          obj.resting = true;
          obj.droppedInAir = false;
        }
      }
    }
  }

  triggerYellowRain(duration = 14, reason = 'ISS URINE RECYCLING — YELLOW RAIN!') {
    this.yellowRainTimer = Math.max(this.yellowRainTimer, duration);
    if (this.mode === 'playing') {
      this.cb.onToast?.(reason, true);
    }
  }

  updateYellowRain(dt) {
    if (this.yellowRainTimer <= 0 || !this.world) return;
    this.yellowRainTimer = Math.max(0, this.yellowRainTimer - dt);
    const zoom = this.camera.zoom || 1;
    const viewW = (this.renderer?.vw || 440) / zoom;
    const viewH = (this.renderer?.vh || 340) / zoom;
    const windVx = (this.world.surfaceWind || 0) * 0.55;
    const count = Math.min(26, Math.max(3, Math.round(dt * 180 * (viewW / 440))));
    const lifeSec = Math.max(1.5, (viewH + 80) / 185);
    for (let i = 0; i < count; i++) {
      const px = this.camera.x + (Math.random() - 0.5) * (viewW + 120);
      const py = this.camera.y - viewH * 0.52 - Math.random() * 30;
      this.particles.push({
        x: px,
        y: py,
        vx: windVx + (Math.random() - 0.5) * 14,
        vy: 185 + Math.random() * 75,
        life: lifeSec,
        maxLife: lifeSec,
        size: 0.75 + Math.random() * 0.45,
        color: Math.random() < 0.7 ? '#ffe64d' : '#ffcf54',
        shape: 'rain',
        ambient: true
      });
    }
  }

  setWorldTheme(themeId) {
    const theme = getWorldTheme(themeId);
    this.worldThemeId = theme.id;
    if (this.meta?.settings) {
      this.meta.settings.worldThemeId = theme.id;
      this.cb.onSaveMeta?.();
    }
    if (this.world && this.renderer?.bakeWorldTerrain) {
      this.renderer.bakeWorldTerrain(this.world, theme.id);
    }
    return theme;
  }

  cycleWorldTheme() {
    return this.setWorldTheme(getNextWorldThemeId(this.worldThemeId));
  }

  // --- UNIFIED RANDOM EVENTS (Meteor Storm, Alien Pods, Pad Tentacles, Zero-G Gravity Storm) ---
  // Strictly mutually exclusive: never 2 events at once or overlapping!
  isZeroGravity() {
    return Boolean(this.activeEvent && this.activeEvent.type === 'gravity_storm' && this.activeEvent.phase === 'active');
  }

  triggerRandomEvent(type = null, manual = false) {
    if (!manual && (this.activeEvent || this.lander.landedPad?.isBase)) return false;
    if (manual && this.activeEvent) {
      this.clearActiveEvent(true);
    }

    const types = ['meteor_storm', 'alien_invasion', 'tentacle_infestation', 'gravity_storm', 'electrical_storm', 'reality_fracture', 'dust_storm'];
    const chosen = type || types[Math.floor(Math.random() * types.length)];

    if (chosen === 'meteor_storm') {
      this.activeEvent = { type: 'meteor_storm', phase: 'warning', timer: 3.5 };
      this.meteorStorm.phase = 'warning';
      this.meteorStorm.timer = 3.5;
      this.meteorStorm.dir = Math.random() < 0.5 ? -1 : 1;
      this.audio.playWarning();
      this.cb.onToast('⚠ METEOR STORM INBOUND! TAKE SHELTER IN CAVES OR AT BASE!', true);
    } else if (chosen === 'alien_invasion') {
      this.spawnAlienPods(3);
      this.activeEvent = { type: 'alien_invasion', phase: 'active', timer: 90 };
      this.audio.playWarning();
      this.cb.onToast('⚠ ALIEN DROP PODS INBOUND! DESTROY THEM FOR ◆ CRYSTALS!', true);
    } else if (chosen === 'tentacle_infestation') {
      const nonBase = this.world ? this.world.pads.filter((p) => !p.isBase) : [];
      const pad = nonBase.length > 0 ? nonBase[Math.floor(Math.random() * nonBase.length)] : null;
      if (!pad) return false;
      this.spawnPadTentacles(pad, 5);
      this.activeEvent = { type: 'tentacle_infestation', phase: 'active', padId: pad.id, padName: pad.name, timer: 95 };
      this.audio.playWarning();
      this.cb.onToast(`⚠ TENTACLES OVERRUNNING ${pad.name}! CLEAR THE PAD!`, true);
    } else if (chosen === 'gravity_storm') {
      this.activeEvent = { type: 'gravity_storm', phase: 'warning', timer: 3.2 };
      this.audio.playWarning();
      this.cb.onToast('⚠ GRAVITY STORM INBOUND — ZERO-G IMMINENT!', true);
    } else if (chosen === 'electrical_storm') {
      this.activeEvent = { type: 'electrical_storm', phase: 'warning', timer: 3.2, strikeAcc: 0 };
      this.audio.playWarning();
      this.cb.onToast('⚠ ELECTRICAL STORM INBOUND — LIGHTNING STRIKES IMMINENT!', true);
    } else if (chosen === 'reality_fracture') {
      const originThemeId = this.worldThemeId;
      const targetThemeId = pickRandomAlternateWorldThemeId(originThemeId);
      const savedZoom = this.meta?.settings?.cameraZoom ?? this.camera.targetZoom ?? 1.0;
      this.camera.freeLook = false;
      this.activeEvent = {
        type: 'reality_fracture',
        phase: 'opening',
        timer: 1.5,
        duration: 1.5,
        portalX: this.lander.x,
        portalY: this.lander.y,
        portalRadius: 2,
        savedZoom,
        originThemeId,
        targetThemeId,
        flashAlpha: 0
      };
      this.audio.playWarning();
      this.cb.onToast('🌀 REALITY FRACTURE — DIMENSIONAL PORTAL OPENING!', true);
    } else if (chosen === 'dust_storm') {
      const duration = 15 + Math.random() * 15;
      this.activeEvent = {
        type: 'dust_storm',
        phase: 'warning',
        timer: 3.0,
        duration,
        dir: Math.random() < 0.5 ? -1 : 1,
        intensity: 0
      };
      this.audio.playWarning();
      this.cb.onToast('🌪 DUST STORM INBOUND — LOW SURFACE VISIBILITY!', true);
    }

    this.cb.onHudUpdate(this);
    return true;
  }

  clearActiveEvent(silent = false) {
    if (this.activeEvent?.type === 'reality_fracture') {
      if (typeof this.activeEvent.savedZoom === 'number') {
        this.camera.targetZoom = this.activeEvent.savedZoom;
      }
      if (this.activeEvent.originThemeId && this.worldThemeId !== this.activeEvent.originThemeId) {
        this.setWorldTheme(this.activeEvent.originThemeId);
      }
    }
    this.activeEvent = null;
    this.meteorStorm.phase = 'idle';
    this.meteorStorm.timer = 999;
    this.meteors = [];
    this.alienPods = [];
    this.alienBolts = [];
    this.lightningBolts = [];
    this.padTentacles = [];
    this.oreNodes = [];
    this.eventCooldown = 44 + Math.random() * 28;
    if (!silent) {
      this.cb.onToast('EVENT CLEARED — SKIES STABILIZED', false);
    }
    this.cb.onHudUpdate(this);
  }

  updateRandomEvents(dt) {
    const l = this.lander;
    // Fade active lightning bolt flashes
    for (let i = this.lightningBolts.length - 1; i >= 0; i--) {
      this.lightningBolts[i].t += dt;
      if (this.lightningBolts[i].t >= this.lightningBolts[i].life) {
        this.lightningBolts.splice(i, 1);
      }
    }

    if (!this.activeEvent) {
      // Never start a random event while safely docked at Home Base!
      if (!l.landedPad?.isBase) {
        this.eventCooldown -= dt;
        if (this.eventCooldown <= 0) {
          this.triggerRandomEvent(null, false);
        }
      }
      return;
    }

    const ev = this.activeEvent;
    if (ev.type === 'gravity_storm') {
      ev.timer -= dt;
      if (ev.phase === 'warning' && ev.timer <= 0) {
        ev.phase = 'active';
        ev.timer = 19 + Math.random() * 6;
        this.audio.playWarning();
        this.cb.onToast('⚡ ZERO-G GRAVITY STORM ACTIVE!', true);
        this.cb.onHudUpdate(this);
      } else if (ev.phase === 'active') {
        // Spawn shimmering zero-G antigravity motes around the viewport
        if (Math.random() < 0.42 && this.particles.length < 180) {
          this.particles.push({
            x: this.camera.x + (Math.random() - 0.5) * 320,
            y: this.camera.y + (Math.random() - 0.5) * 200,
            vx: (Math.random() - 0.5) * 14,
            vy: -(12 + Math.random() * 18),
            life: 0.9 + Math.random() * 0.6,
            maxLife: 1.5,
            size: 1.3,
            color: Math.random() < 0.5 ? '#c26bff' : '#00f5ff'
          });
        }
        if (ev.timer <= 0) {
          this.activeEvent = null;
          this.eventCooldown = 46 + Math.random() * 28;
          this.cb.onToast('GRAVITY STORM PASSED — GRAVITY RESTORED', false);
          this.cb.onHudUpdate(this);
        }
      }
    } else if (ev.type === 'electrical_storm') {
      ev.timer -= dt;
      if (ev.phase === 'warning' && ev.timer <= 0) {
        ev.phase = 'active';
        ev.timer = 17 + Math.random() * 5;
        ev.strikeAcc = 0.25;
        this.audio.playWarning();
        this.cb.onToast('⚡ ELECTRICAL STORM ACTIVE — AVOID LIGHTNING STRIKES!', true);
        this.cb.onHudUpdate(this);
      } else if (ev.phase === 'active') {
        ev.strikeAcc -= dt;
        if (ev.strikeAcc <= 0 && this.world) {
          ev.strikeAcc = 0.55 + Math.random() * 0.45;
          const focusX = this.camera.freeLook ? this.camera.x : l.x;
          const targetNear = !l.landedPad?.isBase && Math.random() < 0.34;
          const bx = targetNear
            ? l.x + (Math.random() - 0.5) * 34
            : focusX + (Math.random() - 0.5) * 380;
          const clampedX = Math.max(16, Math.min(this.world.widthPx - 16, bx));
          const tx = Math.floor(clampedX / TILE_SIZE);
          let ty = 8;
          while (ty < this.world.rows - 4 && this.world.getTile(tx, ty) === TILE.AIR) ty++;
          const hitY = Math.min(ty * TILE_SIZE, this.world.seaLevelPx);
          const topY = Math.min(-30, this.camera.y - 220);

          // Build jagged lightning segments from sky to surface
          const pts = [{ x: clampedX, y: topY }];
          const segs = 10;
          for (let s = 1; s < segs; s++) {
            const f = s / segs;
            pts.push({
              x: clampedX + (Math.random() - 0.5) * 18,
              y: topY + (hitY - topY) * f
            });
          }
          pts.push({ x: clampedX, y: hitY });
          this.lightningBolts.push({ pts, x: clampedX, topY, y: hitY, t: 0, life: 0.28 });
          this.spawnSparkBurst(clampedX, hitY, '#00f5ff', 10);
          this.spawnSparkBurst(clampedX, hitY, '#c26bff', 8);

          const dCam = Math.hypot(clampedX - this.camera.x, hitY - this.camera.y);
          if (dCam < 240) {
            this.shake = Math.max(this.shake, 2.2);
            this.audio.playMeteorImpact();
          }

          // Check if unsheltered lander is struck by the lightning bolt!
          if (!l.crashed && !(l.landedPad?.isBase) && Math.abs(clampedX - l.x) < 22 && l.y >= topY && l.y <= hitY + 10) {
            if (this.runStats.perks.faraday) {
              this.spawnSparkBurst(l.x, l.y, '#00ffaa', 10);
              this.addPopup(l.x, l.y - 16, 'EMP IMMUNE!', '#00ffaa');
            } else {
              const armorLvl = this.runStats.upgrades.hull || 0;
              const affectChance = Math.max(0.2, 1 - armorLvl * 0.14);
              if (Math.random() < affectChance) {
                l.empTimer = 1.0;
                this.audio.updateThruster(0);
                this.audio.playHit();
                this.shake = Math.max(this.shake, 4.5);
                this.spawnSparkBurst(l.x, l.y, '#00f5ff', 16);
                this.spawnSparkBurst(l.x, l.y, '#c26bff', 12);
                this.addPopup(l.x, l.y - 18, '⚡ EMP! SYSTEMS DOWN (1s)', '#00f5ff');
              } else {
                this.spawnSparkBurst(l.x, l.y, '#ffcf54', 10);
                this.addPopup(l.x, l.y - 16, 'ARMOR RESISTED EMP!', '#ffcf54');
              }
            }
          }
        }
        if (ev.timer <= 0) {
          this.activeEvent = null;
          this.lightningBolts = [];
          this.eventCooldown = 46 + Math.random() * 28;
          this.cb.onToast('ELECTRICAL STORM PASSED — SKIES CLEAR', false);
          this.cb.onHudUpdate(this);
        }
      }
    } else if (ev.type === 'reality_fracture') {
      ev.timer -= dt;
      ev.portalX += (l.x - ev.portalX) * Math.min(1, 8 * dt);
      ev.portalY += (l.y - ev.portalY) * Math.min(1, 8 * dt);

      if (ev.phase === 'opening' || ev.phase === 'return_opening') {
        this.camera.freeLook = false;
        const p = Math.max(0, Math.min(1, 1 - ev.timer / ev.duration));
        ev.portalRadius = 4 + p * 42;
        ev.flashAlpha = 0;
        if (Math.random() < 0.75) {
          const ang = Math.random() * Math.PI * 2;
          const dist = ev.portalRadius + 14 + Math.random() * 24;
          this.particles.push({
            x: ev.portalX + Math.cos(ang) * dist,
            y: ev.portalY + Math.sin(ang) * dist,
            vx: -Math.cos(ang) * 48,
            vy: -Math.sin(ang) * 48,
            life: 0.35 + Math.random() * 0.2,
            maxLife: 0.55,
            size: 1.5,
            color: Math.random() < 0.35 ? '#a3ff47' : Math.random() < 0.5 ? '#ff2e97' : '#00f5ff'
          });
        }
        if (ev.timer <= 0) {
          ev.phase = ev.phase === 'opening' ? 'zoom_in' : 'return_zoom_in';
          ev.duration = 1.05;
          ev.timer = 1.05;
        }
      } else if (ev.phase === 'zoom_in' || ev.phase === 'return_zoom_in') {
        this.camera.freeLook = false;
        const p = Math.max(0, Math.min(1, 1 - ev.timer / ev.duration));
        const ease = p * p;
        const peakZoom = Math.max(2.6, ev.savedZoom * 2.6);
        this.camera.targetZoom = ev.savedZoom + (peakZoom - ev.savedZoom) * ease;
        ev.portalRadius = 46 + ease * 28;
        ev.flashAlpha = Math.pow(p, 2.2);
        this.shake = Math.max(this.shake, 1.5 + ease * 3.0);

        if (ev.timer <= 0) {
          const returning = ev.phase === 'return_zoom_in';
          const destId = returning ? ev.originThemeId : ev.targetThemeId;
          this.setWorldTheme(destId);
          this.audio.playUpgrade();
          this.spawnSparkBurst(l.x, l.y, '#a3ff47', 22);
          this.spawnSparkBurst(l.x, l.y, '#ff2e97', 18);
          this.spawnSparkBurst(l.x, l.y, '#00f5ff', 18);
          ev.phase = returning ? 'return_emerging' : 'emerging';
          ev.duration = 1.1;
          ev.timer = 1.1;
          ev.flashAlpha = 1.0;
        }
      } else if (ev.phase === 'emerging' || ev.phase === 'return_emerging') {
        const p = Math.max(0, Math.min(1, 1 - ev.timer / ev.duration));
        const easeOut = 1 - Math.pow(1 - p, 2);
        const peakZoom = Math.max(2.6, ev.savedZoom * 2.6);
        this.camera.targetZoom = peakZoom + (ev.savedZoom - peakZoom) * easeOut;
        ev.portalRadius = Math.max(0, 46 * (1 - p));
        ev.flashAlpha = Math.max(0, 1 - p * 1.45);

        if (ev.timer <= 0) {
          this.camera.targetZoom = ev.savedZoom;
          ev.portalRadius = 0;
          ev.flashAlpha = 0;
          if (ev.phase === 'emerging') {
            // Stay in the alternate world for a random 30-60 seconds, then open a return portal back to the original world!
            const stay = 30 + Math.random() * 30;
            ev.phase = 'active';
            ev.duration = stay;
            ev.timer = stay;
          } else {
            this.activeEvent = null;
            this.eventCooldown = 50 + Math.random() * 28;
            this.cb.onHudUpdate(this);
          }
        }
      } else if (ev.phase === 'active') {
        if (ev.timer <= 0) {
          ev.savedZoom = this.meta?.settings?.cameraZoom ?? this.camera.targetZoom ?? 1.0;
          ev.portalX = l.x;
          ev.portalY = l.y;
          ev.phase = 'return_opening';
          ev.duration = 1.25;
          ev.timer = 1.25;
          this.audio.playWarning();
        }
      }
    } else if (ev.type === 'dust_storm') {
      ev.timer -= dt;
      if (ev.phase === 'warning') {
        ev.intensity = Math.min(0.28, (1 - Math.max(0, ev.timer) / 3.0) * 0.28);
        if (ev.timer <= 0) {
          ev.phase = 'active';
          ev.timer = ev.duration;
          this.cb.onToast('🌪 DUST STORM ACTIVE — VISIBILITY SEVERELY REDUCED!', true);
        }
      } else if (ev.phase === 'active') {
        const fadeOut = ev.timer < 2.5 ? Math.max(0, ev.timer / 2.5) : 1;
        const targetInt = fadeOut;
        ev.intensity += (targetInt - ev.intensity) * Math.min(1, 3.2 * dt);

        // Spawn blowing surface dust grains strictly in open air above terrain & water
        if (Math.random() < 0.85 && this.particles.length < 360 && this.world) {
          const zoom = Math.max(0.28, this.camera.zoom || 1);
          const viewW = (this.renderer?.vw || 440) / zoom;
          const viewH = (this.renderer?.vh || 320) / zoom;
          const px = this.camera.x + (Math.random() - 0.5) * viewW * 1.1;
          const py = this.camera.y + (Math.random() - 0.5) * viewH;
          const tx = Math.floor(px / TILE_SIZE);
          const ty = Math.floor(py / TILE_SIZE);
          const cx = Math.max(0, Math.min(this.world.cols - 1, tx));
          const surfPx = (this.world.surfaceY?.[cx] ?? 48) * TILE_SIZE;
          if (
            py > -180 &&
            py < Math.min(surfPx - 2, this.world.seaLevelPx - 2) &&
            this.world.getTile(tx, ty) === TILE.AIR &&
            !this.getWaterAt(px, py)
          ) {
            this.particles.push({
              isDust: true,
              x: px,
              y: py,
              vx: ev.dir * (110 + Math.random() * 90),
              vy: 4 + Math.random() * 14,
              life: 0.45 + Math.random() * 0.35,
              maxLife: 0.8,
              size: 1.4 + Math.random() * 1.4,
              color: Math.random() < 0.5 ? '#e6a873' : '#b86b44'
            });
          }
        }

        if (ev.timer <= 0) {
          this.activeEvent = null;
          this.eventCooldown = 44 + Math.random() * 28;
          this.cb.onToast('DUST STORM CLEARED — VISIBILITY RESTORED', false);
          this.cb.onHudUpdate(this);
        }
      }
    } else if (ev.type === 'alien_invasion') {
      if (this.alienPods.length === 0 || this.alienPods.every((p) => p.destroyed)) {
        this.activeEvent = null;
        this.alienPods = [];
        this.alienBolts = [];
        this.eventCooldown = 48 + Math.random() * 28;
        this.cb.onToast('ALIEN INVASION REPELLED!', false);
        this.cb.onHudUpdate(this);
      }
    } else if (ev.type === 'tentacle_infestation') {
      if (this.padTentacles.length === 0 || this.padTentacles.every((t) => t.destroyed)) {
        const pname = ev.padName || 'PAD';
        this.activeEvent = null;
        this.padTentacles = [];
        this.eventCooldown = 48 + Math.random() * 28;
        this.cb.onToast(`${pname} CLEARED OF TENTACLES!`, false);
        this.cb.onHudUpdate(this);
      }
    }
  }

  destroyAlienPod(pod, customPopup = null) {
    if (!pod || pod.destroyed) return;
    pod.destroyed = true;
    this.harvestBeams = [];
    this.runStats.crystals += 1;
    this.runStats.crystalsCollected += 1;
    this.shake = Math.max(this.shake, 6);
    this.audio.playMeteorImpact();
    this.audio.playCrystal();
    this.spawnSparkBurst(pod.x, pod.y - 6, '#fff799', 22);
    this.spawnSparkBurst(pod.x, pod.y - 6, '#ff2e97', 20);
    this.spawnSparkBurst(pod.x, pod.y - 6, '#00ffaa', 16);
    this.addPopup(pod.x, pod.y - 24, '+1 ◆', '#00f5ff');
    const left = this.alienPods.filter((p) => !p.destroyed).length;
    this.addPopup(pod.x, pod.y - 14, customPopup || (left > 0 ? `POD DESTROYED (${left} LEFT)` : 'ALL PODS DESTROYED!'), '#ffcf54');
    this.saveRunAutoSave();
    this.cb.onHudUpdate(this);
  }

  destroyPadTentacle(tent) {
    if (!tent || tent.destroyed) return;
    tent.destroyed = true;
    this.harvestBeams = [];
    this.shake = Math.max(this.shake, 4.2);
    this.audio.playMeteorImpact();
    this.spawnSparkBurst(tent.x, tent.y - 8, '#b3ff4d', 16);
    this.spawnSparkBurst(tent.x, tent.y - 8, '#ff2e97', 16);
    // Double chance (1 in 5) for a destroyed tentacle to drop +1 crystal!
    if (Math.random() < 0.2) {
      this.runStats.crystals += 1;
      this.runStats.crystalsCollected += 1;
      this.audio.playCrystal();
      this.addPopup(tent.x, tent.y - 26, '+1 ◆', '#00f5ff');
    }
    const left = this.padTentacles.filter((t) => !t.destroyed).length;
    this.addPopup(tent.x, tent.y - 16, left > 0 ? `TENTACLE CLEARED (${left} LEFT)` : 'PAD CLEARED!', '#b3ff4d');
    this.saveRunAutoSave();
    this.cb.onHudUpdate(this);
  }

  updateMeteorStorm(dt) {
    const st = this.meteorStorm;
    const l = this.lander;

    if (st.phase === 'warning') {
      st.timer -= dt;
      if (st.timer <= 0) {
        st.phase = 'active';
        st.timer = 13 + Math.min(7, this.runStats.sector * 1.4);
        st.spawnAcc = 0;
        if (this.activeEvent && this.activeEvent.type === 'meteor_storm') {
          this.activeEvent.phase = 'active';
        }
        this.cb.onHudUpdate(this);
      }
    } else if (st.phase === 'active') {
      st.timer -= dt;
      st.spawnAcc += dt;
      const interval = Math.max(0.44, 0.84 - this.runStats.sector * 0.06);
      if (st.spawnAcc >= interval) {
        st.spawnAcc = 0;
        const focusX = this.camera.freeLook ? this.camera.x : l.x;
        const viewTopY = this.camera.y - this.renderer.vh / (2 * (this.camera.zoom || 1));
        const spawnX = focusX + (Math.random() - 0.5) * 440 - st.dir * 120;
        const spawnY = Math.min(-16, viewTopY - 18) - Math.random() * 24;
        this.meteors.push({
          x: spawnX,
          y: spawnY,
          vx: st.dir * (56 + Math.random() * 34),
          vy: 108 + Math.random() * 48,
          r: 3.2 + Math.random() * 2.2,
          hp: 1.95,
          maxHp: 1.95,
          rot: Math.random() * Math.PI * 2,
          rotSpd: (Math.random() - 0.5) * 8
        });
      }
      if (st.timer <= 0) {
        st.phase = 'idle';
        st.timer = 999;
        if (this.activeEvent && this.activeEvent.type === 'meteor_storm') {
          this.activeEvent = null;
          this.eventCooldown = 44 + Math.random() * 28;
        }
        this.cb.onToast('METEOR STORM PASSED — SKIES CLEAR', false);
        this.cb.onHudUpdate(this);
      }
    }

    // Continuous Point-Defense Laser (also enabled for BASE METEOR INTERCEPT mission!)
    this.defenseBeams = [];
    if (this.pointDefenseCd > 0) {
      this.pointDefenseCd = Math.max(0, this.pointDefenseCd - dt);
    }
    const canLaserMeteors = this.runStats.perks.pointDefense || this.activeMission?.type === 'meteor_intercept';
    if (canLaserMeteors && !l.crashed && l.empTimer <= 0 && this.meteors.length > 0) {
      const PD_RANGE = this.activeMission?.type === 'meteor_intercept' ? 115 : 98;
      let bestIdx = -1;
      let bestDist = PD_RANGE;
      for (let i = 0; i < this.meteors.length; i++) {
        const m = this.meteors[i];
        const d = Math.hypot(m.x - l.x, m.y - l.y);
        if (d < bestDist && this.hasLaserLineOfSight(l.x, l.y - 4, m.x, m.y)) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        const m = this.meteors[bestIdx];
        const laserPower = (this.runStats.laserPowerMult ?? 1.0) * (this.runStats.chassis.stats.bonusLaserMult || 1.0);
        if (m.hp === undefined) {
          m.hp = 1.95;
          m.maxHp = 1.95;
        }
        m.hp = Math.max(0, m.hp - laserPower * dt);
        this.defenseBeams.push({
          x0: l.x,
          y0: l.y - 4,
          x1: m.x,
          y1: m.y,
          t: 0,
          life: 1,
          isDefense: true
        });
        if (Math.random() < 0.45) {
          this.particles.push({
            x: m.x + (Math.random() - 0.5) * 5,
            y: m.y + (Math.random() - 0.5) * 5,
            vx: (Math.random() - 0.5) * 48,
            vy: (Math.random() - 0.5) * 48,
            life: 0.18 + Math.random() * 0.18,
            maxLife: 0.36,
            size: 1.4,
            color: Math.random() < 0.5 ? '#00f5ff' : '#ffcf54'
          });
        }
        if (this.pointDefenseCd <= 0) {
          this.pointDefenseCd = 0.48;
          this.audio.playLaser();
        }
        if (m.hp <= 0) {
          this.meteors.splice(bestIdx, 1);
          this.defenseBeams = [];
          this.spawnSparkBurst(m.x, m.y, '#00f5ff', 14);
          this.spawnSparkBurst(m.x, m.y, '#ffcf54', 10);
          this.addPopup(m.x, m.y - 10, 'ZAP!', '#00f5ff');
          this.audio.playMeteorImpact();
          if (m.isInterceptTarget && this.activeMission?.type === 'meteor_intercept') {
            this.activeMission.meteorsDestroyed = (this.activeMission.meteorsDestroyed || 0) + 1;
            this.checkMeteorInterceptDone();
          }
        }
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

      // Check hit against airborne/outpost lander (Base pad has protective dome shield; Spectral phases right through!)
      if (!l.crashed && !this.runStats.chassis.stats.phaseGhost) {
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
          if (m.isInterceptTarget && this.activeMission?.type === 'meteor_intercept') {
            const basePad = this.world.pads.find((p) => p.isBase);
            if (basePad && Math.abs(m.x - basePad.x) <= basePad.widthPx * 1.1) {
              this.activeMission.baseHits = (this.activeMission.baseHits || 0) + 1;
              const pen = Math.round(80 / (this.activeMission.totalMeteors || 5));
              this.addPopup(basePad.x, basePad.y - 22, `BASE HIT! -${pen} ₵`, '#ff3864');
            }
            this.checkMeteorInterceptDone();
          }
          this.spawnSparkBurst(m.x, m.y, '#ff59a3', 10);
          this.spawnSparkBurst(m.x, m.y, '#ffcf54', 7);
          this.meteorBlast(m.x, m.y);

          // Meteor strikes seed a fresh crystal outcrop on the surface - land nearby and laser it
          if (Math.random() < 0.1) {
            this.spawnMeteorOutcrop(tx, ty);
          }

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
      const meteorShorePx = (this.world.shorelineDist || 30) * TILE_SIZE;
      if (m.y >= this.world.seaLevelPx && (m.x < meteorShorePx || m.x > this.world.widthPx - meteorShorePx)) {
        this.spawnSparkBurst(m.x, this.world.seaLevelPx, '#00f5ff', 8);
        this.meteors.splice(i, 1);
        continue;
      }

      if (m.y > this.world.heightPx + 40) {
        this.meteors.splice(i, 1);
      }
    }
  }

  updatePropInteractions(dt) {
    const l = this.lander;
    if (l.crashed || !this.world || l.empTimer > 0) return;
    const speed = Math.hypot(l.vx, l.vy);
    const active = speed > 6 || l.leftFlame > 0.05 || l.rightFlame > 0.05;

    for (let i = 0; i < this.world.props.length; i++) {
      const p = this.world.props[i];

      // Stalactite collision -> INSTA-KILL regardless of speed!
      if (p.type === 'stalactite_sm' || p.type === 'stalactite_lg') {
        if (this.debugInfiniteHealth || this.runStats.chassis.stats.phaseGhost) continue;
        const h = p.type === 'stalactite_lg' ? 18 : 11;
        const w = p.type === 'stalactite_lg' ? 5.8 : 3.8;
        const sx = p.x + 4;
        const sy = p.y;
        const dy = l.y - sy;
        if (dy >= -l.radius * 0.6 && dy <= h + l.radius * 0.75) {
          const frac = Math.max(0, Math.min(1, dy / h));
          const halfW = w * (1 - frac * 0.85);
          if (Math.abs(l.x - sx) < halfW + l.radius * 0.65) {
            l.hull = 0;
            const col = p.colorVariant === 'cyan' ? '#00f5ff' : '#ff2e97';
            this.spawnSparkBurst(l.x, l.y, col, 22);
            this.spawnSparkBurst(l.x, l.y, '#ffffff', 12);
            this.triggerGameOver('IMPALED ON STALACTITE');
            this.cb.onHudUpdate(this);
            return;
          }
        }
        continue;
      }

      if (p.rustleCd > 0) {
        p.rustleCd = Math.max(0, p.rustleCd - dt);
        continue;
      }
      if (!active) continue;

      const ps = p.scale ?? 1;
      const isTree =
        p.type === 'tree_large' ||
        p.type === 'tree_tall' ||
        p.type === 'tree_pine' ||
        p.type === 'tree_forked' ||
        p.type === 'tree_blossom' ||
        p.type === 'bush';
      if (isTree) {
        const cx = p.x + 4;
        const cy = p.y - (p.type === 'bush' ? 4 : p.type === 'tree_pine' ? 17 : 15) * ps;
        const hitR = (p.type === 'bush' ? 11 : 14) * ps;
        if (Math.hypot(l.x - cx, l.y - cy) < hitR) {
          p.rustleCd = 0.28;
          this.spawnTreeLeaves(cx, cy, l.vx, l.vy, p.type === 'bush' ? 5 : 8, p.type === 'tree_blossom');
        }
      } else if (p.type === 'palm_left' || p.type === 'palm_right') {
        const dir = (p.type === 'palm_left' ? -1 : 1) * (p.flip ? -1 : 1);
        const cx = p.x + 4 + dir * 6.5 * ps;
        const cy = p.y - 22 * ps;
        if (Math.hypot(l.x - cx, l.y - cy) < 14 * ps) {
          p.rustleCd = 0.55;
          this.spawnPalmCoconuts(cx, cy, l.vx, l.vy);
        }
      }
    }
  }

  spawnTreeLeaves(cx, cy, lvx, lvy, count, isBlossom = false) {
    const leafCols = isBlossom
      ? ['#ff6ec7', '#ff42b3', '#ffc2eb', '#d93898']
      : ['#7dffdf', '#00e6b4', '#00cfa3', '#088770'];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 12 + Math.random() * 24;
      this.particles.push({
        shape: 'leaf',
        x: cx + (Math.random() - 0.5) * 10,
        y: cy + (Math.random() - 0.5) * 8,
        vx: lvx * 0.35 + Math.cos(ang) * spd,
        vy: lvy * 0.25 + Math.sin(ang) * spd - 10,
        gravity: 22,
        swayPhase: Math.random() * Math.PI * 2,
        rot: Math.random() * Math.PI * 2,
        rotSpd: (Math.random() - 0.5) * 7,
        life: 1.1 + Math.random() * 0.8,
        maxLife: 1.9,
        size: 1.5 + Math.random() * 0.7,
        color: leafCols[i % leafCols.length]
      });
    }
  }

  spawnPalmCoconuts(cx, cy, lvx, lvy) {
    // Release 2-4 falling bouncing coconuts from the palm crown!
    const count = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      this.particles.push({
        shape: 'coconut',
        x: cx + (Math.random() - 0.5) * 6,
        y: cy + 2,
        vx: lvx * 0.32 + (Math.random() - 0.5) * 34,
        vy: lvy * 0.18 - 10 - Math.random() * 14,
        gravity: 95,
        bounce: true,
        rot: Math.random() * Math.PI * 2,
        rotSpd: (Math.random() - 0.5) * 9,
        life: 2.2 + Math.random() * 0.9,
        maxLife: 3.1,
        size: 1.85 + Math.random() * 0.35,
        color: '#5c2046'
      });
    }
    // Plus a few fluttering palm frond flecks
    this.spawnTreeLeaves(cx, cy, lvx, lvy, 4);
  }

  updateCollectibles(dt) {
    const l = this.lander;
    if (l.crashed || this.runStats.chassis.stats.phaseGhost) return;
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
        let gained = c.amount || 1;
        if (this.runStats.bonusCrystalChance > 0 && Math.random() < this.runStats.bonusCrystalChance) {
          gained += 1;
        }
        this.runStats.crystals += gained;
        this.runStats.crystalsCollected += gained;
        this.audio.playCrystal();
        this.addPopup(c.x, c.y - 8, `+${gained} ◆`, '#00f5ff');
        this.spawnSparkBurst(c.x, c.y, '#00f5ff', 10);
        this.saveRunAutoSave();
        this.cb.onHudUpdate(this);
      }
    }
  }

  spawnRecoveryObject(c) {
    if (!this.world) return;
    const { cols, rows, surfaceY, shorelineDist, pads } = this.world;
    const minTx = (shorelineDist || 30) + 8;
    const maxTx = cols - minTx;
    const candidates = [];
    for (let tx = minTx; tx <= maxTx; tx += 3) {
      const nearPad = pads.some((p) => !p.isCave && Math.abs(tx - Math.round(p.x / TILE_SIZE)) < 14);
      if (nearPad) continue;
      let ty = 10;
      while (ty < rows - 6 && this.world.getTile(tx, ty) === TILE.AIR) ty++;
      if (ty >= this.world.seaLevelPx / TILE_SIZE - 1) continue;
      if (this.world.getWater && this.world.getWater(tx, ty - 1) > 0) continue;
      const leftH = surfaceY[Math.max(0, tx - 1)] || ty;
      const rightH = surfaceY[Math.min(cols - 1, tx + 1)] || ty;
      if (Math.abs(leftH - ty) <= 2 && Math.abs(rightH - ty) <= 2) {
        if (!this.isSpotOccupied(tx * TILE_SIZE + 4, ty * TILE_SIZE, 22)) {
          candidates.push({ tx, ty });
        }
      }
    }
    const spot = candidates.length > 0
      ? candidates[Math.floor(Math.random() * candidates.length)]
      : { tx: Math.round(cols * 0.25), ty: surfaceY[Math.round(cols * 0.25)] || 44 };

    this.worldObjects.push({
      id: `cargo_${c.id}`,
      kind: 'mission_cargo',
      missionId: c.id,
      sourcePadId: c.fromPadId,
      x: spot.tx * TILE_SIZE + 4,
      y: spot.ty * TILE_SIZE - 4.8,
      vx: 0,
      vy: 0,
      r: 5.2,
      mass: c.mass || 0.5,
      cargoStyle: c.cargoStyle || 'crashed_pod',
      explosive: Boolean(c.explosive),
      fragile: Boolean(c.fragile),
      isPassenger: false,
      attached: false,
      droppedInAir: false,
      inWater: false,
      resting: true,
      destroyed: false
    });
  }

  spawnCastawayIsland(c) {
    if (!this.world) return;
    const leftSide = Math.random() < 0.5;
    const distPx = (c.islandDistTiles || 20) * TILE_SIZE;
    const ix = leftSide ? -distPx : this.world.widthPx + distPx;
    const iy = this.world.seaLevelPx - 6;
    this.castawayIsland = {
      x: ix,
      y: iy,
      halfW: 24,
      widthPx: 48
    };
    this.worldObjects.push({
      id: `cargo_${c.id}`,
      kind: 'mission_cargo',
      missionId: c.id,
      sourcePadId: c.fromPadId,
      x: ix + 6,
      y: iy - 4.2,
      vx: 0,
      vy: 0,
      r: 4.2,
      mass: c.mass || 0.16,
      cargoStyle: 'passenger',
      explosive: false,
      fragile: false,
      isPassenger: true,
      attached: false,
      droppedInAir: false,
      inWater: false,
      resting: true,
      destroyed: false
    });
  }

  launchOrbitalSatellite() {
    const m = this.activeMission;
    if (!m || m.type !== 'satellite_launch' || m.launched) return;
    m.launched = true;
    const l = this.lander;
    const altM = this.getAltitudeMeters();
    const success = altM >= m.goalAltM;
    const sin = Math.sin(l.angle);
    const cos = Math.cos(l.angle);

    this.launchedSatellite = {
      x: l.x + sin * 11,
      y: l.y - cos * 11,
      vx: l.vx + sin * (success ? 20 : 12),
      vy: l.vy - cos * (success ? 65 : 28),
      angle: l.angle,
      success,
      life: 0
    };

    if (success) {
      this.audio.playDelivery();
      this.spawnSparkBurst(l.x, l.y - 10, '#00f5ff', 22);
      this.spawnSparkBurst(l.x, l.y - 10, '#ffcf54', 14);
      this.addPopup(l.x, l.y - 22, 'ORBITAL INSERTION!', '#00f5ff');
      this.completeActiveMission(null, 0);
    } else {
      this.audio.playWarning();
      this.addPopup(l.x, l.y - 22, `TOO LOW (${altM}M/${m.goalAltM}M)!`, '#ff3864');
      this.cb.onToast(`RELEASED BELOW ${m.goalAltM}M — SATELLITE FALLING!`, true);
      this.cb.onHudUpdate(this);
    }
  }

  checkMeteorInterceptDone() {
    const m = this.activeMission;
    if (!m || m.type !== 'meteor_intercept') return;
    if ((m.meteorsDestroyed || 0) + (m.baseHits || 0) >= (m.totalMeteors || 5)) {
      if (this.lander.landedPad?.isBase) {
        m.reward = Math.max(0, Math.round(80 * (1 - (m.baseHits || 0) / (m.totalMeteors || 5))));
        this.completeActiveMission(this.lander.landedPad, 0);
      } else {
        const pay = Math.max(0, Math.round(80 * (1 - (m.baseHits || 0) / (m.totalMeteors || 5))));
        this.cb.onToast(`ALL METEORS CLEARED! LAND AT BASE FOR ${pay} ₵`, false);
      }
      this.cb.onHudUpdate(this);
    }
  }

  updateSpecialMissions(dt) {
    // Update detached/launched satellite flight (orbit ascent OR falling back to surface!)
    if (this.launchedSatellite) {
      const sat = this.launchedSatellite;
      sat.life += dt;
      if (sat.success) {
        sat.vy -= 130 * dt;
        sat.x += sat.vx * dt;
        sat.y += sat.vy * dt;
        sat.angle *= 0.94;
        if (Math.random() < 0.75) {
          this.particles.push({
            x: sat.x,
            y: sat.y + 5,
            vx: sat.vx * 0.2 + (Math.random() - 0.5) * 14,
            vy: sat.vy * 0.2 + 35,
            life: 0.35,
            maxLife: 0.35,
            size: 1.8,
            color: Math.random() < 0.5 ? '#00f5ff' : '#ffcf54'
          });
        }
        if (sat.life > 4.5) {
          this.launchedSatellite = null;
        }
      } else {
        sat.vy += GRAVITY * dt;
        sat.x += sat.vx * dt;
        sat.y += sat.vy * dt;
        sat.angle += 2.6 * dt;
        const tx = Math.floor(sat.x / TILE_SIZE);
        const ty = Math.floor(sat.y / TILE_SIZE);
        const hitTerrain =
          this.world &&
          tx >= 0 &&
          tx < this.world.cols &&
          ty >= 0 &&
          ty < this.world.rows &&
          this.world.getTile(tx, ty) !== TILE.AIR;
        const hitWater = Boolean(this.getWaterAt(sat.x, sat.y));
        if (hitTerrain || hitWater || sat.life > 12) {
          this.spawnSparkBurst(sat.x, sat.y, '#ff3864', 24);
          this.spawnSparkBurst(sat.x, sat.y, '#ffcf54', 18);
          this.audio.playMeteorImpact();
          this.shake = 7;
          this.addPopup(sat.x, sat.y - 14, 'SATELLITE LOST!', '#ff3864');
          this.launchedSatellite = null;
          if (this.activeMission?.type === 'satellite_launch') {
            this.activeMission = null;
            this.cb.onToast('SATELLITE CRASHED ON SURFACE — CONTRACT FAILED', true);
            this.cb.onHudUpdate(this);
          }
        }
      }
    }

    const m = this.activeMission;
    if (!m || this.lander.crashed) return;
    const l = this.lander;
    const att = this.attachedObj;

    // 1. Thermal Core cooling / overheating timer
    if (m.type === 'thermal_core') {
      const coreObj = this.worldObjects.find((o) => o.kind === 'mission_cargo' && o.missionId === m.id && !o.destroyed);
      if (coreObj && (m.pickedUp || m.thermalStarted)) {
        m.thermalStarted = true;
        const carried = Boolean(att && att.id === coreObj.id && att.attached);
        const inWater = carried ? l.inWater : coreObj.inWater;
        let inWaterfall = false;
        if (this.world?.waterfalls) {
          const tx = carried ? l.x : coreObj.x;
          const ty = carried ? l.y : coreObj.y;
          inWaterfall = this.world.waterfalls.some(
            (wf) => Math.abs(tx - wf.x) < wf.width * 0.5 + 6 && ty >= wf.topY - 2 && ty <= wf.bottomY + 2
          );
        }
        if (inWater || inWaterfall) {
          m.thermalTimer = Math.min(m.thermalMax || 26, (m.thermalTimer ?? 26) + 6.5 * dt);
          if (Math.random() < 0.35) {
            this.particles.push({
              x: (carried ? l.x : coreObj.x) + (Math.random() - 0.5) * 8,
              y: (carried ? l.y : coreObj.y) - 2,
              vx: (Math.random() - 0.5) * 18,
              vy: -18 - Math.random() * 14,
              life: 0.35,
              maxLife: 0.35,
              size: 1.5,
              color: '#7df9ff'
            });
          }
        } else {
          const drain = carried ? 1.0 : 0.65;
          m.thermalTimer = Math.max(0, (m.thermalTimer ?? 26) - drain * dt);
        }

        if (m.thermalTimer <= 0) {
          coreObj.destroyed = true;
          this.spawnSparkBurst(coreObj.x, coreObj.y, '#ff3864', 28);
          this.spawnSparkBurst(coreObj.x, coreObj.y, '#ffcf54', 20);
          this.audio.playMeteorImpact();
          this.shake = 9;
          if (carried) {
            this.attachedObj = null;
            this.cargoBody.active = false;
            l.hull = 0;
            this.triggerGameOver('THERMAL CORE OVERHEATED!');
          } else {
            this.activeMission = null;
            this.addPopup(coreObj.x, coreObj.y - 14, 'CORE DETONATED SAFELY', '#ffcf54');
            this.cb.onToast('THERMAL CORE OVERHEATED ON THE GROUND — CONTRACT FAILED', true);
            this.cb.onHudUpdate(this);
          }
          return;
        }
      }
    }

    // 2. Base Meteor Intercept staggered wave spawner
    if (m.type === 'meteor_intercept' && (m.meteorsSpawned || 0) < (m.totalMeteors || 5)) {
      m.meteorCd = (m.meteorCd ?? 1.4) - dt;
      if (m.meteorCd <= 0) {
        m.meteorCd = 2.4;
        m.meteorsSpawned = (m.meteorsSpawned || 0) + 1;
        const basePad = this.world?.pads?.find((p) => p.isBase);
        if (basePad) {
          const targetX = basePad.x + (Math.random() - 0.5) * 44;
          const spawnY = Math.min(this.camera.y - 220, basePad.y - 240);
          const vx = (Math.random() - 0.5) * 26;
          const vy = 48 + Math.random() * 18;
          const tFall = Math.max(1, (basePad.y - spawnY) / vy);
          this.meteors.push({
            x: targetX - vx * tFall,
            y: spawnY,
            vx,
            vy,
            r: 4.8,
            rot: Math.random() * Math.PI * 2,
            rotSpd: (Math.random() - 0.5) * 6,
            hp: 1.4,
            maxHp: 1.4,
            isInterceptTarget: true
          });
        }
      }
    }
  }

  spawnOreNodes(count = 3, color = '#ff9d3b', hiColor = '#ffcf54') {
    this.oreNodes = [];
    if (!this.world) return;
    const { cols, rows, shorelineDist, pads } = this.world;
    const minTx = (shorelineDist || 30) + 6;
    const maxTx = cols - minTx;
    const candidates = [];

    for (let tx = minTx; tx <= maxTx; tx += 3) {
      for (let ty = 55; ty < rows - 3; ty++) {
        if (
          this.world.getTile(tx, ty) !== TILE.CAVE_FLOOR ||
          this.world.getTile(tx - 1, ty) !== TILE.CAVE_FLOOR ||
          this.world.getTile(tx + 1, ty) !== TILE.CAVE_FLOOR
        ) continue;
        if (
          this.world.getTile(tx, ty - 1) !== TILE.AIR ||
          this.world.getTile(tx, ty - 2) !== TILE.AIR ||
          this.world.getTile(tx, ty - 3) !== TILE.AIR
        ) continue;
        if (this.world.getWater && this.world.getWater(tx, ty - 1) > 0) continue;
        const nearPad = pads.some(
          (p) =>
            p.isCave &&
            tx >= (p.shelfLeft ?? p.tileX - 3) - 2 &&
            tx <= (p.shelfRight ?? p.tileX + p.tileW + 2) + 2 &&
            Math.abs(ty - p.tileY) <= 6
        );
        if (!nearPad && !this.isSpotOccupied(tx * TILE_SIZE + 4, ty * TILE_SIZE, 20)) {
          candidates.push({ tx, ty });
        }
      }
    }

    candidates.sort(() => Math.random() - 0.5);
    const chosen = [];
    for (const c of candidates) {
      if (chosen.length >= count) break;
      if (chosen.some((x) => Math.hypot(x.tx - c.tx, x.ty - c.ty) < 18)) continue;
      chosen.push(c);
    }
    for (const c of candidates) {
      if (chosen.length >= count) break;
      if (!chosen.includes(c)) chosen.push(c);
    }

    chosen.forEach((c, idx) => {
      this.oreNodes.push({
        id: `ore_${idx}_${Date.now()}`,
        x: c.tx * TILE_SIZE + 4,
        y: c.ty * TILE_SIZE,
        color,
        hiColor,
        hp: 3.5,
        maxHp: 3.5,
        hitFlash: 0,
        mined: false
      });
    });
  }

  // Water Hauling mission: submerge in ocean or pond to siphon heavy water into internal tank!
  updateWaterHaul(dt) {
    const m = this.activeMission;
    const l = this.lander;
    if (!m || m.type !== 'water_haul' || m.pickedUp || l.crashed) return;

    if (l.inWater) {
      m.waterProgress = Math.min(1, (m.waterProgress || 0) + dt / 3.0);
      if (Math.random() < 0.55) {
        this.particles.push({
          x: l.x + (Math.random() - 0.5) * 14,
          y: l.y + 8 + Math.random() * 6,
          vx: (l.x - (l.x + (Math.random() - 0.5) * 10)) * 2,
          vy: -22 - Math.random() * 18,
          life: 0.25 + Math.random() * 0.15,
          maxLife: 0.4,
          size: 1.5,
          color: '#00f5ff'
        });
      }
      if (m.waterProgress >= 1) {
        m.pickedUp = true;
        this.audio.playPickup();
        this.spawnSparkBurst(l.x, l.y, '#00f5ff', 18);
        this.addPopup(l.x, l.y - 18, 'WATER TANK FULL!', '#00f5ff');
        this.cb.onToast(`WATER SIPHONED! DELIVER HEAVY LOAD TO ${m.toName}`, false);
        this.saveRunAutoSave();
        this.cb.onHudUpdate(this);
      }
    }
  }

  // Thrill-Seeker Passenger: rewards 360° flips and zero-G coasting hang time!
  updateThrillSeeker(dt) {
    const m = this.activeMission;
    const l = this.lander;
    if (!m || m.type !== 'thrill_seeker' || !m.pickedUp || l.crashed || l.landedPad || l.landedGround || l.inWater) {
      return;
    }

    // Track cumulative rotation for 360° flips
    this.stuntTracker.spinAcc += Math.abs(l.angVel * dt);
    if (this.stuntTracker.spinAcc >= Math.PI * 1.85) {
      this.stuntTracker.spinAcc -= Math.PI * 1.85;
      m.flips = (m.flips || 0) + 1;
      m.stuntBonus = (m.stuntBonus || 0) + 4;
      this.audio.playCrystal();
      this.addPopup(l.x, l.y - 22, `FLIP x${m.flips}! +4 ₵`, '#ff59a3');
      this.spawnSparkBurst(l.x, l.y, '#ffcf54', 10);
      this.cb.onHudUpdate(this);
    }

    // Track Zero-G Hang Time (coasting airborne with both thrusters off!)
    if (!this.inputs.left && !this.inputs.right) {
      m.hangTime = (m.hangTime || 0) + dt;
      this.stuntTracker.hangAcc += dt;
      if (this.stuntTracker.hangAcc >= 1.5) {
        this.stuntTracker.hangAcc -= 1.5;
        m.stuntBonus = (m.stuntBonus || 0) + 1;
        this.addPopup(l.x, l.y - 16, 'ZERO-G HANG! +1 ₵', '#00f5ff');
        this.cb.onHudUpdate(this);
      }
    }
  }

  // Invading Forces: animate falling Alien Drop Pods AND fire plasma bolts back at nearby landers!
  updateAlienPods(dt) {
    const l = this.lander;
    if (this.alienPods && this.alienPods.length > 0) {
      for (const pod of this.alienPods) {
        if (pod.hitFlash > 0) pod.hitFlash = Math.max(0, pod.hitFlash - dt);
        if (pod.destroyed) continue;
        if (!pod.landed) {
          pod.fallY += 165 * dt;
          if (Math.random() < 0.65) {
            this.particles.push({
              x: pod.x + (Math.random() - 0.5) * 6,
              y: pod.fallY - 6,
              vx: (Math.random() - 0.5) * 20,
              vy: -30 - Math.random() * 25,
              life: 0.25 + Math.random() * 0.2,
              maxLife: 0.45,
              size: 1.8,
              color: Math.random() < 0.5 ? '#ff3864' : '#00ffaa'
            });
          }
          if (pod.fallY >= pod.y) {
            pod.fallY = pod.y;
            pod.landed = true;
            pod.fireCd = 1.1 + Math.random() * 0.6;
            this.spawnSparkBurst(pod.x, pod.y - 4, '#ff3864', 16);
            this.spawnSparkBurst(pod.x, pod.y - 4, '#00ffaa', 12);
            const dCam = Math.hypot(pod.x - this.camera.x, pod.y - this.camera.y);
            if (dCam < 260) {
              this.shake = Math.max(this.shake, 3.2);
              this.audio.playMeteorImpact();
            }
          }
          continue;
        }

        // Landed Alien Pod fires plasma bolts at nearby landers (Base pad dome shields you)
        if (!l.crashed && !(l.landedPad?.isBase)) {
          const dx = l.x - pod.x;
          const dy = l.y - (pod.y - 9);
          const dist = Math.hypot(dx, dy);
          if (dist < 170) {
            pod.fireCd = (pod.fireCd ?? 1.4) - dt;
            if (pod.fireCd <= 0) {
              pod.fireCd = 1.65 + Math.random() * 0.55;
              const ang = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.16;
              const spd = 96;
              this.alienBolts.push({
                x: pod.x,
                y: pod.y - 9,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd,
                life: 2.4
              });
              this.spawnSparkBurst(pod.x, pod.y - 9, '#b3ff4d', 4);
              this.audio.playLaser();
            }
          }
        }
      }
    }

    // Update active alien plasma bolts (terrain blocks shots; Hull Armor upgrades resist damage!)
    for (let i = this.alienBolts.length - 1; i >= 0; i--) {
      const b = this.alienBolts[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0) {
        this.alienBolts.splice(i, 1);
        continue;
      }

      if (this.world) {
        const tx = Math.floor(b.x / TILE_SIZE);
        const ty = Math.floor(b.y / TILE_SIZE);
        if (this.world.getTile(tx, ty) !== TILE.AIR) {
          this.spawnSparkBurst(b.x, b.y, '#ff3864', 5);
          this.alienBolts.splice(i, 1);
          continue;
        }
      }

      if (!l.crashed && !(l.landedPad?.isBase) && !this.runStats.chassis.stats.phaseGhost && Math.hypot(b.x - l.x, b.y - l.y) < l.radius + 3.2) {
        this.alienBolts.splice(i, 1);
        if (this.debugInfiniteHealth) {
          this.spawnSparkBurst(l.x, l.y, '#00f5ff', 6);
          continue;
        }
        const armorLvl = this.runStats.upgrades.hull || 0;
        const armorMult = Math.max(0.28, 1 - armorLvl * 0.14);
        const chDmg = this.runStats.chassis.stats.chassisDamageMult || 1.0;
        const dmg = Math.max(2, Math.round(14 * armorMult * this.runStats.damageMult * chDmg));
        l.hull = Math.max(0, l.hull - dmg);
        l.hurtTimer = 0.25;
        l.healLock = Math.max(l.healLock || 0, 1.2);
        this.shake = Math.min(6, this.shake + 2.0);
        this.spawnSparkBurst(b.x, b.y, '#ff3864', 8);
        this.spawnSparkBurst(b.x, b.y, '#b3ff4d', 5);
        this.addPopup(l.x, l.y - 14, `-${dmg} PLASMA`, '#ff3864');
        this.audio.playHit();
        if (l.hull <= 0) {
          this.triggerGameOver('DESTROYED BY ALIEN FIRE');
        }
        this.cb.onHudUpdate(this);
      }
    }
  }

  // True when no solid terrain blocks a laser beam between (x0, y0) and (x1, y1)
  hasLaserLineOfSight(x0, y0, x1, y1) {
    if (!this.world) return true;
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(3, Math.ceil(len / 6));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (t < 0.08 || t > 0.92) continue;
      const tx = Math.floor((x0 + (x1 - x0) * t) / TILE_SIZE);
      const ty = Math.floor((y0 + (y1 - y0) * t) / TILE_SIZE);
      const tile = this.world.getTile(tx, ty);
      if (tile !== TILE.AIR && tile !== TILE.PAD) return false;
    }
    return true;
  }

  // Landed or flying landers continuously laser nearby crystal outcrops (8.0s base), Alien Drop Pods (8.0s base),
  // AND Pad Infestation Tentacles (4.0s each), sped up by the Workshop Laser Amplifier upgrade!
  updateCrystalHarvest(dt) {
    const l = this.lander;
    this.harvestBeams = [];
    if (this.harvestCd > 0) {
      this.harvestCd = Math.max(0, this.harvestCd - dt);
    }
    if (this.padTentacles && this.padTentacles.length > 0) {
      for (const tent of this.padTentacles) {
        if (tent.hitFlash > 0) tent.hitFlash = Math.max(0, tent.hitFlash - dt);
        if (tent.destroyed || l.crashed) continue;
        // Squirming tentacles lash the lander's hull when close (Hull Armor resists damage!)
        const distToTent = Math.hypot(l.x - tent.x, l.y - (tent.y - tent.len * 0.45));
        if (distToTent < 24) {
          tent.lashCd = (tent.lashCd ?? 0.9) - dt;
          if (tent.lashCd <= 0) {
            tent.lashCd = 1.25 + Math.random() * 0.55;
            if (!this.debugInfiniteHealth && !this.runStats.chassis.stats.phaseGhost) {
              const armorLvl = this.runStats.upgrades.hull || 0;
              const armorMult = Math.max(0.28, 1 - armorLvl * 0.14);
              const chDmg = this.runStats.chassis.stats.chassisDamageMult || 1.0;
              const dmg = Math.max(1, Math.round(9 * armorMult * this.runStats.damageMult * chDmg));
              l.hull = Math.max(0, l.hull - dmg);
              l.hurtTimer = 0.22;
              l.healLock = Math.max(l.healLock || 0, 1.2);
              this.shake = Math.min(5, this.shake + 1.5);
              this.spawnSparkBurst(l.x, l.y, '#ff2e97', 7);
              this.spawnSparkBurst(l.x, l.y, '#b3ff4d', 4);
              this.addPopup(l.x, l.y - 16, `-${dmg} LASH`, '#ff2e97');
              this.audio.playHit();
              if (l.hull <= 0) {
                this.triggerGameOver('CRUSHED BY TENTACLES');
                return;
              }
              this.cb.onHudUpdate(this);
            }
          }
        }
      }
    }

    if (l.crashed || !this.world || l.empTimer > 0) return;

    const laserPower = (this.runStats.laserPowerMult ?? 1.0) * (this.runStats.chassis.stats.bonusLaserMult || 1.0);
    const maxTargets = this.runStats.chassis.stats.dualLaser ? 2 : 1;
    let beamsFired = 0;

    // 1) Burn off squirming tentacles on infested pad
    if (this.padTentacles.length > 0 && beamsFired < maxTargets) {
      const TENTACLE_RANGE = 64;
      const inRangeTents = this.padTentacles
        .filter((tent) => !tent.destroyed)
        .map((tent) => ({ tent, d: Math.hypot(tent.x - l.x, (tent.y - 8) - l.y) }))
        .filter((x) => x.d < TENTACLE_RANGE && this.hasLaserLineOfSight(l.x, l.y - 5, x.tent.x, x.tent.y - x.tent.len * 0.45))
        .sort((a, b) => a.d - b.d);

      for (const { tent } of inRangeTents) {
        if (beamsFired >= maxTargets) break;
        beamsFired++;
        tent.hp = Math.max(0, tent.hp - laserPower * dt);
        tent.hitFlash = 0.09;
        const prog = 1 - tent.hp / (tent.maxHp || 4.0);

        this.harvestBeams.push({
          x0: l.x,
          y0: l.y - 5,
          x1: tent.x,
          y1: tent.y - tent.len * 0.45,
          t: 0,
          life: 1,
          isCombat: true,
          progress: prog,
          targetTent: tent
        });

        if (Math.random() < 0.48) {
          this.particles.push({
            x: tent.x + (Math.random() - 0.5) * 6,
            y: tent.y - tent.len * 0.45,
            vx: (Math.random() - 0.5) * 52,
            vy: -14 - Math.random() * 40,
            life: 0.22 + Math.random() * 0.2,
            maxLife: 0.42,
            size: 1.5,
            color: Math.random() < 0.5 ? '#b3ff4d' : '#ff2e97'
          });
        }

        if (tent.hp <= 0) {
          this.destroyPadTentacle(tent);
        }
      }
    }

    // 2) Laser nearby Alien Drop Pods (8.0s base)
    if (this.alienPods.length > 0 && beamsFired < maxTargets) {
      const COMBAT_RANGE = 68;
      const inRangePods = this.alienPods
        .filter((pod) => pod.landed && !pod.destroyed)
        .map((pod) => ({ pod, d: Math.hypot(pod.x - l.x, pod.y - 7 - l.y) }))
        .filter((x) => x.d < COMBAT_RANGE && this.hasLaserLineOfSight(l.x, l.y - 5, x.pod.x, x.pod.y - 8))
        .sort((a, b) => a.d - b.d);

      for (const { pod } of inRangePods) {
        if (beamsFired >= maxTargets) break;
        beamsFired++;
        pod.hp = Math.max(0, pod.hp - laserPower * dt);
        pod.hitFlash = 0.08;
        const prog = 1 - pod.hp / (pod.maxHp || 8.0);

        this.harvestBeams.push({
          x0: l.x,
          y0: l.y - 5,
          x1: pod.x,
          y1: pod.y - 8,
          t: 0,
          life: 1,
          isCombat: true,
          progress: prog,
          targetPod: pod
        });

        if (Math.random() < 0.45) {
          this.particles.push({
            x: pod.x + (Math.random() - 0.5) * 6,
            y: pod.y - 8 + (Math.random() - 0.5) * 6,
            vx: (Math.random() - 0.5) * 55,
            vy: -15 - Math.random() * 45,
            life: 0.22 + Math.random() * 0.22,
            maxLife: 0.44,
            size: 1.5,
            color: Math.random() < 0.5 ? '#ffcf54' : '#ff3864'
          });
        }

        if (pod.hp <= 0) {
          this.destroyAlienPod(pod);
        }
      }
    }

    // 3) Mine Ore Rock Formations (during ore_mine missions)
    if (this.oreNodes.length > 0 && beamsFired < maxTargets) {
      const ORE_RANGE = 56;
      const inRangeOre = this.oreNodes
        .filter((o) => !o.mined)
        .map((o) => ({ o, d: Math.hypot(o.x - l.x, o.y - 5 - l.y) }))
        .filter((x) => x.d < ORE_RANGE && this.hasLaserLineOfSight(l.x, l.y - 5, x.o.x, x.o.y - 5))
        .sort((a, b) => a.d - b.d);

      for (const { o } of inRangeOre) {
        if (beamsFired >= maxTargets) break;
        beamsFired++;
        o.hp = Math.max(0, o.hp - laserPower * dt);
        o.hitFlash = 0.08;
        const prog = 1 - o.hp / (o.maxHp || 3.5);

        this.harvestBeams.push({
          x0: l.x,
          y0: l.y - 5,
          x1: o.x,
          y1: o.y - 5,
          t: 0,
          life: 1,
          progress: prog,
          targetOre: o
        });

        if (Math.random() < 0.45) {
          this.particles.push({
            x: o.x + (Math.random() - 0.5) * 6,
            y: o.y - 5 + (Math.random() - 0.5) * 5,
            vx: (Math.random() - 0.5) * 48,
            vy: -14 - Math.random() * 36,
            life: 0.22 + Math.random() * 0.2,
            maxLife: 0.42,
            size: 1.4,
            color: Math.random() < 0.5 ? '#ff9d3b' : '#ffcf54'
          });
        }

        if (o.hp <= 0) {
          o.mined = true;
          this.audio.playCrystal();
          this.spawnSparkBurst(o.x, o.y - 5, o.hiColor || '#ffcf54', 16);
          this.spawnSparkBurst(o.x, o.y - 5, o.color || '#ff9d3b', 12);
          const m = this.activeMission;
          if (m && m.type === 'ore_mine') {
            m.oresMined = this.oreNodes.filter((n) => n.mined).length;
            this.worldObjects.push({
              id: `cargo_${m.id}_ore_${m.oresMined}_${Date.now()}`,
              kind: 'mission_cargo',
              missionId: m.id,
              x: o.x,
              y: o.y - 4.2,
              vx: 0,
              vy: 0,
              r: 4.2,
              mass: m.mass || 0.34,
              cargoStyle: 'ore',
              oreColor: o.color || m.oreColor,
              oreHiColor: o.hiColor || m.oreHiColor,
              explosive: false,
              fragile: false,
              attached: false,
              droppedInAir: false,
              inWater: false,
              resting: true,
              destroyed: false
            });
            this.addPopup(o.x, o.y - 16, `${m.oreType || 'ORE'} CRATE DROPPED!`, o.hiColor || '#ffcf54');
            this.cb.onToast(`${m.oreType || 'ORE'} CRATE DROPPED! ATTACH & DELIVER TO ${m.toName} (+20 ₵)`, false);
            this.saveRunAutoSave();
            this.cb.onHudUpdate(this);
          }
        }
      }
    }

    // 4) Mine nearby crystal outcrops (8.0s base, faster with Laser Amplifier)
    if (beamsFired < maxTargets) {
      const HARVEST_RANGE = 46;
      const BASE_MINE_SECONDS = 8.0;
      const inRangeCrystals = this.world.props
        .filter((p) => p.type === 'crystal_cluster' && !p.harvested)
        .map((p) => ({ p, d: Math.hypot(p.x + 4 - l.x, p.y - 6 - l.y) }))
        .filter((x) => x.d < HARVEST_RANGE && this.hasLaserLineOfSight(l.x, l.y - 5, x.p.x + 4, x.p.y - 7))
        .sort((a, b) => a.d - b.d);

      for (const { p } of inRangeCrystals) {
        if (beamsFired >= maxTargets) break;
        beamsFired++;
        p.harvestProg = Math.min(1, (p.harvestProg || 0) + (laserPower / BASE_MINE_SECONDS) * dt);

        this.harvestBeams.push({
          x0: l.x,
          y0: l.y - 5,
          x1: p.x + 4,
          y1: p.y - 7,
          t: 0,
          life: 1,
          progress: p.harvestProg,
          target: p
        });

        if (Math.random() < 0.38) {
          this.particles.push({
            x: p.x + 4 + (Math.random() - 0.5) * 5,
            y: p.y - 7 + (Math.random() - 0.5) * 5,
            vx: (Math.random() - 0.5) * 44,
            vy: -14 - Math.random() * 34,
            life: 0.2 + Math.random() * 0.22,
            maxLife: 0.42,
            size: 1.3,
            color: Math.random() < 0.5 ? '#00f5ff' : '#ff59a3'
          });
        }

        if (p.harvestProg >= 1) {
          p.harvested = true;
          this.runStats.crystals += 1;
          this.runStats.crystalsCollected += 1;
          this.audio.playCrystal();
          this.addPopup(p.x + 4, p.y - 12, '+1 ◆', '#00f5ff');
          this.spawnSparkBurst(p.x + 4, p.y - 6, '#ff59a3', 16);
          this.spawnSparkBurst(p.x + 4, p.y - 6, '#00f5ff', 10);
          this.saveRunAutoSave();
          this.cb.onHudUpdate(this);
        }
      }
    }

    if (beamsFired > 0 && this.harvestCd <= 0) {
      this.harvestCd = 0.5;
      this.audio.playLaser();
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
  spawnThrusterParticles(l, power, boosting = false) {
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
        color: boosting
          ? (Math.random() < 0.45 ? '#ff9d3b' : Math.random() < 0.8 ? '#ffcf54' : '#ff5938')
          : (Math.random() < 0.45 ? PALETTE.flameMid : Math.random() < 0.7 ? PALETTE.flameOuter : '#c7d5e2')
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

  spawnAtomicBlast(x, y) {
    this.atomicBlasts.push({
      x,
      y,
      t: 0,
      duration: 6.0,
      seed: Math.random() * 100,
      emberAcc: 0,
      shockwaveHitLander: Boolean(this.lander?.crashed)
    });
    this.shake = Math.max(this.shake, 22);
    this.audio.playCrash();
    if (this.audio.playMeteorImpact) this.audio.playMeteorImpact();

    // Intense initial shockwave sparks & rising fiery debris
    this.spawnSparkBurst(x, y, '#ffffff', 30);
    this.spawnSparkBurst(x, y, '#fff066', 36);
    this.spawnSparkBurst(x, y, '#ff7b24', 42);
    this.spawnSparkBurst(x, y, '#ff2e63', 28);

    // Ground-skimming shockwave dust jets
    for (let i = 0; i < 28; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      const spd = 45 + Math.random() * 115;
      this.particles.push({
        x: x + dir * (4 + Math.random() * 12),
        y: y - Math.random() * 6,
        vx: dir * spd,
        vy: -(6 + Math.random() * 24),
        life: 0.7 + Math.random() * 0.9,
        maxLife: 1.6,
        size: 1.5 + Math.random() * 2.2,
        color: Math.random() < 0.45 ? '#ffd480' : '#ff8c42'
      });
    }
  }

  updateAtomicBlasts(dt) {
    if (!this.atomicBlasts || this.atomicBlasts.length === 0) return;
    for (let i = this.atomicBlasts.length - 1; i >= 0; i--) {
      const b = this.atomicBlasts[i];
      b.t += dt;

      // Expanding atomic shockwave throws & damages the lander relative to distance from ground zero
      if (!b.shockwaveHitLander && this.lander && !this.lander.crashed && b.t <= 1.85) {
        const sp = Math.min(1, b.t / 1.7);
        const shockR = 14 + (1 - Math.pow(1 - sp, 2.4)) * 320;
        const l = this.lander;
        const dx = l.x - b.x;
        const dy = l.y - b.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= shockR) {
          b.shockwaveHitLander = true;
          const maxBlastDist = 340;
          const factor = Math.max(0, 1 - dist / maxBlastDist);
          if (factor > 0.02) {
            const shelterMult = this.hasBlastLineOfSight(b.x, b.y, l.x, l.y) ? 1.0 : 0.55;
            const nx = dist > 2 ? dx / dist : 0;
            const ny = dist > 2 ? dy / dist : -1;

            if (!this.runStats.chassis.stats.phaseGhost) {
              // Catapult the lander away from the blast & launch it off any pad/ground
              if (l.landedPad || l.landedGround) {
                l.y -= 4;
              }
              l.landedPad = null;
              l.landedGround = false;
              const throwSpd = (135 + Math.pow(factor, 0.7) * 210) * shelterMult;
              l.vx += nx * throwSpd;
              l.vy += ny * throwSpd - (55 + factor * 95) * shelterMult;
              l.angVel += (nx >= 0 ? 1 : -1) * (5.5 + factor * 11.5) * shelterMult;
            }

            if (this.debugInfiniteHealth) {
              l.hull = l.maxHull;
              this.addPopup(l.x, l.y - 16, 'SHOCKWAVE (GOD)', '#00f5ff');
            } else if (!this.runStats.chassis.stats.phaseGhost) {
              const rawDmg = (8 + Math.pow(factor, 1.35) * 115) * shelterMult;
              const dmg = Math.max(5, Math.round(rawDmg * this.runStats.damageMult));
              l.hull = Math.max(0, l.hull - dmg);
              l.hurtTimer = 0.6;
              l.healLock = Math.max(l.healLock || 0, 2.8);
              this.shake = Math.max(this.shake, 5 + factor * 10);
              this.spawnSparkBurst(l.x, l.y, '#ff9d3b', Math.round(8 + factor * 18));
              this.addPopup(l.x, l.y - 16, `SHOCKWAVE -${dmg} HULL`, '#ff6b35');
              this.audio.playHit();
              if (l.hull <= 0) {
                this.triggerGameOver('DESTROYED BY ATOMIC SHOCKWAVE', 1800, { atomicTriggered: true });
              }
            }
            this.cb.onHudUpdate(this);
          }
        }
      }

      // Spawn rising incandescent embers & fallout ash while the mushroom cloud billows
      if (b.t < 4.2) {
        b.emberAcc += dt * 36;
        while (b.emberAcc >= 1) {
          b.emberAcc -= 1;
          const rise = 1 - Math.pow(1 - Math.min(1, b.t / 3.2), 3);
          const stemH = 14 + rise * 128;
          const capRx = 18 + Math.min(1, Math.max(0, (b.t - 0.1) / 2.6)) * 72;
          const fromCap = Math.random() < 0.65;
          const px = fromCap
            ? b.x + (Math.random() - 0.5) * capRx * 1.85
            : b.x + (Math.random() - 0.5) * 26;
          const py = fromCap
            ? b.y - stemH + (Math.random() - 0.5) * 26
            : b.y - Math.random() * stemH;
          const isHot = b.t < 2.8 && Math.random() < 0.65;
          this.particles.push({
            x: px,
            y: py,
            vx: (px - b.x) * (fromCap ? 0.35 : 0.08) + (Math.random() - 0.5) * 14,
            vy: fromCap ? -(8 + Math.random() * 22) : -(24 + Math.random() * 34),
            life: 0.8 + Math.random() * 1.1,
            maxLife: 1.9,
            size: isHot ? (1.0 + Math.random() * 1.4) : (1.6 + Math.random() * 2.2),
            color: isHot
              ? (Math.random() < 0.45 ? '#fff38a' : '#ff8a2b')
              : (Math.random() < 0.5 ? '#755068' : '#3d243b')
          });
        }
      }

      if (b.t >= b.duration) {
        this.atomicBlasts.splice(i, 1);
      }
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
    // Ambient floating surface pollen / cave bioluminescent spores / cosmic stardust — full zoomed viewport, open air only!
    const zoom = Math.max(0.28, this.camera.zoom || 1.0);
    const viewW = this.renderer.vw / zoom;
    const viewH = this.renderer.vh / zoom;
    const maxParticles = Math.min(190, Math.round(95 / Math.sqrt(zoom)));
    const spawnChance = Math.min(0.75, 0.28 / zoom);

    if (this.world && this.particles.length < maxParticles && Math.random() < spawnChance) {
      for (let tries = 0; tries < 4; tries++) {
        const px = this.camera.x + (Math.random() - 0.5) * viewW;
        const py = this.camera.y + (Math.random() - 0.5) * viewH;
        const tx = Math.floor(px / TILE_SIZE);
        const ty = Math.floor(py / TILE_SIZE);
        if (this.world.getTile(tx, ty) !== TILE.AIR) continue;

        const inCave = py > 46 * TILE_SIZE;
        // Fade out & stop spawning atmospheric particles as altitude climbs toward space!
        if (!inCave) {
          const atmoChance = Math.max(0, Math.min(1, (py + 100) / 240));
          if (atmoChance <= 0.02 || Math.random() > atmoChance) continue;
        }
        this.particles.push({
          ambient: true,
          x: px,
          y: py,
          vx: inCave ? (Math.random() - 0.5) * 8 : this.world.surfaceWind * 0.6,
          vy: inCave ? -(4 + Math.random() * 8) : 5 + Math.random() * 6,
          life: 1.8 + Math.random() * 1.4,
          maxLife: 3.0,
          size: 0.55,
          color: inCave
            ? (Math.random() < 0.5 ? '#6ef3ff' : '#9bf54c')
            : '#d8ff9e'
        });
        break;
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      if (p.gravity) {
        p.vy += p.gravity * dt;
      }
      if (p.swayPhase !== undefined) {
        p.swayPhase += dt * 5.2;
        p.vx += Math.sin(p.swayPhase) * 28 * dt;
        p.vx *= Math.pow(0.45, dt);
        p.vy = Math.min(p.vy, 24);
      }
      if (p.rotSpd) {
        p.rot = (p.rot || 0) + p.rotSpd * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // Remove ambient or surface dust particles immediately if they drift into solid terrain or water
      if ((p.ambient || p.isDust) && this.world) {
        const tx = Math.floor(p.x / TILE_SIZE);
        const ty = Math.floor(p.y / TILE_SIZE);
        if (this.world.getTile(tx, ty) !== TILE.AIR) {
          this.particles.splice(i, 1);
          continue;
        }
        if (p.isDust) {
          const cx = Math.max(0, Math.min(this.world.cols - 1, tx));
          const surfPx = (this.world.surfaceY?.[cx] ?? 48) * TILE_SIZE;
          if (p.y >= surfPx - 1 || p.y >= this.world.seaLevelPx - 1 || this.getWaterAt(p.x, p.y)) {
            this.particles.splice(i, 1);
            continue;
          }
        }
      }

      // Let coconuts bounce softly off beach sand / ground!
      if (p.bounce && this.world) {
        const tx = Math.floor(p.x / TILE_SIZE);
        const ty = Math.floor((p.y + p.size) / TILE_SIZE);
        if (this.world.getTile(tx, ty) !== TILE.AIR && p.vy > 0) {
          p.y = ty * TILE_SIZE - p.size;
          p.vy = -p.vy * 0.42;
          p.vx *= 0.68;
          p.rotSpd *= 0.65;
        }
      }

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
