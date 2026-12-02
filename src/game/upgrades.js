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
    name: 'MK-2 CRYSTAL DART',
    tag: 'CAVE RACER',
    desc: 'Ultra-nimble delta-wing cave specialist with thrifty burn and built-in floodlight.',
    costCrystals: 20,
    stats: {
      thrust: 162,
      maxFuel: 100,
      fuelBurn: 12.2,
      maxHull: 85,
      safeSpeed: 54,
      safeAngle: 0.50,
      turnRate: 3.4,
      cargoMassFactor: 1.1,
      bonusLight: 1
    }
  },
  {
    id: 'mantis',
    name: 'MK-3 NEON MANTIS',
    tag: 'ACROBAT',
    desc: 'Twin-boom gull-wing lander with long shock struts and ultra-forgiving touchdown tolerance.',
    costCrystals: 40,
    stats: {
      thrust: 154,
      maxFuel: 118,
      fuelBurn: 14.0,
      maxHull: 105,
      safeSpeed: 66,
      safeAngle: 0.62,
      turnRate: 3.3,
      cargoMassFactor: 0.9,
      bonusGyro: 0.25
    }
  },
  {
    id: 'saucer',
    name: 'MK-4 SOLAR SAUCER',
    tag: 'CRUISER',
    desc: 'Retro-synth flying saucer with ultra-thrifty thrusters, magnetic scoop, and silk-smooth gyro.',
    costCrystals: 80,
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
      bonusScoop: 24
    }
  },
  {
    id: 'crab',
    name: 'MK-5 ORBITAL CRAB',
    tag: 'MINING RIG',
    desc: 'Heavy grapple-claw cavern hauler with massive hull, built-in floodlight, and bonus crystal yields.',
    costCrystals: 160,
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
    name: 'MK-6 VALKYRIE RING',
    tag: 'PROTOTYPE',
    desc: 'Halo-ring prestige courier with high thrust, dual-tier floodlight, crystal radar, and +20% CR pay.',
    costCrystals: 320,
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
      bonusPayoutMult: 1.2
    }
  }
];

export const PERK_POOL = [
  {
    id: 'overclock',
    name: 'OVERCLOCK NOZZLES',
    tag: 'THRUST',
    desc: '+22% thruster power for effortless heavy-cargo climbs.',
    apply: (run) => { run.thrustMult *= 1.22; }
  },
  {
    id: 'cryo_fuel',
    name: 'CRYO FUEL CELLS',
    tag: 'FUEL',
    desc: '+35 max fuel and -16% fuel consumption.',
    apply: (run) => { run.bonusFuel += 35; run.burnMult *= 0.84; }
  },
  {
    id: 'titanium_legs',
    name: 'TITANIUM STRUTS',
    tag: 'LANDING',
    desc: '+35% safe touchdown speed tolerance and -30% impact damage.',
    apply: (run) => { run.safeSpeedBonus += 18; run.damageMult *= 0.7; }
  },
  {
    id: 'gyro_core',
    name: 'GYRO STABILIZER',
    tag: 'CONTROL',
    desc: 'Crisper rotation control in narrow caves.',
    apply: (run) => { run.gyroBonus += 0.45; }
  },
  {
    id: 'floodlight',
    name: 'PRISM FLOODLIGHT',
    tag: 'CAVES',
    desc: 'Wide cave spotlight beam plus crystal proximity radar pips.',
    apply: (run) => { run.perks.floodlight = true; run.perks.radar = true; }
  },
  {
    id: 'mag_scoop',
    name: 'MAGNETIC SCOOP',
    tag: 'CRYSTALS',
    desc: 'Pulls crystals from 2.5x further away and +50% chance for bonus +1◆ crystal.',
    apply: (run) => { run.scoopRadius += 30; run.bonusCrystalChance += 0.5; }
  },
  {
    id: 'shock_bay',
    name: 'GEL CARGO BAY',
    tag: 'CARGO',
    desc: 'Fragile cargo resists bumps and heavy cargo weighs 45% less.',
    apply: (run) => { run.perks.shockBay = true; run.cargoMassMult *= 0.55; }
  },
  {
    id: 'nano_patch',
    name: 'IMPACT DEFLECTOR',
    tag: 'SURVIVE',
    desc: '-25% hull collision damage and +20 max Hull.',
    apply: (run) => { run.damageMult *= 0.75; run.bonusHull += 20; }
  },
  {
    id: 'contract_broker',
    name: 'GUILD LICENSE',
    tag: 'CREDITS',
    desc: '+30% credit payout on every completed delivery & transport contract.',
    apply: (run) => { run.payoutMult *= 1.3; }
  },
  {
    id: 'spore_sails',
    name: 'SPORE VENTS SAIL',
    tag: 'CAVES',
    desc: 'Cave updrafts give 2x lift and recharge fuel while hovering inside them.',
    apply: (run) => { run.perks.sporeSails = true; }
  },
  {
    id: 'reinforced_hull',
    name: 'COMPOSITE PLATING',
    tag: 'HULL',
    desc: '+45 max Hull and instant +45 Hull repair.',
    apply: (run) => { run.bonusHull += 45; run.healNow = (run.healNow || 0) + 45; }
  },
  {
    id: 'eco_burn',
    name: 'ION THRIFTER',
    tag: 'FUEL',
    desc: '-22% fuel burn when firing a single steering thruster.',
    apply: (run) => { run.perks.ecoSingle = true; }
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
    desc: '+25 max hull & +25 HP',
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
  }
];

export function loadMetaSave() {
  try {
    const raw = localStorage.getItem(META_KEY) || localStorage.getItem('verdant_lander_meta_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        bestSector: parsed.bestSector || 1,
        totalDeliveries: parsed.totalDeliveries || 0,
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
          invertStickPan: Boolean(parsed.settings?.invertStickPan)
        }
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    bestSector: 1,
    totalDeliveries: 0,
    settings: {
      muted: false,
      musicVol: 0.75,
      sfxVol: 0.8,
      invertBumpers: false,
      invertTriggers: false,
      invertStickPan: false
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

export function computeReviveCost(sectorNum, revivesUsed = 0) {
  // Scales up cleanly with sector depth (+2◆ per sector, +2◆ per prior revive in run)
  return 2 * Math.max(1, sectorNum) + revivesUsed * 2;
}

export function createInitialRunStats() {
  // Every new run always starts with the MK-1 SPARROW!
  const ch = CHASSIS_LIST[0];
  return {
    chassisId: ch.id,
    chassis: ch,
    ownedChassis: [ch.id],
    sector: 1,
    credits: 40,
    crystals: 0,
    totalEarned: 40,
    deliveriesCompleted: 0,
    crystalsCollected: 0,
    revivesUsed: 0,
    sectorDeliveries: 0,
    sectorQuota: 2,
    thrustMult: 1.0,
    burnMult: 1.0,
    bonusFuel: 0,
    bonusHull: 0,
    safeSpeedBonus: 0,
    damageMult: 1.0,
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
      light: 0
    }
  };
}

export function rollPerkChoices(runStats, count = 3) {
  const available = PERK_POOL.filter((p) => {
    if (['floodlight', 'shock_bay', 'spore_sails', 'eco_burn'].includes(p.id) && runStats.perkList.includes(p.id)) {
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
