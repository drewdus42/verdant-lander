// Roguelike Lander Chassis, Perks, Hangar Workshop Upgrades, Meta-Save & Auto-Save

const META_KEY = 'verdant_lander_meta_v2';
const AUTOSAVE_KEY = 'verdant_lander_autosave_v1';

export const CHASSIS_LIST = [
  {
    id: 'sparrow',
    name: 'MK-1 SPARROW',
    tag: 'STARTER',
    desc: 'Agile all-rounder with steady dual thrusters and forgiving landing struts.',
    costCrystals: 0,
    stats: {
      thrust: 146,
      maxFuel: 100,
      fuelBurn: 15.5,
      maxHull: 100,
      safeSpeed: 54,
      safeAngle: 0.44,
      turnRate: 2.8,
      cargoMassFactor: 1.0
    }
  },
  {
    id: 'dart',
    name: 'MK-2 VALKYRIE PRIME',
    tag: 'AEROSPACE',
    desc: 'Gull-wing dropship with spherical cryo-tanks, thrifty burn & built-in floodlight.',
    uniqueBuff: { name: 'PLASMA MINING RIG', desc: '+50% crystal mining & combat laser power' },
    costCrystals: 10,
    stats: {
      thrust: 162,
      maxFuel: 100,
      fuelBurn: 12.2,
      maxHull: 85,
      safeSpeed: 54,
      safeAngle: 0.50,
      turnRate: 3.4,
      cargoMassFactor: 1.0,
      bonusLight: 1,
      bonusLaserMult: 1.5
    }
  },
  {
    id: 'mantis',
    name: 'MK-3 CENTURION',
    tag: 'ASSAULT',
    desc: 'Armored assault dropship with shoulder pauldrons, dual laser array, and forgiving shock struts.',
    uniqueBuff: { name: 'DUAL LASER ARRAY', desc: 'Fires 2 laser beams simultaneously at nearby targets' },
    costCrystals: 20,
    stats: {
      thrust: 154,
      maxFuel: 118,
      fuelBurn: 14.0,
      maxHull: 105,
      safeSpeed: 66,
      safeAngle: 0.62,
      turnRate: 3.3,
      cargoMassFactor: 0.9,
      bonusGyro: 0.25,
      dualLaser: true
    }
  },
  {
    id: 'saucer',
    name: 'MK-4 STINGRAY',
    tag: 'GLIDE WING',
    desc: 'Cobalt-and-silver delta wing with ultra-thrifty thrusters, magnetic scoop, and silk-smooth gyro.',
    uniqueBuff: { name: 'ZERO-G GLIDE FIELD', desc: 'Experiences 50% less gravity pull when unladen with cargo' },
    costCrystals: 30,
    stats: {
      thrust: 152,
      maxFuel: 135,
      fuelBurn: 10.6,
      maxHull: 110,
      safeSpeed: 58,
      safeAngle: 0.55,
      turnRate: 3.0,
      cargoMassFactor: 0.85,
      bonusGyro: 0.35,
      bonusScoop: 24,
      unladenGravityMult: 0.5
    }
  },
  {
    id: 'crab',
    name: 'MK-5 GOLIATH RIG',
    tag: 'MINING RIG',
    desc: 'Heavy industrial rig with radiator fins, exposed winch drum, massive hull & built-in floodlight.',
    uniqueBuff: { name: 'MAG-WINCH LIFTER', desc: 'Carried cargo, relics & boulders weigh 65% less' },
    costCrystals: 40,
    stats: {
      thrust: 166,
      maxFuel: 150,
      fuelBurn: 16.2,
      maxHull: 175,
      safeSpeed: 64,
      safeAngle: 0.52,
      turnRate: 2.45,
      cargoMassFactor: 0.35,
      bonusLight: 1,
      bonusCrystalChance: 0.45
    }
  },
  {
    id: 'valkyrie',
    name: 'MK-6 SOLAR SAUCER',
    tag: 'PROTOTYPE',
    desc: 'Retro-synth flying saucer with high thrust, dual-tier floodlight, crystal radar, and +20% ₵ pay.',
    uniqueBuff: { name: 'AEGIS PHASE SHIELD', desc: '-35% hull damage from impacts, alien fire & tentacles' },
    costCrystals: 50,
    stats: {
      thrust: 176,
      maxFuel: 145,
      fuelBurn: 12.5,
      maxHull: 135,
      safeSpeed: 62,
      safeAngle: 0.56,
      turnRate: 3.5,
      cargoMassFactor: 0.65,
      bonusLight: 2,
      bonusRadar: true,
      bonusPayoutMult: 1.2,
      chassisDamageMult: 0.65
    }
  },
  {
    id: 'spectral',
    name: 'MK-7 SPECTRAL',
    tag: 'PHASE GHOST',
    desc: 'Translucent neon-mint stealth craft that phases through lasers, meteors, waterfalls, water drag & collision damage.',
    uniqueBuff: { name: 'SPECTRAL PHASE', desc: 'Immune to collision damage, tentacles, water drag & waterfalls; alien lasers & meteors pass right through' },
    costCrystals: 60,
    stats: {
      thrust: 182,
      maxFuel: 155,
      fuelBurn: 11.8,
      maxHull: 120,
      safeSpeed: 64,
      safeAngle: 0.60,
      turnRate: 3.6,
      cargoMassFactor: 0.60,
      bonusLight: 2,
      bonusRadar: true,
      bonusScoop: 28,
      bonusGyro: 0.35,
      phaseGhost: true
    }
  },
  {
    id: 'tarantula',
    name: 'MK-8 TARANTULA',
    tag: 'SHOCK WALKER',
    desc: 'Charcoal-and-amber arachnid lander with four articulated shock legs built to absorb brutal landings.',
    uniqueBuff: { name: 'ARACHNID SHOCK LEGS', desc: 'Legs absorb +40% faster impacts & take 50% less collision damage' },
    costCrystals: 70,
    stats: {
      thrust: 174,
      maxFuel: 160,
      fuelBurn: 13.0,
      maxHull: 165,
      safeSpeed: 90,
      safeAngle: 0.72,
      turnRate: 3.1,
      cargoMassFactor: 0.55,
      bonusLight: 2,
      impactDamageMult: 0.5
    }
  },
  {
    id: 'phantasm',
    name: 'MK-9 PHANTASM',
    tag: 'VOID WRAITH',
    desc: 'Indigo-and-violet hooded stealth craft that can phase-warp directly to another landing pad when unladen.',
    uniqueBuff: { name: 'PAD PHASE WARP', desc: 'Press T or tap WARP PAD to teleport to another pad when not carrying anything' },
    costCrystals: 80,
    stats: {
      thrust: 184,
      maxFuel: 155,
      fuelBurn: 11.4,
      maxHull: 130,
      safeSpeed: 64,
      safeAngle: 0.58,
      turnRate: 3.7,
      cargoMassFactor: 0.60,
      bonusLight: 2,
      bonusRadar: true,
      bonusGyro: 0.35,
      padTeleport: true
    }
  }
];

