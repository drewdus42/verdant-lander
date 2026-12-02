// Procedural Delivery & Transport Mission Contract Generator
// Creates varied missions across Surface Outposts and Deep Crystal Caves.

export function generateSectorContracts(world, sectorNum) {
  const basePad = world.pads[0];
  const surfacePads = world.pads.filter((p) => !p.isBase && !p.isCave);
  const cavePads = world.pads.filter((p) => p.isCave);

  const contracts = [];
  let cid = 1;

  const pick = (arr, idx) => arr[idx % arr.length];
  const distBetween = (a, b) => Math.round(Math.hypot(a.x - b.x, a.y - b.y) / 8);

  // Payouts sit in a tight 10-20 CR band. The wobble is hashed (not random) so reloading a
  // save can never reroll a contract into a better paying version.
  const payout = (lo, hi, salt) => {
    const h = Math.abs(Math.sin(sectorNum * 12.9898 + salt * 78.233 + world.cols * 0.37));
    return Math.max(10, Math.min(20, Math.round(lo + (hi - lo) * h)));
  };

  // Contract 1: Surface Supply Delivery (Base -> Surface Outpost)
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
      integrity: 100,
      reward: payout(10, 13, 1),
      pickedUp: false,
      completed: false,
      desc: `Haul solar seeds from ${basePad.name} to ${dest.name}.`
    });
  }

  // Contract 2: Cave Expedition Drop (Base -> Deep Crystal Cave)
  if (cavePads.length > 0) {
    const dest = pick(cavePads, 0);
    contracts.push({
      id: `c_${sectorNum}_${cid++}`,
      title: 'CAVERN RIG DELIVERY',
      type: 'cave_drop',
      cargoStyle: 'fragile',
      zoneTag: 'CAVE',
      riskTag: 'FRAGILE',
      fromPadId: basePad.id,
      fromName: basePad.name,
      toPadId: dest.id,
      toName: dest.name,
      mass: 0.18,
      fragile: true,
      integrity: 100,
      reward: payout(12, 15, 2),
      pickedUp: false,
      completed: false,
      desc: `Descend into the caves to deliver fragile research optics to ${dest.name}.`
    });
  }

  // Contract 3: Heavy Crystal Extraction (Deep Cave -> Home Base)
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
      integrity: 100,
      reward: payout(14, 18, 3),
      pickedUp: false,
      completed: false,
      desc: `Lift a heavy crystal cluster from ${origin.name} back up to ${basePad.name}.`
    });
  }

  // Contract 4: Colonist Transport / Rescue (Cave or Surface -> Another Outpost)
  if (surfacePads.length > 0 && cavePads.length > 0) {
    const fromCave = sectorNum % 2 === 1;
    const origin = fromCave ? pick(cavePads, cavePads.length - 1) : pick(surfacePads, surfacePads.length - 1);
    const dest = fromCave ? pick(surfacePads, surfacePads.length - 1) : pick(cavePads, cavePads.length - 1);
    void distBetween;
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
      integrity: 100,
      reward: payout(16, 20, 4),
      pickedUp: false,
      completed: false,
      desc: `Pick up a botanist at ${origin.name} and ferry them safely to ${dest.name}.`
    });
  }

  return contracts;
}
