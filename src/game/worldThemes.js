// Extensible World Theme Backend for Verdant Lander
// Add new worlds by appending entries to WORLD_THEMES.

export const WORLD_THEMES = [
  {
    id: 'verdant',
    name: 'VERDANT PRIME',
    subtitle: 'Synthwave Emerald & Violet',
    isAlien: false,
    foliageStyle: 'verdant',
    spaceBg: ['#02010a', '#050214', '#0b0420'],
    caveBg: ['#070314', '#14082e'],
    skyStops: [
      [0, '#09041c'],
      [0.28, '#260b4d'],
      [0.56, '#75156b'],
      [0.80, '#e32b7b'],
      [1, '#ff7347']
    ],
    starColors: ['0, 245, 255', '255, 210, 150', '255, 244, 255'],
    celestialKind: 'synth_sun',
    sunHalo: ['rgba(255, 82, 168, 0.48)', 'rgba(255, 110, 75, 0.18)', 'rgba(140, 20, 120, 0)'],
    sunGrad: [
      [0, '#fff799'],
      [0.38, '#ff9d3b'],
      [0.74, '#ff2a85'],
      [1, '#a6127d']
    ],
    sunSlice: '#9c196e',
    cloudRim: 'rgba(255, 90, 165, 0.65)',
    cloudGrad: [
      [0, '#4f1866'],
      [0.65, '#2b0d47'],
      [1, '#ff59a3']
    ],
    farMtnGrad: ['#290d52', '#110526'],
    farMtnRim: 'rgba(255, 46, 151, 0.72)',
    midMesaGrad: ['#190838', '#09031a'],
    midMesaRim: 'rgba(0, 245, 255, 0.55)',
    midMesaGrid: 'rgba(255, 46, 151, 0.16)',
    rockGrad: [
      [0, '#3b1763'],
      [0.24, '#240d45'],
      [0.46, '#15072b'],
      [0.72, '#0f0524'],
      [1, '#070214']
    ],
    floorGrad: ['#36135c', '#140626'],
    beachGrad: [
      [0, '#f5ba84'],
      [0.5, '#cc7678'],
      [1, '#58255c']
    ],
    strataLightRgb: '198, 96, 255',
    strataDarkRgb: '2, 0, 8',
    strataSeamRgb: '255, 128, 222',
    wallLeftSurf: 'rgba(255, 66, 179, 0.68)',
    wallRightSurf: 'rgba(0, 235, 255, 0.45)',
    wallLeftCave: 'rgba(130, 58, 200, 0.35)',
    wallRightCave: 'rgba(0, 210, 240, 0.24)',
    caveCeil: 'rgba(120, 48, 186, 0.30)',
    turfCap: {
      shadow: 'rgba(8, 2, 22, 0.55)',
      deep: '#08636b',
      mid: '#00e6a8',
      hi: 'rgba(210, 255, 245, 0.85)'
    },
    beachCap: { mid: '#f29e7e', hi: '#ffe4a8' },
    beachSubCap: { mid: '#8a4c78', hi: '#c48ea6' },
    mossCap: { deep: '#123e66', mid: '#00d4a4', hi: '#70ffdc' },
    caveParallax: {
      void: '#070518',
      farPillar: '#24144d',
      midWall: '#150c36',
      rim: 'rgba(130, 110, 195, 0.52)',
      floor: '#0c0724'
    },
    oceanGrad: [
      [0, '#2a1259'],
      [0.26, '#14245c'],
      [0.68, '#0b1033'],
      [1, '#070214']
    ],
    oceanPerspectiveLine: 'rgba(0, 245, 255, 0.14)',
    foliage: {
      trunk: '#2d1147',
      palmTrunk: '#331252',
      palmRim: 'rgba(255, 70, 175, 0.55)',
      canopy: ['#076b5a', '#055449', '#00a88f', '#00e6b4', '#00c4a7', '#7dffdf'],
      pine: ['#055449', '#00a88f', '#00e6b4', '#7dffdf'],
      blossom: ['#8f1d69', '#731454', '#d93898', '#ff6ec7', '#ff42b3', '#ffc2eb'],
      cypress: ['#7dffdf', '#00cfa5', '#2a165e'],
      bush: ['#076b5a', '#06594c', '#087d68', '#00cfa3', '#00b892', '#85ffe2'],
      palmFronds: ['#00e6b4', '#00c4a7', '#7dffdf', '#00f5ff', '#0b7d7d'],
      coconut: '#ff42b3'
    }
  },
  {
    id: 'xenon_alien',
    name: 'XENON SPOREWORLD',
    subtitle: 'Alien Crimson Flora & Acid Aurora',
    isAlien: true,
    foliageStyle: 'alien_spore',
    spaceBg: ['#01080c', '#031218', '#071f24'],
    caveBg: ['#0a0410', '#180820'],
    skyStops: [
      [0, '#030d16'],
      [0.26, '#0b2938'],
      [0.54, '#13574a'],
      [0.78, '#5aa832'],
      [1, '#d4e838']
    ],
    starColors: ['163, 255, 71', '0, 245, 255', '255, 190, 120'],
    celestialKind: 'ringed_planet',
    sunHalo: ['rgba(163, 255, 71, 0.42)', 'rgba(0, 235, 210, 0.18)', 'rgba(10, 80, 90, 0)'],
    sunGrad: [
      [0, '#e8ff99'],
      [0.36, '#65e878'],
      [0.72, '#0d9488'],
      [1, '#112a45']
    ],
    planetRing: 'rgba(255, 120, 180, 0.65)',
    planetRingInner: 'rgba(163, 255, 71, 0.45)',
    sunSlice: '#124e52',
    cloudRim: 'rgba(163, 255, 71, 0.60)',
    cloudGrad: [
      [0, '#134e4a'],
      [0.65, '#0b2b36'],
      [1, '#84cc16']
    ],
    farMtnGrad: ['#10333b', '#07171f'],
    farMtnRim: 'rgba(163, 255, 71, 0.68)',
    midMesaGrad: ['#1a102e', '#090612'],
    midMesaRim: 'rgba(255, 94, 58, 0.62)',
    midMesaGrid: 'rgba(163, 255, 71, 0.14)',
    rockGrad: [
      [0, '#1c3b45'],
      [0.24, '#122730'],
      [0.46, '#0b1821'],
      [0.72, '#071018'],
      [1, '#04080e']
    ],
    floorGrad: ['#2a1438', '#100718'],
    beachGrad: [
      [0, '#9d8ec4'],
      [0.5, '#68528a'],
      [1, '#2c1e42']
    ],
    strataLightRgb: '72, 214, 190',
    strataDarkRgb: '1, 6, 10',
    strataSeamRgb: '255, 94, 148',
    wallLeftSurf: 'rgba(255, 94, 58, 0.68)',
    wallRightSurf: 'rgba(163, 255, 71, 0.48)',
    wallLeftCave: 'rgba(217, 70, 239, 0.36)',
    wallRightCave: 'rgba(52, 211, 153, 0.26)',
    caveCeil: 'rgba(192, 38, 211, 0.30)',
    turfCap: {
      shadow: 'rgba(14, 2, 12, 0.55)',
      deep: '#5e162e',
      mid: '#e11d48',
      hi: 'rgba(255, 190, 210, 0.88)'
    },
    beachCap: { mid: '#8b7bb8', hi: '#c9bde8' },
    beachSubCap: { mid: '#4b3b6b', hi: '#7c699e' },
    mossCap: { deep: '#3b0764', mid: '#c026d3', hi: '#f0abfc' },
    caveParallax: {
      void: '#050817',
      farPillar: '#1f4166',
      midWall: '#14233d',
      rim: 'rgba(105, 130, 158, 0.58)',
      floor: '#0b1c26'
    },
    oceanGrad: [
      [0, '#0f4c4c'],
      [0.26, '#0a303b'],
      [0.68, '#061a24'],
      [1, '#030b12']
    ],
    oceanPerspectiveLine: 'rgba(163, 255, 71, 0.16)',
    foliage: {
      trunk: '#162f38',
      palmTrunk: '#1c3842',
      palmRim: 'rgba(163, 255, 71, 0.58)',
      canopy: ['#6e1238', '#520c28', '#c81e56', '#ff477e', '#ff6b4a', '#ffd166'],
      pine: ['#520c28', '#a81d4e', '#ff477e', '#ffb703'],
      blossom: ['#4c1d95', '#3b0764', '#9333ea', '#d946ef', '#c026d3', '#f5d0fe'],
      cypress: ['#ffd166', '#ff477e', '#3b0764'],
      bush: ['#6e1238', '#520c28', '#9e1946', '#e11d48', '#fb7185', '#fecdd3'],
      palmFronds: ['#ff477e', '#fb7185', '#ffd166', '#a3ff47', '#9e1946'],
      coconut: '#a3ff47'
    }
  },
  {
    id: 'pyro_caldera',
    name: 'PYRO CALDERA',
    subtitle: 'Volcanic Magma & Obsidian Spires',
    isAlien: true,
    foliageStyle: 'volcanic_magma',
    spaceBg: ['#0a0204', '#170408', '#26080a'],
    caveBg: ['#140507', '#240a0c'],
    skyStops: [
      [0, '#0c0306'],
      [0.26, '#2b0910'],
      [0.54, '#6e1414'],
      [0.80, '#c93b12'],
      [1, '#ff8c1a']
    ],
    starColors: ['255, 190, 80', '255, 110, 60', '255, 240, 210'],
    celestialKind: 'eclipse_sun',
    sunHalo: ['rgba(255, 140, 26, 0.56)', 'rgba(234, 60, 20, 0.25)', 'rgba(120, 15, 10, 0)'],
    sunGrad: [
      [0, '#fef08a'],
      [0.4, '#f97316'],
      [0.8, '#dc2626'],
      [1, '#450a0a']
    ],
    sunSlice: '#240608',
    cloudRim: 'rgba(255, 130, 40, 0.72)',
    cloudGrad: [
      [0, '#381519'],
      [0.65, '#1c0a0d'],
      [1, '#ea580c']
    ],
    farMtnGrad: ['#361217', '#140609'],
    farMtnRim: 'rgba(255, 120, 40, 0.75)',
    midMesaGrad: ['#240d11', '#0d0406'],
    midMesaRim: 'rgba(254, 215, 70, 0.55)',
    midMesaGrid: 'rgba(255, 90, 30, 0.16)',
    rockGrad: [
      [0, '#2e1b20'],
      [0.24, '#1f1115'],
      [0.46, '#140a0d'],
      [0.72, '#0c0608'],
      [1, '#060304']
    ],
    floorGrad: ['#3b1512', '#170708'],
    beachGrad: [
      [0, '#574348'],
      [0.5, '#36252a'],
      [1, '#1a1014']
    ],
    strataLightRgb: '249, 115, 22',
    strataDarkRgb: '8, 2, 3',
    strataSeamRgb: '254, 215, 70',
    wallLeftSurf: 'rgba(255, 115, 30, 0.72)',
    wallRightSurf: 'rgba(254, 220, 90, 0.45)',
    wallLeftCave: 'rgba(234, 88, 12, 0.36)',
    wallRightCave: 'rgba(251, 191, 36, 0.24)',
    caveCeil: 'rgba(220, 38, 38, 0.30)',
    turfCap: {
      shadow: 'rgba(18, 4, 4, 0.6)',
      deep: '#7c2d12',
      mid: '#ea580c',
      hi: 'rgba(254, 240, 138, 0.90)'
    },
    beachCap: { mid: '#574348', hi: '#8c7278' },
    beachSubCap: { mid: '#36252a', hi: '#574348' },
    mossCap: { deep: '#7f1d1d', mid: '#f97316', hi: '#fde047' },
    caveParallax: {
      void: '#0d0305',
      farPillar: '#4a1816',
      midWall: '#290d0e',
      rim: 'rgba(234, 108, 42, 0.52)',
      floor: '#170607'
    },
    oceanGrad: [
      [0, '#b91c1c'],
      [0.28, '#7f1d1d'],
      [0.68, '#450a0a'],
      [1, '#1a0404']
    ],
    oceanPerspectiveLine: 'rgba(254, 220, 90, 0.22)',
    foliage: {
      trunk: '#1f1014',
      palmTrunk: '#291418',
      palmRim: 'rgba(255, 140, 40, 0.65)',
      canopy: ['#7f1d1d', '#450a0a', '#dc2626', '#f97316', '#fb923c', '#fef08a'],
      pine: ['#450a0a', '#991b1b', '#ea580c', '#fde047'],
      blossom: ['#7c2d12', '#431407', '#ea580c', '#fb923c', '#f59e0b', '#fef08a'],
      cypress: ['#fef08a', '#f97316', '#450a0a'],
      bush: ['#450a0a', '#7f1d1d', '#b91c1c', '#ea580c', '#fb923c', '#fef08a'],
      palmFronds: ['#f97316', '#ea580c', '#fde047', '#ff6b4a', '#7f1d1d'],
      coconut: '#fef08a'
    }
  },
  {
    id: 'cryo_glacier',
    name: 'CRYO GLACIER',
    subtitle: 'Frozen Crystal Peaks & Twin Moons',
    isAlien: true,
    foliageStyle: 'cryo_crystal',
    spaceBg: ['#010512', '#030d24', '#06193b'],
    caveBg: ['#040d1e', '#0a1c38'],
    skyStops: [
      [0, '#020818'],
      [0.26, '#081e42'],
      [0.54, '#0e4d7a'],
      [0.80, '#38bdf8'],
      [1, '#bae6fd']
    ],
    starColors: ['186, 230, 253', '125, 211, 252', '255, 255, 255'],
    celestialKind: 'twin_moons',
    sunHalo: ['rgba(125, 211, 252, 0.45)', 'rgba(56, 189, 248, 0.18)', 'rgba(14, 77, 122, 0)'],
    sunGrad: [
      [0, '#ffffff'],
      [0.45, '#bae6fd'],
      [0.82, '#38bdf8'],
      [1, '#0369a1']
    ],
    sunSlice: '#0c4a6e',
    cloudRim: 'rgba(186, 230, 253, 0.72)',
    cloudGrad: [
      [0, '#1e3a5f'],
      [0.65, '#0f2544'],
      [1, '#7dd3fc']
    ],
    farMtnGrad: ['#14365c', '#091b33'],
    farMtnRim: 'rgba(186, 230, 253, 0.78)',
    midMesaGrad: ['#0e2747', '#061224'],
    midMesaRim: 'rgba(56, 189, 248, 0.62)',
    midMesaGrid: 'rgba(186, 230, 253, 0.15)',
    rockGrad: [
      [0, '#1d4066'],
      [0.24, '#122b47'],
      [0.46, '#0b1b30'],
      [0.72, '#071221'],
      [1, '#040a14']
    ],
    floorGrad: ['#17375c', '#091729'],
    beachGrad: [
      [0, '#e0f2fe'],
      [0.5, '#7dd3fc'],
      [1, '#0c4a6e']
    ],
    strataLightRgb: '125, 211, 252',
    strataDarkRgb: '2, 8, 20',
    strataSeamRgb: '224, 242, 254',
    wallLeftSurf: 'rgba(186, 230, 253, 0.75)',
    wallRightSurf: 'rgba(56, 189, 248, 0.52)',
    wallLeftCave: 'rgba(125, 211, 252, 0.36)',
    wallRightCave: 'rgba(56, 189, 248, 0.25)',
    caveCeil: 'rgba(125, 211, 252, 0.32)',
    turfCap: {
      shadow: 'rgba(4, 14, 30, 0.55)',
      deep: '#0369a1',
      mid: '#7dd3fc',
      hi: 'rgba(240, 249, 255, 0.96)'
    },
    beachCap: { mid: '#7dd3fc', hi: '#f0f9ff' },
    beachSubCap: { mid: '#0c4a6e', hi: '#38bdf8' },
    mossCap: { deep: '#075985', mid: '#38bdf8', hi: '#e0f2fe' },
    caveParallax: {
      void: '#030a18',
      farPillar: '#1b4775',
      midWall: '#10294a',
      rim: 'rgba(186, 230, 253, 0.58)',
      floor: '#08182e'
    },
    oceanGrad: [
      [0, '#0369a1'],
      [0.28, '#0c4a6e'],
      [0.68, '#082f49'],
      [1, '#041424']
    ],
    oceanPerspectiveLine: 'rgba(224, 242, 254, 0.20)',
    foliage: {
      trunk: '#0c4a6e',
      palmTrunk: '#075985',
      palmRim: 'rgba(224, 242, 254, 0.7)',
      canopy: ['#0369a1', '#075985', '#0ea5e9', '#38bdf8', '#7dd3fc', '#f0f9ff'],
      pine: ['#075985', '#0ea5e9', '#7dd3fc', '#f0f9ff'],
      blossom: ['#3730a3', '#1e3a8a', '#6366f1', '#93c5fd', '#7dd3fc', '#f0f9ff'],
      cypress: ['#f0f9ff', '#38bdf8', '#0c4a6e'],
      bush: ['#075985', '#0369a1', '#0ea5e9', '#38bdf8', '#7dd3fc', '#f0f9ff'],
      palmFronds: ['#7dd3fc', '#38bdf8', '#f0f9ff', '#bae6fd', '#0369a1'],
      coconut: '#f0f9ff'
    }
  },
  {
    id: 'aether_gilded',
    name: 'AETHER SANCTUM',
    subtitle: 'Golden Monoliths & Astral Twilight',
    isAlien: true,
    foliageStyle: 'aether_monolith',
    spaceBg: ['#060414', '#120b29', '#201340'],
    caveBg: ['#120a18', '#211326'],
    skyStops: [
      [0, '#0a061c'],
      [0.28, '#291645'],
      [0.56, '#6b305c'],
      [0.80, '#c97b36'],
      [1, '#ffe28a']
    ],
    starColors: ['254, 240, 138', '0, 245, 255', '255, 230, 190'],
    celestialKind: 'astrolabe_sun',
    sunHalo: ['rgba(251, 191, 36, 0.48)', 'rgba(217, 119, 6, 0.22)', 'rgba(107, 48, 92, 0)'],
    sunGrad: [
      [0, '#fef9c3'],
      [0.42, '#fbbf24'],
      [0.78, '#d97706'],
      [1, '#78350f']
    ],
    sunSlice: '#78350f',
    cloudRim: 'rgba(254, 240, 138, 0.68)',
    cloudGrad: [
      [0, '#4c254a'],
      [0.65, '#2b1433'],
      [1, '#f59e0b']
    ],
    farMtnGrad: ['#3b213d', '#1a0e21'],
    farMtnRim: 'rgba(251, 191, 36, 0.72)',
    midMesaGrad: ['#2b182e', '#120a17'],
    midMesaRim: 'rgba(45, 212, 191, 0.58)',
    midMesaGrid: 'rgba(251, 191, 36, 0.16)',
    rockGrad: [
      [0, '#4a2e22'],
      [0.24, '#331e17'],
      [0.46, '#211310'],
      [0.72, '#140b0a'],
      [1, '#0a0505']
    ],
    floorGrad: ['#3d231c', '#1a0e0c'],
    beachGrad: [
      [0, '#fde68a'],
      [0.5, '#d97706'],
      [1, '#78350f']
    ],
    strataLightRgb: '251, 191, 36',
    strataDarkRgb: '10, 5, 4',
    strataSeamRgb: '45, 212, 191',
    wallLeftSurf: 'rgba(251, 191, 36, 0.72)',
    wallRightSurf: 'rgba(45, 212, 191, 0.50)',
    wallLeftCave: 'rgba(245, 158, 11, 0.35)',
    wallRightCave: 'rgba(45, 212, 191, 0.26)',
    caveCeil: 'rgba(217, 119, 6, 0.30)',
    turfCap: {
      shadow: 'rgba(18, 10, 6, 0.55)',
      deep: '#92400e',
      mid: '#f59e0b',
      hi: 'rgba(254, 249, 195, 0.92)'
    },
    beachCap: { mid: '#f59e0b', hi: '#fef3c7' },
    beachSubCap: { mid: '#78350f', hi: '#b45309' },
    mossCap: { deep: '#115e59', mid: '#2dd4bf', hi: '#ccfbf1' },
    caveParallax: {
      void: '#0d0712',
      farPillar: '#4a2c2a',
      midWall: '#2b1921',
      rim: 'rgba(251, 191, 36, 0.52)',
      floor: '#170d14'
    },
    oceanGrad: [
      [0, '#1e1b4b'],
      [0.28, '#312e81'],
      [0.68, '#1e1b4b'],
      [1, '#09071a']
    ],
    oceanPerspectiveLine: 'rgba(251, 191, 36, 0.18)',
    foliage: {
      trunk: '#78350f',
      palmTrunk: '#92400e',
      palmRim: 'rgba(254, 240, 138, 0.65)',
      canopy: ['#92400e', '#78350f', '#d97706', '#fbbf24', '#2dd4bf', '#fef9c3'],
      pine: ['#78350f', '#d97706', '#fbbf24', '#fef9c3'],
      blossom: ['#115e59', '#0f766e', '#14b8a6', '#2dd4bf', '#5eead4', '#ccfbf1'],
      cypress: ['#fef9c3', '#fbbf24', '#78350f'],
      bush: ['#78350f', '#92400e', '#d97706', '#f59e0b', '#fbbf24', '#fef9c3'],
      palmFronds: ['#fbbf24', '#f59e0b', '#fef9c3', '#2dd4bf', '#92400e'],
      coconut: '#2dd4bf'
    }
  }
];

export function getWorldTheme(themeId) {
  return WORLD_THEMES.find((t) => t.id === themeId) || WORLD_THEMES[0];
}

export function getNextWorldThemeId(currentId) {
  const idx = WORLD_THEMES.findIndex((t) => t.id === currentId);
  return WORLD_THEMES[(idx + 1) % WORLD_THEMES.length].id;
}

export function pickRandomAlternateWorldThemeId(currentId) {
  const others = WORLD_THEMES.filter((t) => t.id !== currentId);
  if (others.length === 0) return currentId;
  return others[Math.floor(Math.random() * others.length)].id;
}