export const PERK_POOL = [
  {
    id: 'overclock',
    name: 'OVERCLOCK NOZZLES',
    tag: 'THRUST',
    boon: '+38% thruster power for effortless climbs',
    curse: '+22% fuel burn rate',
    desc: '+38% thruster power, but +22% fuel burn rate.',
    apply: (run) => { run.thrustMult *= 1.38; run.burnMult *= 1.22; }
  },
  {
    id: 'cryo_fuel',
    name: 'CRYO FUEL CELLS',
    tag: 'FUEL',
    boon: '+55 max fuel & -22% fuel burn',
    curse: '-16% thruster power',
    desc: '+55 max fuel & -22% fuel burn, but -16% thrust.',
    apply: (run) => { run.bonusFuel += 55; run.burnMult *= 0.78; run.thrustMult *= 0.84; }
  },
  {
    id: 'titanium_legs',
    name: 'TITANIUM STRUTS',
    tag: 'LANDING',
    boon: '+28 safe landing speed & -35% impact damage',
    curse: '-22% turn rate',
    desc: '+28 safe landing speed & -35% impact damage, but -22% turn rate.',
    apply: (run) => { run.safeSpeedBonus += 28; run.damageMult *= 0.65; run.gyroBonus -= 0.22; }
  },
  {
    id: 'gyro_core',
    name: 'HYPER GYROS',
    tag: 'CONTROL',
    boon: '+65% turn rate & razor-sharp rotation',
    curse: '-25 max hull integrity',
    desc: '+65% turn rate & snap, but -25 max hull.',
    apply: (run) => { run.gyroBonus += 0.65; run.bonusHull -= 25; }
  },
  {
    id: 'floodlight',
    name: 'PRISM FLOODLIGHT',
    tag: 'CAVES',
    boon: 'Wide cave spotlight beam + crystal radar pips',
    curse: '+16% fuel burn rate',
    desc: 'Wide cave spotlight & crystal radar, but +16% fuel burn.',
    apply: (run) => { run.perks.floodlight = true; run.perks.radar = true; run.burnMult *= 1.16; }
  },
  {
    id: 'mag_scoop',
    name: 'MAGNETIC SCOOP',
    tag: 'CRYSTALS',
    boon: '3× crystal pull radius & +65% bonus +1◆ chance',
    curse: '+35% carried cargo weight',
    desc: '3× crystal scoop & +65% bonus crystal chance, but +35% cargo weight.',
    apply: (run) => { run.scoopRadius += 38; run.bonusCrystalChance += 0.65; run.cargoMassMult *= 1.35; }
  },
  {
    id: 'shock_bay',
    name: 'GEL CARGO BAY',
    tag: 'CARGO',
    boon: '-55% cargo weight & fragile bump protection',
    curse: '-12 safe landing speed',
    desc: '-55% cargo weight & shock protection, but -12 safe landing speed.',
    apply: (run) => { run.perks.shockBay = true; run.cargoMassMult *= 0.45; run.safeSpeedBonus -= 12; }
  },
  {
    id: 'ablative_plating',
    name: 'ABLATIVE PLATING',
    tag: 'SHIELD',
    boon: '+65 max hull & -40% reentry heat damage',
    curse: '-12% thruster power',
    desc: '+65 max hull & -40% reentry heat, but -12% thrust.',
    apply: (run) => {
      run.bonusHull += 65;
      run.healNow = (run.healNow || 0) + 65;
      run.heatShieldMult = (run.heatShieldMult ?? 1.0) * 0.6;
      run.thrustMult *= 0.88;
    }
  },
  {
    id: 'blood_contract',
    name: 'BLOOD CONTRACT',
    tag: 'CREDITS',
    boon: '+55% ₵ payout on every completed mission',
    curse: '+30% hull collision damage',
    desc: '+55% ₵ payout on all missions, but +30% hull damage.',
    apply: (run) => { run.payoutMult *= 1.55; run.damageMult *= 1.3; }
  },
  {
    id: 'overcharged_laser',
    name: 'OVERCHARGED LASER',
    tag: 'LASER',
    boon: '+75% crystal mining & combat laser power',
    curse: '-25 max fuel capacity',
    desc: '+75% mining & combat laser power, but -25 max fuel.',
    apply: (run) => { run.laserPowerMult = (run.laserPowerMult ?? 1.0) * 1.75; run.bonusFuel -= 25; }
  },
  {
    id: 'point_defense',
    name: 'POINT-DEFENSE LASER',
    tag: 'DEFENSE',
    boon: 'Auto-lasers incoming meteors out of the sky',
    curse: '-35% crystal mining & combat laser speed',
    desc: 'Auto-shoots incoming meteors with your laser, but -35% laser mining speed.',
    apply: (run) => {
      run.perks.pointDefense = true;
      run.laserPowerMult = (run.laserPowerMult ?? 1.0) * 0.65;
    }
  },
  {
    id: 'afterburner',
    name: 'AFTERBURNER BOOST',
    tag: 'THRUST',
    boon: 'Hold Shift / A / slide up on thrusters for 2× thrust',
    curse: '1.5× fuel draw while boosting',
    desc: 'Hold Shift, Gamepad A, or push up on thruster buttons for 2× thrust at 1.5× fuel draw.',
    apply: (run) => {
      run.perks.afterburner = true;
    }
  },
  {
    id: 'faraday',
    name: 'FARADAY MESH',
    tag: 'SHIELD',
    boon: 'Immune to Electrical Storm EMP outages & -25% reentry heat',
    curse: '-12% thruster power',
    desc: 'Immune to Electrical Storm EMPs & -25% reentry heat, but -12% thrust.',
    apply: (run) => {
      run.perks.faraday = true;
      run.heatShieldMult = (run.heatShieldMult ?? 1.0) * 0.75;
      run.thrustMult *= 0.88;
    }
  },
  {
    id: 'parachute',
    name: 'DROGUE PARACHUTE',
    tag: 'LANDING',
    boon: 'Deployable chute slows descent once per flight (auto-repacks on landing)',
    curse: '-10% thruster power',
    desc: 'Deployable chute slows descent once per flight, but -10% thrust.',
    apply: (run) => {
      run.perks.parachute = true;
      run.thrustMult *= 0.90;
    }
  }
];

