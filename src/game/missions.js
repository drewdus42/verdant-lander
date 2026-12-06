// Procedural Delivery, Transport, Stunt & Combat Mission Contract Generator
// Creates a rich pool of varied missions across Surface Outposts and Deep Crystal Caves.
// Base rotates between 3 random available options each time a mission is completed.

export function generateSectorContracts(world, sectorNum) {
  const basePad = world.pads[0];
  const surfacePads = world.pads.filter((p) => !p.isBase && !p.isCave);
  const cavePads = world.pads.filter((p) => p.isCave);
  const nonBasePads = world.pads.filter((p) => !p.isBase);

  const contracts = [];
  let cid = 1;

  const pick = (arr, idx) => arr[idx % arr.length];
  const pickRand = (arr) => arr[Math.floor(Math.random() * arr.length)];

  const composeSupplyCopy = (fromName, toName) => {
    const adj = pickRand(['BOTANICAL', 'SOLAR', 'HYDROPONIC', 'VERDANT', 'BIOME', 'ORBITAL']);
    const noun = pickRand(['SUPPLY', 'SEED', 'NUTRIENT', 'RATION', 'FILTER', 'CULTURE']);
    const op = pickRand(['DROP', 'RUN', 'AIRLIFT', 'EXPRESS', 'SHUTTLE']);
    const verb = pickRand(['Haul', 'Deliver', 'Airlift', 'Shuttle', 'Transport']);
    const item = pickRand(['solar seeds', 'hydroponic pods', 'nutrient canisters', 'synth-soil crates', 'biome filters']);
    return {
      title: `${adj} ${noun} ${op}`,
      desc: `${verb} ${item} from ${fromName} to ${toName}.`
    };
  };

  const composeHeavyCopy = (fromName, toName) => {
    const adj = pickRand(['CRYSTAL', 'PRISM', 'QUARTZ', 'GEODE', 'MINERAL', 'SUBTERRANEAN']);
    const noun = pickRand(['CORE', 'CLUSTER', 'VEIN', 'MONOLITH', 'SLAB']);
    const op = pickRand(['HAUL', 'EXTRACTION', 'RECOVERY', 'LIFT', 'SALVAGE']);
    const verb = pickRand(['Lift', 'Winch', 'Extract', 'Haul', 'Hoist']);
    const item = pickRand(['a heavy crystal cluster', 'a dense prism core', 'a raw geode slab', 'an unrefined quartz monolith']);
    return {
      title: `${adj} ${noun} ${op}`,
      desc: `${verb} ${item} from ${fromName} back up to ${toName} (+4 ◆ crystals).`
    };
  };

  const composeColonistCopy = (fromName, toName) => {
    const roleTitle = pickRand(['COLONIST', 'BOTANIST', 'SURVEYOR', 'GEOLOGIST', 'RESEARCHER', 'SCOUT']);
    const op = pickRand(['TRANSPORT', 'FERRY', 'SHUTTLE', 'TRANSFER', 'ESCORT']);
    const verb = pickRand(['Pick up', 'Board', 'Collect', 'Meet']);
    const action = pickRand(['ferry them safely to', 'deliver them gently to', 'fly them smoothly to', 'escort them back to']);
    return {
      title: `${roleTitle} ${op}`,
      desc: `${verb} a ${roleTitle.toLowerCase()} at ${fromName} and ${action} ${toName}.`
    };
  };

  const composeMultiCopy = (sourceNames, toName) => {
    const scope = pickRand(['TRI-OUTPOST', 'TRIPLE-PAD', 'SECTOR-WIDE', 'CIRCUIT', 'OUTPOST']);
    const op = pickRand(['CONSOLIDATION', 'SWEEP', 'ROUNDUP', 'COLLECTION', 'RELAY']);
    const verb = pickRand(['Attach', 'Gather', 'Recover', 'Collect']);
    const item = pickRand(['supply crates', 'salvage pods', 'field containers', 'outpost cargo']);
    return {
      title: `${scope} ${op}`,
      desc: `${verb} ${item} at 3 pads (${sourceNames}) and bring each crate back to ${toName}.`
    };
  };

  const composeWaterCopy = (toName) => {
    const adj = pickRand(['AQUIFER', 'HYDRO', 'OCEANIC', 'RESERVOIR', 'GLACIAL']);
    const noun = pickRand(['WATER', 'COOLANT', 'BALLAST', 'AQUA']);
    const op = pickRand(['HAUL', 'SIPHON', 'TANKER RUN', 'TRANSFER']);
    const verb = pickRand(['Submerge in', 'Land in', 'Dip into']);
    return {
      title: `${adj} ${noun} ${op}`,
      desc: `${verb} an ocean or pond to siphon heavy water, then deliver it to ${toName}.`
    };
  };

  const composeOreCopy = (toName) => {
    const res = pickRand([
      { name: 'TITANIUM', adj: 'titanium', color: '#7df9ff', hi: '#e6ffff' },
      { name: 'COBALT', adj: 'cobalt', color: '#4d94ff', hi: '#cfe2ff' },
      { name: 'COPPER', adj: 'copper', color: '#ff9d3b', hi: '#ffcf54' },
      { name: 'RUBY', adj: 'ruby', color: '#ff3864', hi: '#ffb8ca' },
      { name: 'IRIDIUM', adj: 'iridium', color: '#c26bff', hi: '#f2dcff' },
      { name: 'EMERALD', adj: 'emerald', color: '#00ffaa', hi: '#ccffef' }
    ]);
    const noun = pickRand(['ORE', 'VEIN', 'ROCK', 'MINERAL']);
    const op = pickRand(['EXTRACTION', 'HARVEST', 'MINING RUN', 'REFINERY HAUL']);
    const verb = pickRand(['Mine', 'Excavate', 'Laser-cut']);
    return {
      oreType: res.name,
      oreColor: res.color,
      oreHiColor: res.hi,
      title: `${res.name} ${noun} ${op}`,
      desc: `${verb} 3 ${res.adj} ore nodes & haul each dropped crate to ${toName} (+20 ₵ each).`
    };
  };

  // Hashed payout wobble so reloads never reroll contract payouts
  const payout = (lo, hi, salt) => {
    const h = Math.abs(Math.sin(sectorNum * 12.9898 + salt * 78.233 + world.cols * 0.37));
    return Math.round(lo + (hi - lo) * h);
  };

  // 1. Standard Surface Supply Delivery (Base -> Surface Outpost)
  if (surfacePads.length > 0) {
    const dest = pick(surfacePads, sectorNum - 1);
    const copy = composeSupplyCopy(basePad.name, dest.name);
    contracts.push({
      id: `c_${sectorNum}_${cid++}`,
      title: copy.title,
      type: 'supply',
      cargoStyle: 'standard',
      zoneTag: 'SURFACE',
      riskTag: 'STANDARD',
      fromPadId: basePad.id,
      fromName: basePad.name,
      toPadId: dest.id,
      toName: dest.name,
      mass: 0.14,
      fragile: false,
      explosive: false,
      integrity: 100,
      reward: payout(10, 14, 1),
      pickedUp: false,
      completed: false,
      desc: copy.desc
    });
  }

  // 2. Volatile Dynamite Delivery (Base -> Deep Crystal Cave — EXPLODES on ANY hit!)
  if (cavePads.length > 0) {
    const dest = pick(cavePads, 0);
    contracts.push({
      id: `c_${sectorNum}_${cid++}`,
      title: 'DYNAMITE EXCAVATION RUN',
      type: 'dynamite',
      cargoStyle: 'dynamite',
      zoneTag: 'CAVE',
      riskTag: 'EXPLOSIVE',
      fromPadId: basePad.id,
      fromName: basePad.name,
      toPadId: dest.id,
      toName: dest.name,
      mass: 0.18,
      fragile: false,
      explosive: true,
      integrity: 100,
      reward: payout(16, 22, 2),
      pickedUp: false,
      completed: false,
      desc: `Deliver unstable mining dynamite to ${dest.name}. ANY collision detonates the cargo!`
    });
  }

  // 3. Heavy Crystal Extraction (Deep Cave -> Home Base)
  if (cavePads.length > 0) {
    const origin = pick(cavePads, cavePads.length > 1 ? 1 : 0);
    const copy = composeHeavyCopy(origin.name, basePad.name);
    contracts.push({
      id: `c_${sectorNum}_${cid++}`,
      title: copy.title,
      type: 'heavy_haul',
      cargoStyle: 'heavy',
      zoneTag: 'CAVE',
      riskTag: 'HEAVY',
      fromPadId: origin.id,
      fromName: origin.name,
      toPadId: basePad.id,
      toName: basePad.name,
      mass: 0.42,
      fragile: false,
      explosive: false,
      integrity: 100,
      reward: payout(14, 19, 3),
      crystalReward: 4,
      pickedUp: false,
      completed: false,
      desc: copy.desc
    });
  }

  // 4. Classic Colonist Transport (Outpost <-> Cave)
  if (surfacePads.length > 0 && cavePads.length > 0) {
    const fromCave = sectorNum % 2 === 1;
    const origin = fromCave ? pick(cavePads, cavePads.length - 1) : pick(surfacePads, surfacePads.length - 1);
    const dest = fromCave ? pick(surfacePads, surfacePads.length - 1) : pick(cavePads, cavePads.length - 1);
    const copy = composeColonistCopy(origin.name, dest.name);
    contracts.push({
      id: `c_${sectorNum}_${cid++}`,
      title: copy.title,
      type: 'colonist',
      cargoStyle: 'colonist',
      zoneTag: fromCave ? 'CAVE->SURF' : 'SURF->CAVE',
      riskTag: 'GENTLE',
      fromPadId: origin.id,
      fromName: origin.name,
      toPadId: dest.id,
      toName: dest.name,
      mass: 0.16,
      fragile: true,
      explosive: false,
      integrity: 100,
      reward: payout(15, 20, 4),
      pickedUp: false,
      completed: false,
      desc: copy.desc
    });
  }

  // 5. Thrill-Seeker Passenger (Base -> Surface Outpost; pays extra for Zero-G Hang Time & Flips!)
  if (surfacePads.length > 0) {
    const dest = pick(surfacePads, sectorNum);
    contracts.push({
      id: `c_${sectorNum}_${cid++}`,
      title: 'ZERO-G THRILL RIDE',
      type: 'thrill_seeker',
      cargoStyle: 'colonist',
      zoneTag: 'SURFACE',
      riskTag: 'STUNTS',
      fromPadId: basePad.id,
      fromName: basePad.name,
      toPadId: dest.id,
      toName: dest.name,
      mass: 0.14,
      fragile: false,
      explosive: false,
      integrity: 100,
      flips: 0,
      hangTime: 0,
      stuntBonus: 0,
      reward: payout(12, 16, 5),
      pickedUp: false,
      completed: false,
      desc: `Fly a thrill-seeker to ${dest.name}. Pull 360° flips (+4 ₵) & zero-G hang time for bonus pay!`
    });
  }

  // 6. Multi-Pad Source Delivery (3 different pads -> 1 destination pad, big payout!)
  if (nonBasePads.length >= 3) {
    // Choose 3 distinct source pads (prefer mixing surface & cave if available)
    const sources = [];
    for (let i = 0; i < nonBasePads.length && sources.length < 3; i++) {
      const p = nonBasePads[(i + sectorNum) % nonBasePads.length];
      if (!sources.some((s) => s.id === p.id)) sources.push(p);
    }
    const sourceNames = sources.map((p) => p.name).join(', ');
    const copy = composeMultiCopy(sourceNames, basePad.name);
    contracts.push({
      id: `c_${sectorNum}_${cid++}`,
      title: copy.title,
      type: 'multi_pickup',
      cargoStyle: 'standard',
      zoneTag: 'MULTI-PAD',
      riskTag: '3 PICKUPS',
      fromPadId: sources[0].id,
      fromName: sources[0].name,
      sourcePadIds: sources.map((p) => p.id),
      sourcePadNames: sources.map((p) => p.name),
      collectedPadIds: [],
      deliveredPadIds: [],
      toPadId: basePad.id,
      toName: basePad.name,
      mass: 0.22,
      fragile: false,
      explosive: false,
      integrity: 100,
      reward: payout(42, 54, 6),
      pickedUp: false,
      completed: false,
      desc: copy.desc
    });
  }

  // 7. Heavy Water Hauling (Land in Ocean or Pond to siphon water -> Deliver to Pad!)
  {
    const dest = nonBasePads.length > 0 ? pick(nonBasePads, sectorNum + 1) : basePad;
    const copy = composeWaterCopy(dest.name);
    contracts.push({
      id: `c_${sectorNum}_${cid++}`,
      title: copy.title,
      type: 'water_haul',
      cargoStyle: null,
      zoneTag: dest.isCave ? 'WATER->CAVE' : 'WATER->PAD',
      riskTag: 'HEAVY',
      fromPadId: basePad.id,
      fromName: 'OCEAN / POND',
      toPadId: dest.id,
      toName: dest.name,
      mass: 0.45,
      fragile: false,
      explosive: false,
      integrity: 100,
      waterProgress: 0,
      reward: payout(16, 22, 7),
      pickedUp: false,
      completed: false,
      desc: copy.desc
    });
  }

  // 8. Ore Rock Mining & Delivery (Mine 3 spawned ore formations -> each drops a crate worth 20 ₵ at Base!)
  {
    const copy = composeOreCopy(basePad.name);
    contracts.push({
      id: `c_${sectorNum}_${cid++}`,
      title: copy.title,
      type: 'ore_mine',
      cargoStyle: 'ore',
      oreType: copy.oreType,
      oreColor: copy.oreColor,
      oreHiColor: copy.oreHiColor,
      zoneTag: 'CAVE VEINS',
      riskTag: 'MINING',
      fromPadId: basePad.id,
      fromName: 'ORE VEINS',
      toPadId: basePad.id,
      toName: basePad.name,
      mass: 0.34,
      fragile: false,
      explosive: false,
      integrity: 100,
      oreCount: 3,
      oresMined: 0,
      oresDelivered: 0,
      reward: 20,
      pickedUp: false,
      completed: false,
      desc: copy.desc
    });
  }

  // 9. Crashed Pod / Satellite / Warhead Recovery (surface salvage -> tow back to Base)
  {
    const variants = [
      {
        cargoStyle: 'crashed_pod',
        title: 'DOWNED MK-1 POD',
        riskTag: 'HEAVY',
        mass: 0.56,
        explosive: false,
        fragile: false,
        reward: 80,
        desc: `Tow the heavy legless MK-1 pod back to ${basePad.name}.`
      },
      {
        cargoStyle: 'crashed_satellite',
        title: 'CRASHED SATELLITE',
        riskTag: 'HEAVY',
        mass: 0.96,
        explosive: false,
        fragile: false,
        reward: 80,
        desc: `Recover the downed heavy satellite and haul it back to ${basePad.name}.`
      },
      {
        cargoStyle: 'crashed_warhead',
        title: 'UNDETONATED WARHEAD',
        riskTag: 'VOLATILE',
        mass: 0.46,
        explosive: true,
        fragile: true,
        reward: 100,
        desc: `Handle with extreme care! Gently tow the live warhead back to ${basePad.name}.`
      }
    ];
    for (const v of variants) {
      contracts.push({
        id: `c_${sectorNum}_${cid++}`,
        title: v.title,
        type: 'pod_recovery',
        cargoStyle: v.cargoStyle,
        zoneTag: 'SURFACE',
        riskTag: v.riskTag,
        fromPadId: basePad.id,
        fromName: 'CRASH SITE',
        toPadId: basePad.id,
        toName: basePad.name,
        mass: v.mass,
        fragile: v.fragile,
        explosive: v.explosive,
        integrity: 100,
        reward: v.reward,
        pickedUp: false,
        completed: false,
        desc: v.desc
      });
    }
  }

  // 10. Thermal Core (overheats & explodes if carried too long — cool in ponds/ocean/waterfalls!)
  {
    const fromPad = nonBasePads.length > 0 ? pick(nonBasePads, sectorNum + 7) : basePad;
    const otherPads = nonBasePads.filter((p) => p.id !== fromPad.id);
    const toPad = otherPads.length > 0 ? pick(otherPads, sectorNum + 11) : basePad;
    contracts.push({
      id: `c_${sectorNum}_${cid++}`,
      title: 'THERMAL CORE RUN',
      type: 'thermal_core',
      cargoStyle: 'thermal_core',
      zoneTag: 'OVERHEAT',
      riskTag: 'THERMAL',
      fromPadId: fromPad.id,
      fromName: fromPad.name,
      toPadId: toPad.id,
      toName: toPad.name,
      mass: 0.28,
      fragile: false,
      explosive: false,
      integrity: 100,
      thermalTimer: 26,
      thermalMax: 26,
      reward: payout(42, 54, 10),
      pickedUp: false,
      completed: false,
      desc: `Deliver the overheating core to ${toPad.name}. Dip in water or waterfalls to cool it — drop it before 0s!`
    });
  }

  // 11. Meteor Intercept (meteors target Home Base; 80 CR minus penalty per Base hit)
  {
    const totalMeteors = 5 + Math.min(4, Math.floor((sectorNum - 1) / 2));
    contracts.push({
      id: `c_${sectorNum}_${cid++}`,
      title: 'BASE METEOR INTERCEPT',
      type: 'meteor_intercept',
      cargoStyle: null,
      zoneTag: 'BASE DEFENSE',
      riskTag: 'INTERCEPT',
      fromPadId: basePad.id,
      fromName: basePad.name,
      toPadId: basePad.id,
      toName: basePad.name,
      mass: 0,
      fragile: false,
      explosive: false,
      integrity: 100,
      totalMeteors,
      meteorsSpawned: 0,
      meteorsDestroyed: 0,
      baseHits: 0,
      meteorCd: 1.4,
      reward: 80,
      pickedUp: true,
      completed: false,
      desc: `Shoot down ${totalMeteors} meteors heading for ${basePad.name}. 80 ₵ full payout, minus ${Math.round(80 / totalMeteors)} ₵ per hit.`
    });
  }

  // 12. Satellite Launch (booster replaces legs to staging alt, then fly to goal alt & detach to launch)
  {
    const goalAltM = 400 + (sectorNum - 1) * 60;
    contracts.push({
      id: `c_${sectorNum}_${cid++}`,
      title: 'ORBITAL SAT LAUNCH',
      type: 'satellite_launch',
      cargoStyle: null,
      zoneTag: 'ORBIT',
      riskTag: 'BOOSTER',
      fromPadId: basePad.id,
      fromName: basePad.name,
      toPadId: basePad.id,
      toName: `${goalAltM}M ALT`,
      mass: 0.3,
      fragile: false,
      explosive: false,
      integrity: 100,
      goalAltM,
      boosterDetachAltM: Math.round(goalAltM * 0.45),
      boosterDetached: false,
      launched: false,
      reward: payout(74, 88, 11),
      pickedUp: true,
      completed: false,
      desc: `Twin side boosters separate at ${Math.round(goalAltM * 0.45)}M. Climb to ${goalAltM}M and press DETACH to launch the satellite!`
    });
  }

  // 13. Cast Away (offshore island spawns at sector-scaled distance with a stranded survivor)
  {
    const islandDistTiles = 18 + (sectorNum - 1) * 6;
    contracts.push({
      id: `c_${sectorNum}_${cid++}`,
      title: 'CAST AWAY RESCUE',
      type: 'cast_away',
      cargoStyle: 'passenger',
      zoneTag: 'OFFSHORE',
      riskTag: 'RESCUE',
      fromPadId: basePad.id,
      fromName: 'CASTAWAY ISLAND',
      toPadId: basePad.id,
      toName: basePad.name,
      mass: 0.16,
      fragile: false,
      explosive: false,
      integrity: 100,
      islandDistTiles,
      reward: payout(40, 52, 12),
      pickedUp: false,
      completed: false,
      desc: `Fly offshore to the desert island (${islandDistTiles * 1}m+ out) and bring the stranded survivor back to ${basePad.name}.`
    });
  }

  return contracts;
}
