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

  // Hashed payout wobble so reloads never reroll contract payouts
  const payout = (lo, hi, salt) => {
    const h = Math.abs(Math.sin(sectorNum * 12.9898 + salt * 78.233 + world.cols * 0.37));
    return Math.round(lo + (hi - lo) * h);
  };

  // 1. Standard Surface Supply Delivery (Base -> Surface Outpost)
  if (surfacePads.length > 0) {
    const dest = pick(surfacePads, sectorNum - 1);
    contracts.push({
      id: `c_${sectorNum}_${cid++}`,
      title: 'BOTANICAL SUPPLY DROP',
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
      desc: `Haul solar seeds from ${basePad.name} to ${dest.name}.`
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
    contracts.push({
      id: `c_${sectorNum}_${cid++}`,
      title: 'CRYSTAL CORE HAUL',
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
      desc: `Lift a heavy crystal cluster from ${origin.name} back up to ${basePad.name} (+4 ◆ crystals).`
    });
  }

  // 4. Classic Colonist Transport (Outpost <-> Cave)
  if (surfacePads.length > 0 && cavePads.length > 0) {
    const fromCave = sectorNum % 2 === 1;
    const origin = fromCave ? pick(cavePads, cavePads.length - 1) : pick(surfacePads, surfacePads.length - 1);
    const dest = fromCave ? pick(surfacePads, surfacePads.length - 1) : pick(cavePads, cavePads.length - 1);
    contracts.push({
      id: `c_${sectorNum}_${cid++}`,
      title: 'COLONIST TRANSPORT',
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
      desc: `Pick up a botanist at ${origin.name} and ferry them safely to ${dest.name}.`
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
    contracts.push({
      id: `c_${sectorNum}_${cid++}`,
      title: 'TRI-OUTPOST CONSOLIDATION',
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
      reward: payout(26, 34, 6),
      pickedUp: false,
      completed: false,
      desc: `Attach cargo at 3 pads (${sourceNames}) and bring each crate back to ${basePad.name}.`
    });
  }

  return contracts;
}