export const WORKSHOP_UPGRADES = [
  {
    id: 'thrust',
    name: 'THRUSTER TUNING',
    desc: '+12% engine thrust',
    baseCost: 70,
    stepCost: 55,
    maxLevel: 5,
    getLevel: (run) => run.upgrades.thrust,
    buy: (run) => { run.upgrades.thrust++; run.thrustMult += 0.12; }
  },
  {
    id: 'fuel',
    name: 'AUX FUEL TANK',
    desc: '+28 max fuel & refill',
    baseCost: 65,
    stepCost: 50,
    maxLevel: 5,
    getLevel: (run) => run.upgrades.fuel,
    buy: (run) => { run.upgrades.fuel++; run.bonusFuel += 28; }
  },
  {
    id: 'efficiency',
    name: 'FUEL INJECTORS',
    desc: '-10% fuel burn rate',
    baseCost: 75,
    stepCost: 55,
    maxLevel: 4,
    getLevel: (run) => run.upgrades.efficiency,
    buy: (run) => { run.upgrades.efficiency++; run.burnMult *= 0.90; }
  },
  {
    id: 'hull',
    name: 'HULL ARMOR',
    desc: '+25 max hull, -14% alien/tentacle dmg & EMP',
    baseCost: 70,
    stepCost: 55,
    maxLevel: 5,
    getLevel: (run) => run.upgrades.hull,
    buy: (run) => { run.upgrades.hull++; run.bonusHull += 25; }
  },
  {
    id: 'struts',
    name: 'LANDING STRUTS',
    desc: '+10 safe landing speed',
    baseCost: 60,
    stepCost: 50,
    maxLevel: 4,
    getLevel: (run) => run.upgrades.struts,
    buy: (run) => { run.upgrades.struts++; run.safeSpeedBonus += 10; }
  },
  {
    id: 'light',
    name: 'CAVE FLOODLIGHT',
    desc: 'Unlocks & widens cave spotlight beam',
    baseCost: 55,
    stepCost: 45,
    maxLevel: 4,
    getLevel: (run) => run.upgrades.light,
    buy: (run) => { run.upgrades.light++; run.lightLevel++; }
  },
  {
    id: 'turnRate',
    name: 'RCS GYROS',
    desc: '+18% turn rate & rotation snap',
    baseCost: 55,
    stepCost: 45,
    maxLevel: 4,
    getLevel: (run) => run.upgrades.turnRate || 0,
    buy: (run) => {
      run.upgrades.turnRate = (run.upgrades.turnRate || 0) + 1;
      run.gyroBonus += 0.18;
    }
  },
  {
    id: 'ablative',
    name: 'ABLATIVE SHIELD',
    desc: '-22% atmospheric reentry heat damage',
    baseCost: 55,
    stepCost: 50,
    maxLevel: 4,
    getLevel: (run) => run.upgrades.ablative || 0,
    buy: (run) => {
      run.upgrades.ablative = (run.upgrades.ablative || 0) + 1;
      run.heatShieldMult = (run.heatShieldMult ?? 1.0) * 0.78;
    }
  },
  {
    id: 'laser',
    name: 'LASER AMPLIFIER',
    desc: '+35% crystal mining & combat laser power',
    baseCost: 60,
    stepCost: 50,
    maxLevel: 4,
    getLevel: (run) => run.upgrades.laser || 0,
    buy: (run) => {
      run.upgrades.laser = (run.upgrades.laser || 0) + 1;
      run.laserPowerMult = (run.laserPowerMult ?? 1.0) * 1.35;
    }
  }
];

export const DEFAULT_KEY_BINDS = {
  steerLeft: ['ArrowLeft', 'KeyA'],
  steerRight: ['ArrowRight', 'KeyD'],
  thrustBoth: ['KeyW'],
  zoomIn: ['ArrowUp'],
  zoomOut: ['ArrowDown'],
  boost: ['ShiftLeft', 'ShiftRight'],
  winch: ['Space'],
  chute: ['ControlLeft', 'ControlRight'],
  recenter: ['KeyC'],
  base: ['KeyB'],
  pause: ['Escape', 'KeyP']
};

export const DEFAULT_PAD_BINDS = {
  thrustLeft: 4,
  thrustRight: 5,
  boost: 0,
  winch: 2,
  chute: 3,
  recenter: 10,
  pause: 9
};

function mergeKeyBinds(saved) {
  const out = {};
  const migratingZoom = saved && saved.zoomIn === undefined;
  for (const [k, def] of Object.entries(DEFAULT_KEY_BINDS)) {
    const val = saved?.[k];
    let list = Array.isArray(val) && val.length > 0 ? [...val] : [...def];
    if (migratingZoom && k === 'thrustBoth') {
      list = list.filter((c) => c !== 'ArrowUp');
      if (list.length === 0) list = [...def];
    }
    out[k] = list;
  }
  return out;
}

function mergePadBinds(saved) {
  const out = {};
  for (const [k, def] of Object.entries(DEFAULT_PAD_BINDS)) {
    const val = saved?.[k];
    out[k] = typeof val === 'number' && Number.isInteger(val) && val >= 0 ? val : def;
  }
  return out;
}

export function loadMetaSave() {
  try {
    const raw = localStorage.getItem(META_KEY) || localStorage.getItem('verdant_lander_meta_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        bestSector: parsed.bestSector || 1,
        totalDeliveries: parsed.totalDeliveries || 0,
        debugUnlocked: Boolean(parsed.debugUnlocked),
        settings: {
          muted: Boolean(parsed.settings?.muted),
          musicVol: typeof parsed.settings?.musicVol === 'number'
            ? parsed.settings.musicVol
            : (parsed.settings?.muted ? 0 : 0.75),
          sfxVol: typeof parsed.settings?.sfxVol === 'number'
            ? parsed.settings.sfxVol
            : (parsed.settings?.muted ? 0 : 0.8),
          invertBumpers: Boolean(parsed.settings?.invertBumpers),
          invertTriggers: Boolean(parsed.settings?.invertTriggers),
          invertStickPan: Boolean(parsed.settings?.invertStickPan),
          touchControlsOverride: ['auto', 'show', 'hide'].includes(parsed.settings?.touchControlsOverride)
            ? parsed.settings.touchControlsOverride
            : 'auto',
          cameraZoom: typeof parsed.settings?.cameraZoom === 'number'
            ? Math.max(0.28, Math.min(1.85, parsed.settings.cameraZoom))
            : 1.0,
          keyBinds: mergeKeyBinds(parsed.settings?.keyBinds),
          padBinds: mergePadBinds(parsed.settings?.padBinds)
        }
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    bestSector: 1,
    totalDeliveries: 0,
    debugUnlocked: false,
    settings: {
      muted: false,
      musicVol: 0.75,
      sfxVol: 0.8,
      invertBumpers: false,
      invertTriggers: false,
      invertStickPan: false,
      touchControlsOverride: 'auto',
      cameraZoom: 1.0,
      keyBinds: mergeKeyBinds(null),
      padBinds: mergePadBinds(null)
    }
  };
}

export function saveMeta(meta) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // ignore storage errors
  }
}

export function loadAutoSave() {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !data.runStats || !data.worldSeed || !data.lander) return null;
    return data;
  } catch {
    return null;
  }
}

export function writeAutoSave(snapshot) {
  try {
    localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore storage errors
  }
}

export function clearAutoSave() {
  try {
    localStorage.removeItem(AUTOSAVE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function computeReviveCost() {
  // Flat crystal cost for respawns (never scales up)
  return 5;
}

export function createInitialRunStats() {
  // Every new run always starts with the MK-1 SPARROW!
  const ch = CHASSIS_LIST[0];
  return {
    chassisId: ch.id,
    chassis: ch,
    ownedChassis: [ch.id],
    sector: 1,
    credits: 0,
    crystals: 0,
    totalEarned: 0,
    deliveriesCompleted: 0,
    crystalsCollected: 0,
    revivesUsed: 0,
    sectorDeliveries: 0,
    sectorQuota: 3,
    thrustMult: 1.0,
    burnMult: 1.0,
    bonusFuel: 0,
    bonusHull: 0,
    safeSpeedBonus: 0,
    damageMult: 1.0,
    heatShieldMult: 1.0,
    laserPowerMult: 1.0,
    gyroBonus: 0,
    scoopRadius: 16,
    bonusCrystalChance: 0,
    cargoMassMult: ch.stats.cargoMassFactor,
    payoutMult: 1.0,
    lightLevel: ch.stats.bonusLight || 0,
    perks: {},
    perkList: [],
    upgrades: {
      thrust: 0,
      fuel: 0,
      efficiency: 0,
      hull: 0,
      struts: 0,
      light: 0,
      turnRate: 0,
      ablative: 0,
      laser: 0
    }
  };
}

export function rollPerkChoices(runStats, count = 3) {
  const available = PERK_POOL.filter((p) => {
    if (['floodlight', 'shock_bay', 'eco_burn'].includes(p.id) && runStats.perkList.includes(p.id)) {
      return false;
    }
    return true;
  });
  const pool = [...available];
  const picks = [];
  while (picks.length < count && pool.length > 0) {
    const i = Math.floor(Math.random() * pool.length);
    picks.push(pool.splice(i, 1)[0]);
  }
  return picks;
}
