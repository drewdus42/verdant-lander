// High-DPI Synthwave 2D Vector Art Drawing Library for Verdant Lander
// Chrome-and-neon spacecraft, bioluminescent synth-emerald flora, glowing magenta/cyan crystals, and retro-futuristic domes.

export function buildSprites() {
  return {
    drawLander,
    drawCargo,
    drawProp,
    drawDome,
    drawBaseComplex,
    drawBeacon,
    drawColonist,
    drawCollectibleCrystal
  };
}

function drawLander(ctx, chassisId, leftFlame, rightFlame, time, cargoStyle, boosting = false) {
  const pulse = 0.88 + Math.sin(time * 38) * 0.12;

  // Determine twin thruster nozzle coordinates per chassis silhouette
  const nozzlePos = {
    sparrow: [-4.8, 4.8, 3.6],
    dart: [-8.2, 8.2, 4.4],
    mantis: [-6.4, 6.4, 4.8],
    saucer: [-6.2, 6.2, 4.4],
    crab: [-6.8, 6.8, 4.8],
    valkyrie: [-4.6, 4.6, 3.0],
    spectral: [-5.8, 5.8, 4.4],
    tarantula: [-6.4, 6.4, 4.4],
    phantasm: [-6.0, 6.0, 4.4]
  }[chassisId] || [-4.8, 4.8, 3.6];

  // 1. Twin Cyan-to-Teal Gradient Thruster Plumes
  const drawPlume = (nx, ny, power) => {
    if (power <= 0.04) return;
    const len = (7.5 + power * 10.5) * pulse;
    const w = 2.5 + power * 1.5;

    ctx.save();
    const glow = ctx.createRadialGradient(nx, ny + len * 0.35, 0.5, nx, ny + len * 0.35, len * 1.25);
    if (boosting) {
      glow.addColorStop(0, 'rgba(255, 145, 40, 0.68)');
      glow.addColorStop(0.55, 'rgba(255, 90, 24, 0.32)');
      glow.addColorStop(1, 'rgba(255, 50, 10, 0)');
    } else {
      glow.addColorStop(0, 'rgba(0, 245, 255, 0.58)');
      glow.addColorStop(0.55, 'rgba(0, 196, 167, 0.25)');
      glow.addColorStop(1, 'rgba(0, 140, 138, 0)');
    }
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(nx, ny + len * 0.35, len * 1.25, 0, Math.PI * 2);
    ctx.fill();

    const fg = ctx.createLinearGradient(nx, ny, nx, ny + len);
    if (boosting) {
      fg.addColorStop(0, '#fff7c2');
      fg.addColorStop(0.3, '#ff9d3b');
      fg.addColorStop(0.72, '#ff5924');
      fg.addColorStop(1, 'rgba(220, 45, 15, 0.14)');
    } else {
      fg.addColorStop(0, '#e8ffff');
      fg.addColorStop(0.32, '#00f5ff');
      fg.addColorStop(0.72, '#00c9a7');
      fg.addColorStop(1, 'rgba(0, 135, 130, 0.14)');
    }
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(nx - w * 0.55, ny);
    ctx.quadraticCurveTo(nx - w * 0.65, ny + len * 0.55, nx, ny + len);
    ctx.quadraticCurveTo(nx + w * 0.65, ny + len * 0.55, nx + w * 0.55, ny);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = boosting ? '#fff7c2' : '#e8ffff';
    ctx.beginPath();
    ctx.moveTo(nx - w * 0.26, ny);
    ctx.quadraticCurveTo(nx, ny + len * 0.55, nx + w * 0.26, ny);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawPlume(nozzlePos[0], nozzlePos[2], leftFlame);
  drawPlume(nozzlePos[1], nozzlePos[2], rightFlame);

  // 2. Attached Neon Cargo Pod slung underneath
  if (cargoStyle) {
    ctx.save();
    ctx.strokeStyle = '#6f4ca8';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(-2.6, 2.5);
    ctx.lineTo(-2.2, 5.4);
    ctx.moveTo(2.6, 2.5);
    ctx.lineTo(2.2, 5.4);
    ctx.stroke();
    drawCargo(ctx, 0, 5.6, cargoStyle);
    ctx.restore();
  }

  // 3. Dispatch to each chassis's bespoke high-DPI vector illustration!
  if (chassisId === 'dart') {
    drawDartValkyriePrimeChassis(ctx, time);
    return;
  }
  if (chassisId === 'mantis') {
    drawMantisChassis(ctx, time);
    return;
  }
  if (chassisId === 'saucer') {
    drawSaucerChassis(ctx, time);
    return;
  }
  if (chassisId === 'crab') {
    drawCrabChassis(ctx, time);
    return;
  }
  if (chassisId === 'valkyrie') {
    drawValkyrieChassis(ctx, time);
    return;
  }
  if (chassisId === 'spectral') {
    drawSpectralChassis(ctx, time);
    return;
  }
  if (chassisId === 'tarantula') {
    drawTarantulaChassis(ctx, time);
    return;
  }
  if (chassisId === 'phantasm') {
    drawPhantasmChassis(ctx, time);
    return;
  }

  const palettes = {
    sparrow: {
      hullTop: '#f5ebff',
      hullMid: '#b9a6e0',
      hullDark: '#3f2769',
      accent: '#ff2e97',
      accentDark: '#a61465',
      glassHi: '#e0ffff',
      glassMid: '#00f0ff',
      glassDark: '#0b5c8a',
      leg: '#4a3573',
      foot: '#00f5ff'
    },
    dart: {
      hullTop: '#e3faff',
      hullMid: '#5c52b8',
      hullDark: '#1c1042',
      accent: '#00f5ff',
      accentDark: '#007d9e',
      glassHi: '#ffffff',
      glassMid: '#ff3ba7',
      glassDark: '#6e0d5c',
      leg: '#39286e',
      foot: '#ff3ba7'
    }
  };
  const c = palettes[chassisId] || palettes.sparrow;

  // Articulated Landing Struts & Neon Footpads
  ctx.strokeStyle = c.leg;
  ctx.lineWidth = 1.45;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-5.2, 2.2);
  ctx.lineTo(-8.2, 7.6);
  ctx.moveTo(-2.8, 3.2);
  ctx.lineTo(-6.4, 5.8);
  ctx.moveTo(5.2, 2.2);
  ctx.lineTo(8.2, 7.6);
  ctx.moveTo(2.8, 3.2);
  ctx.lineTo(6.4, 5.8);
  ctx.stroke();

  ctx.fillStyle = c.foot;
  roundRect(ctx, -9.8, 7.0, 3.4, 1.5, 0.7);
  ctx.fill();
  roundRect(ctx, 6.4, 7.0, 3.4, 1.5, 0.7);
  ctx.fill();

  // Twin Engine Bells
  ctx.fillStyle = '#1b0f36';
  for (const sx of [nozzlePos[0], nozzlePos[1]]) {
    ctx.beginPath();
    ctx.moveTo(sx - 1.5, 1.6);
    ctx.lineTo(sx + 1.5, 1.6);
    ctx.lineTo(sx + 2.2, 4.0);
    ctx.lineTo(sx - 2.2, 4.0);
    ctx.closePath();
    ctx.fill();
  }

  // Swept wingtips for MK-3 Crystal Dart
  if (chassisId === 'dart') {
    ctx.fillStyle = '#2d1a66';
    ctx.strokeStyle = '#00f5ff';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(-4.8, -1.5);
    ctx.lineTo(-10.8, 2.4);
    ctx.lineTo(-8.8, 3.8);
    ctx.lineTo(-4.2, 2.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(4.8, -1.5);
    ctx.lineTo(10.8, 2.4);
    ctx.lineTo(8.8, 3.8);
    ctx.lineTo(4.2, 2.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Chrome-Shaded Spacecraft Hull
  const bodyGrad = ctx.createLinearGradient(-7, -8, 7, 4);
  bodyGrad.addColorStop(0, c.hullTop);
  bodyGrad.addColorStop(0.5, c.hullMid);
  bodyGrad.addColorStop(1, c.hullDark);

  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = '#14082b';
  ctx.lineWidth = 0.85;
  ctx.beginPath();

  if (chassisId === 'dart') {
    ctx.moveTo(0, -10.2);
    ctx.quadraticCurveTo(4.8, -4.5, 7.2, 1.8);
    ctx.lineTo(5.2, 3.0);
    ctx.lineTo(-5.2, 3.0);
    ctx.lineTo(-7.2, 1.8);
    ctx.quadraticCurveTo(-4.8, -4.5, 0, -10.2);
  } else {
    ctx.moveTo(-3.8, -8.2);
    ctx.quadraticCurveTo(0, -9.4, 3.8, -8.2);
    ctx.quadraticCurveTo(7.6, -5.2, 7.4, 1.6);
    ctx.lineTo(5.8, 3.0);
    ctx.lineTo(-5.8, 3.0);
    ctx.lineTo(-7.4, 1.6);
    ctx.quadraticCurveTo(-7.6, -5.2, -3.8, -8.2);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Glowing Neon Accent Stripe
  ctx.fillStyle = c.accent;
  roundRect(ctx, -6.4, -0.2, 12.8, 2.0, 0.8);
  ctx.fill();

  // Side Thruster Pods
  ctx.fillStyle = c.accentDark;
  roundRect(ctx, -8.2, -1.8, 2.2, 3.6, 0.9);
  ctx.fill();
  roundRect(ctx, 6.0, -1.8, 2.2, 3.6, 0.9);
  ctx.fill();

  // Neon Visor Canopy
  const vGrad = ctx.createLinearGradient(-3.5, -6.2, 3.5, -1.2);
  vGrad.addColorStop(0, c.glassHi);
  vGrad.addColorStop(0.45, c.glassMid);
  vGrad.addColorStop(1, c.glassDark);

  ctx.fillStyle = vGrad;
  ctx.beginPath();
  ctx.ellipse(0, -3.6, chassisId === 'hauler' ? 4.8 : 3.6, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#120726';
  ctx.lineWidth = 0.6;
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath();
  ctx.ellipse(-1.2, -4.4, 1.5, 0.7, -0.35, 0, Math.PI * 2);
  ctx.fill();

  // Blinking Neon Strobe
  const navOn = Math.sin(time * 7) > 0.2;
  ctx.fillStyle = navOn ? '#ff2e97' : '#3a1554';
  ctx.beginPath();
  ctx.arc(0, chassisId === 'dart' ? -10.0 : -8.5, 0.95, 0, Math.PI * 2);
  ctx.fill();
}

// MK-4 NEON MANTIS — Twin-boom gull-wing acrobat with suspended bubble cockpit & tall insectoid shock legs
// MK-3 CENTURION — Armored assault dropship with crimson crest plume, shoulder pauldrons & hydraulic struts
function drawMantisChassis(ctx) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Hydraulic piston legs + footpads at y=7.8
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-4.8, 3.0);
  ctx.lineTo(-8.5, 5.6);
  ctx.lineTo(-10.0, 7.8);
  ctx.moveTo(4.8, 3.0);
  ctx.lineTo(8.5, 5.6);
  ctx.lineTo(10.0, 7.8);
  ctx.stroke();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-3.0, 4.0);
  ctx.lineTo(-8.5, 5.6);
  ctx.moveTo(3.0, 4.0);
  ctx.lineTo(8.5, 5.6);
  ctx.stroke();
  ctx.fillStyle = '#00f5ff';
  ctx.fillRect(-11.8, 7.1, 3.6, 1.3);
  ctx.fillRect(8.2, 7.1, 3.6, 1.3);

  // Twin engine bells
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#0f0722';
  ctx.lineWidth = 0.6;
  for (const nx of [-6.4, 6.4]) {
    ctx.beginPath();
    ctx.moveTo(nx - 1.4, 2.6);
    ctx.lineTo(nx + 1.4, 2.6);
    ctx.lineTo(nx + 2.0, 4.8);
    ctx.lineTo(nx - 2.0, 4.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Crimson crest plume on top
  ctx.fillStyle = '#ef4444';
  ctx.strokeStyle = '#0f0722';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-2.2, -7.0);
  ctx.quadraticCurveTo(0, -12.4, 2.2, -7.0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Shoulder pauldrons with gold trim
  for (const sx of [-7.5, 4.3]) {
    ctx.fillStyle = '#94a3b8';
    roundRect(ctx, sx, -4.5, 3.2, 6.6, 1.2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(sx + 0.4, -2.5, 2.4, 1.0);
  }

  // Armored torso, cyan visor & crimson chestplate
  ctx.fillStyle = '#e2e8f0';
  roundRect(ctx, -5.0, -7.0, 10.0, 11.0, 2.2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-3.6, -4.6, 7.2, 2.5);
  ctx.fillStyle = '#00f5ff';
  ctx.fillRect(-3.0, -3.9, 6.0, 1.2);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(-2.4, -0.5, 4.8, 3.0);
  ctx.restore();
}

// MK-4 STINGRAY (MK-63) — Cobalt-and-silver delta flying wing with cyan leading-edge strips & tri-skids
function drawSaucerChassis(ctx, time) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Folding hydraulic landing struts
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-4.2, 3.0);
  ctx.lineTo(-7.2, 6.2);
  ctx.lineTo(-8.6, 7.6);
  ctx.moveTo(4.2, 3.0);
  ctx.lineTo(7.2, 6.2);
  ctx.lineTo(8.6, 7.6);
  ctx.stroke();

  ctx.fillStyle = '#00f5ff';
  roundRect(ctx, -10.2, 7.0, 3.2, 1.3, 0.5);
  ctx.fill();
  roundRect(ctx, 7.0, 7.0, 3.2, 1.3, 0.5);
  ctx.fill();

  // Twin rear thruster nozzles
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#14082b';
  ctx.lineWidth = 0.65;
  for (const nx of [-6.2, 6.2]) {
    ctx.beginPath();
    ctx.moveTo(nx - 1.25, 2.4);
    ctx.lineTo(nx + 1.25, 2.4);
    ctx.lineTo(nx + 1.8, 4.4);
    ctx.lineTo(nx - 1.8, 4.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Swept cobalt & silver delta wing
  const wingGrad = ctx.createLinearGradient(0, -9.4, 0, 4.2);
  wingGrad.addColorStop(0, '#38bdf8');
  wingGrad.addColorStop(0.45, '#1d4ed8');
  wingGrad.addColorStop(1, '#1e1b4b');
  ctx.fillStyle = wingGrad;
  ctx.strokeStyle = '#0f0722';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.moveTo(0, -9.4);
  ctx.lineTo(12.6, 1.4);
  ctx.lineTo(11.6, 4.2);
  ctx.lineTo(4.2, 3.6);
  ctx.lineTo(-4.2, 3.6);
  ctx.lineTo(-11.6, 4.2);
  ctx.lineTo(-12.6, 1.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Recessed twin intakes
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-5.8, 0.4, 2.2, 2.4);
  ctx.fillRect(3.6, 0.4, 2.2, 2.4);

  // Cyan leading-edge strips (with subtle pulse)
  const edgeAlpha = 0.78 + Math.sin(time * 5) * 0.22;
  ctx.strokeStyle = `rgba(0, 245, 255, ${edgeAlpha.toFixed(2)})`;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.moveTo(-11.4, 0.6);
  ctx.lineTo(0, -8.8);
  ctx.lineTo(11.4, 0.6);
  ctx.stroke();

  // Silver canopy spine & glowing cockpit
  ctx.fillStyle = '#cbd5e1';
  ctx.strokeStyle = '#0f0722';
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.ellipse(0, -2.0, 2.8, 5.0, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#00f5ff';
  ctx.beginPath();
  ctx.ellipse(0, -3.4, 1.7, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath();
  ctx.ellipse(-0.5, -4.2, 0.55, 0.9, -0.3, 0, Math.PI * 2);
  ctx.fill();
}

// MK-6 ORBITAL CRAB — Heavy deep-cave mining rig with twin grapple claws & roll-cage frame
// MK-2 VALKYRIE PRIME — Gull-wing dropship with spherical cryo-tanks, recessed glass canopy & hydraulic struts
function drawDartValkyriePrimeChassis(ctx) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Hydraulic legs + piston struts
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-4.5, 2.5);
  ctx.lineTo(-8.2, 5.4);
  ctx.lineTo(-9.6, 7.8);
  ctx.moveTo(4.5, 2.5);
  ctx.lineTo(8.2, 5.4);
  ctx.lineTo(9.6, 7.8);
  ctx.stroke();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-2.8, 3.6);
  ctx.lineTo(-8.2, 5.4);
  ctx.moveTo(2.8, 3.6);
  ctx.lineTo(8.2, 5.4);
  ctx.stroke();
  ctx.fillStyle = '#00f5ff';
  ctx.fillRect(-11.4, 7.1, 3.6, 1.3);
  ctx.fillRect(7.8, 7.1, 3.6, 1.3);

  // Twin engine bells
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#0f0722';
  ctx.lineWidth = 0.6;
  for (const nx of [-8.2, 8.2]) {
    ctx.beginPath();
    ctx.moveTo(nx - 1.4, 2.2);
    ctx.lineTo(nx + 1.4, 2.2);
    ctx.lineTo(nx + 2.0, 4.4);
    ctx.lineTo(nx - 2.0, 4.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Gull-wing nacelle arms
  ctx.fillStyle = '#64748b';
  ctx.strokeStyle = '#0f0722';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-4, -3);
  ctx.lineTo(-10.2, -1);
  ctx.lineTo(-10.2, 2.6);
  ctx.lineTo(-4, 2.4);
  ctx.moveTo(4, -3);
  ctx.lineTo(10.2, -1);
  ctx.lineTo(10.2, 2.6);
  ctx.lineTo(4, 2.4);
  ctx.fill();
  ctx.stroke();

  // Twin spherical cryo-tanks
  for (const tx of [-5.2, 5.2]) {
    const tg = ctx.createRadialGradient(tx - 0.8, 0.2, 0.3, tx, 1, 2.5);
    tg.addColorStop(0, '#ffffff');
    tg.addColorStop(0.5, '#38bdf8');
    tg.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.arc(tx, 1, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Main armored fuselage & magenta trim
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(0, -10.2);
  ctx.lineTo(4.5, -4.4);
  ctx.lineTo(4.5, 4.0);
  ctx.lineTo(-4.5, 4.0);
  ctx.lineTo(-4.5, -4.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ff2e97';
  ctx.fillRect(-3.8, -0.5, 7.6, 1.4);

  // Recessed glass canopy
  const cg = ctx.createLinearGradient(-2.5, -7, 2.5, -2);
  cg.addColorStop(0, '#e0ffff');
  cg.addColorStop(0.5, '#00f5ff');
  cg.addColorStop(1, '#0284c7');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.moveTo(0, -8.0);
  ctx.lineTo(2.7, -4.0);
  ctx.lineTo(2.1, -1.8);
  ctx.lineTo(-2.1, -1.8);
  ctx.lineTo(-2.7, -4.0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// MK-5 GOLIATH RIG — Industrial deep-core miner with radiator fins, winch drum, dual floodlights & hydraulic legs
function drawCrabChassis(ctx) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Articulated amber hydraulic piston legs
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 1.45;
  ctx.beginPath();
  ctx.moveTo(-5.8, 3.2);
  ctx.lineTo(-9.5, 5.6);
  ctx.lineTo(-10.4, 7.8);
  ctx.moveTo(5.8, 3.2);
  ctx.lineTo(9.5, 5.6);
  ctx.lineTo(10.4, 7.8);
  ctx.stroke();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-3.8, 4.2);
  ctx.lineTo(-9.5, 5.6);
  ctx.moveTo(3.8, 4.2);
  ctx.lineTo(9.5, 5.6);
  ctx.stroke();
  ctx.fillStyle = '#00f5ff';
  ctx.fillRect(-12.2, 7.1, 3.8, 1.4);
  ctx.fillRect(8.4, 7.1, 3.8, 1.4);

  // Twin engine bells
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#0f0722';
  ctx.lineWidth = 0.6;
  for (const nx of [-6.8, 6.8]) {
    ctx.beginPath();
    ctx.moveTo(nx - 1.5, 2.8);
    ctx.lineTo(nx + 1.5, 2.8);
    ctx.lineTo(nx + 2.1, 4.8);
    ctx.lineTo(nx - 2.1, 4.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Radiator fins on left & right shoulders
  ctx.strokeStyle = '#0f0722';
  ctx.lineWidth = 0.65;
  for (const rx of [-8.4, 6.2]) {
    ctx.fillStyle = '#475569';
    ctx.fillRect(rx, -5.6, 2.2, 6.6);
    ctx.strokeRect(rx, -5.6, 2.2, 6.6);
    ctx.fillStyle = '#ff6d2e';
    ctx.fillRect(rx + 0.4, -4.4, 1.4, 0.8);
    ctx.fillRect(rx + 0.4, -2.4, 1.4, 0.8);
  }

  // Heavy industrial armored body
  ctx.fillStyle = '#d97706';
  roundRect(ctx, -7.2, -5.2, 14.4, 9.0, 1.4);
  ctx.fill();
  ctx.stroke();

  // Exposed winch drum in center belly
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-3.6, 1.6, 7.2, 3.0);
  ctx.strokeRect(-3.6, 1.6, 7.2, 3.0);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 0.6;
  for (let wx = -2.8; wx <= 2.8; wx += 1.4) {
    ctx.beginPath();
    ctx.moveTo(wx, 1.6);
    ctx.lineTo(wx, 4.6);
    ctx.stroke();
  }

  // Armored cyan visor & dual brow floodlights
  ctx.fillStyle = '#00f5ff';
  ctx.strokeStyle = '#0f0722';
  ctx.lineWidth = 0.7;
  ctx.fillRect(-4.2, -3.5, 8.4, 2.5);
  ctx.strokeRect(-4.2, -3.5, 8.4, 2.5);
  ctx.fillStyle = '#fff59d';
  ctx.beginPath();
  ctx.arc(-5.8, -4.2, 1.2, 0, Math.PI * 2);
  ctx.arc(5.8, -4.2, 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// MK-6 SOLAR SAUCER — Retro-synth flying saucer with glowing cyan dome cupola & rotating chase lights
function drawValkyrieChassis(ctx, time) {
  // Sleek tripod landing legs
  ctx.strokeStyle = '#5c4296';
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-5.8, 2.2);
  ctx.lineTo(-7.8, 7.6);
  ctx.moveTo(0, 2.6);
  ctx.lineTo(0, 7.6);
  ctx.moveTo(5.8, 2.2);
  ctx.lineTo(7.8, 7.6);
  ctx.stroke();

  ctx.fillStyle = '#ffcf54';
  roundRect(ctx, -9.2, 7.0, 2.8, 1.3, 0.6);
  ctx.fill();
  roundRect(ctx, -1.4, 7.0, 2.8, 1.3, 0.6);
  ctx.fill();
  roundRect(ctx, 6.4, 7.0, 2.8, 1.3, 0.6);
  ctx.fill();

  // Lower saucer belly dish
  const bellyGrad = ctx.createLinearGradient(0, -1, 0, 4.5);
  bellyGrad.addColorStop(0, '#6a26a8');
  bellyGrad.addColorStop(1, '#1b083b');
  ctx.fillStyle = bellyGrad;
  ctx.beginPath();
  ctx.ellipse(0, 1.4, 8.2, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Iconic glowing cyan cupola dome on top
  const domeGrad = ctx.createRadialGradient(-1.6, -5.4, 0.8, 0, -3.2, 6.5);
  domeGrad.addColorStop(0, '#ffffff');
  domeGrad.addColorStop(0.35, '#00f5ff');
  domeGrad.addColorStop(0.75, '#0088b8');
  domeGrad.addColorStop(1, '#261059');
  ctx.fillStyle = domeGrad;
  ctx.strokeStyle = '#14082b';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(0, -1.6, 5.2, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Wide gleaming chrome-to-magenta main saucer disc!
  const discGrad = ctx.createLinearGradient(-11, -3, 11, 2);
  discGrad.addColorStop(0, '#f7e8ff');
  discGrad.addColorStop(0.45, '#ff42b3');
  discGrad.addColorStop(0.75, '#7a1ec2');
  discGrad.addColorStop(1, '#2a0d54');
  ctx.fillStyle = discGrad;
  ctx.strokeStyle = '#14082b';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.ellipse(0, -0.5, 11.4, 3.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Animated chasing synthwave rim lights around the saucer perimeter!
  const activeIdx = Math.floor(time * 9) % 5;
  const lightXs = [-8.2, -4.2, 0, 4.2, 8.2];
  lightXs.forEach((lx, i) => {
    const lit = i === activeIdx || (i + 2) % 5 === activeIdx;
    ctx.fillStyle = lit ? '#fff58a' : '#00f5ff';
    ctx.beginPath();
    ctx.arc(lx, -0.2 + Math.abs(lx) * 0.04, lit ? 1.15 : 0.8, 0, Math.PI * 2);
    ctx.fill();
  });

  // Dome glass reflection streak
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.ellipse(-1.8, -4.4, 1.6, 0.7, -0.4, 0, Math.PI * 2);
  ctx.fill();
}

// MK-7 SPECTRAL (MK-84) — Translucent neon-mint phased stealth hull with glowing spectral ribcage core
function drawSpectralChassis(ctx, time) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Slim phase-alloy landing struts
  ctx.strokeStyle = '#2dd4bf';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-4.2, 3.0);
  ctx.lineTo(-7.2, 6.2);
  ctx.lineTo(-8.4, 7.6);
  ctx.moveTo(4.2, 3.0);
  ctx.lineTo(7.2, 6.2);
  ctx.lineTo(8.4, 7.6);
  ctx.stroke();

  ctx.fillStyle = '#00ffaa';
  roundRect(ctx, -10.0, 7.0, 3.2, 1.3, 0.5);
  ctx.fill();
  roundRect(ctx, 6.8, 7.0, 3.2, 1.3, 0.5);
  ctx.fill();

  // Twin stealth thruster nozzles
  ctx.fillStyle = '#1e293b';
  ctx.strokeStyle = '#00ffaa';
  ctx.lineWidth = 0.6;
  for (const nx of [-5.8, 5.8]) {
    ctx.beginPath();
    ctx.moveTo(nx - 1.2, 2.4);
    ctx.lineTo(nx + 1.2, 2.4);
    ctx.lineTo(nx + 1.7, 4.4);
    ctx.lineTo(nx - 1.7, 4.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Translucent neon-mint phased stealth hull
  const ghost = 0.28 + 0.14 * Math.sin(time * 4.5);
  ctx.fillStyle = `rgba(0, 255, 170, ${ghost.toFixed(2)})`;
  ctx.strokeStyle = '#00ffaa';
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.moveTo(0, -10.8);
  ctx.lineTo(10.8, 0.2);
  ctx.lineTo(5.4, 4.4);
  ctx.lineTo(-5.4, 4.4);
  ctx.lineTo(-10.8, 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner phase-indigo core silhouette
  ctx.fillStyle = 'rgba(30, 27, 75, 0.55)';
  ctx.beginPath();
  ctx.moveTo(0, -8.2);
  ctx.lineTo(5.2, -0.4);
  ctx.lineTo(3.4, 3.4);
  ctx.lineTo(-3.4, 3.4);
  ctx.lineTo(-5.2, -0.4);
  ctx.closePath();
  ctx.fill();

  // Glowing spectral ribcage core
  ctx.strokeStyle = '#e0f2fe';
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.moveTo(0, -6.4);
  ctx.lineTo(0, 2.6);
  ctx.stroke();
  for (let ry = -4.2; ry <= 0.8; ry += 2.2) {
    ctx.beginPath();
    ctx.moveTo(-2.8, ry);
    ctx.lineTo(2.8, ry);
    ctx.stroke();
  }
}

// MK-8 TARANTULA (MK-142) — Charcoal-and-amber arachnid lander with four articulated shock legs & cluster crimson eyes
function drawTarantulaChassis(ctx) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Four articulated spider shock legs (footpads aligned at y = 7.0..8.3)
  const legs = [
    [-4.8, 1.0, -9.6, 3.2, -10.8, 7.6, '#44403c'],
    [4.8, 1.0, 9.6, 3.2, 10.8, 7.6, '#44403c'],
    [-3.6, 2.6, -6.2, 5.2, -7.0, 7.6, '#78716c'],
    [3.6, 2.6, 6.2, 5.2, 7.0, 7.6, '#78716c']
  ];
  for (const [x0, y0, xk, yk, xf, yf, col] of legs) {
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(xk, yk);
    ctx.lineTo(xf, yf);
    ctx.stroke();
    ctx.fillStyle = '#f59e0b';
    roundRect(ctx, xf - 1.8, yf - 0.6, 3.6, 1.3, 0.5);
    ctx.fill();
  }

  // Twin rear thruster nozzles
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#0f0722';
  ctx.lineWidth = 0.6;
  for (const nx of [-6.4, 6.4]) {
    ctx.beginPath();
    ctx.moveTo(nx - 1.2, 2.4);
    ctx.lineTo(nx + 1.2, 2.4);
    ctx.lineTo(nx + 1.7, 4.4);
    ctx.lineTo(nx - 1.7, 4.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Charcoal & amber arachnid body
  ctx.fillStyle = '#1c1917';
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.ellipse(0, -1.8, 6.0, 5.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Amber dorsal carapace plate
  ctx.fillStyle = '#78350f';
  ctx.beginPath();
  ctx.ellipse(0, -1.2, 3.6, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cluster crimson eyes
  ctx.fillStyle = '#ef4444';
  for (const [ex, ey, er] of [[-2.4, -3.8, 0.9], [-0.8, -4.4, 1.1], [0.8, -4.4, 1.1], [2.4, -3.8, 0.9]]) {
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, Math.PI * 2);
    ctx.fill();
  }
}

// MK-9 PHANTASM (MK-145) — Indigo-and-violet hooded cowl craft with glowing cyan eyes (no floating orbs)
function drawPhantasmChassis(ctx) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Phase-violet landing struts
  ctx.strokeStyle = '#7c3aed';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-4.2, 3.0);
  ctx.lineTo(-7.6, 6.2);
  ctx.lineTo(-8.8, 7.6);
  ctx.moveTo(4.2, 3.0);
  ctx.lineTo(7.6, 6.2);
  ctx.lineTo(8.8, 7.6);
  ctx.stroke();

  ctx.fillStyle = '#c084fc';
  roundRect(ctx, -10.4, 7.0, 3.2, 1.3, 0.5);
  ctx.fill();
  roundRect(ctx, 7.2, 7.0, 3.2, 1.3, 0.5);
  ctx.fill();

  // Twin thruster nozzles
  ctx.fillStyle = '#1e1b4b';
  ctx.strokeStyle = '#c084fc';
  ctx.lineWidth = 0.6;
  for (const nx of [-6.0, 6.0]) {
    ctx.beginPath();
    ctx.moveTo(nx - 1.2, 2.4);
    ctx.lineTo(nx + 1.2, 2.4);
    ctx.lineTo(nx + 1.7, 4.4);
    ctx.lineTo(nx - 1.7, 4.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Indigo hooded cowl
  ctx.fillStyle = '#312e81';
  ctx.strokeStyle = '#c084fc';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(0, -11.0);
  ctx.quadraticCurveTo(6.2, -5.2, 4.8, 4.4);
  ctx.lineTo(-4.8, 4.4);
  ctx.quadraticCurveTo(-6.2, -5.2, 0, -11.0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Shadowed inner visor & glowing cyan eyes
  ctx.fillStyle = '#09031c';
  ctx.beginPath();
  ctx.arc(0, -3.6, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#00f5ff';
  ctx.fillRect(-1.8, -4.0, 1.2, 0.8);
  ctx.fillRect(0.6, -4.0, 1.2, 0.8);

  // Violet cowl trim chevron
  ctx.strokeStyle = '#c084fc';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.moveTo(-2.6, 0.2);
  ctx.lineTo(0, 2.2);
  ctx.lineTo(2.6, 0.2);
  ctx.stroke();
}

function drawCargo(ctx, x, y, style, customCol = null, customHi = null) {
  ctx.save();
  ctx.translate(x, y);
  if (style === 'boulder') {
    // Heavy faceted synth-slate boulder
    ctx.fillStyle = '#4a3d66';
    ctx.strokeStyle = '#14082b';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(-4.8, 0.8);
    ctx.lineTo(-3.4, -3.8);
    ctx.lineTo(1.2, -4.6);
    ctx.lineTo(4.9, -1.4);
    ctx.lineTo(3.8, 3.8);
    ctx.lineTo(-1.8, 4.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#736196';
    ctx.beginPath();
    ctx.moveTo(-3.1, -3.2);
    ctx.lineTo(1.0, -4.0);
    ctx.lineTo(3.6, -1.2);
    ctx.lineTo(-0.4, -0.4);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#9aa5b8';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(-2.6, -2.8);
    ctx.lineTo(0.8, -3.5);
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (style === 'crashed_pod') {
    // Downed MK-1 Lander pod without landing legs (tilted slightly)
    ctx.rotate(-0.22);
    ctx.fillStyle = '#dce6f5';
    ctx.strokeStyle = '#14082b';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(0, 0, 5.2, Math.PI, 0);
    ctx.lineTo(5.2, 3.2);
    ctx.lineTo(-5.2, 3.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ff2e97';
    ctx.fillRect(-5.0, 0.5, 10.0, 1.5);
    ctx.fillStyle = '#00e1ff';
    ctx.beginPath();
    ctx.ellipse(0, -1.5, 2.3, 1.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  if (style === 'crashed_satellite') {
    // Crashed satellite with bent solar panels & dish
    ctx.rotate(0.18);
    ctx.fillStyle = '#1f4e8c';
    ctx.strokeStyle = '#00f5ff';
    ctx.lineWidth = 0.6;
    ctx.fillRect(-9.5, -2.0, 5.5, 4.0);
    ctx.strokeRect(-9.5, -2.0, 5.5, 4.0);
    ctx.fillRect(4.0, -2.0, 5.5, 4.0);
    ctx.strokeRect(4.0, -2.0, 5.5, 4.0);
    ctx.fillStyle = '#ffcf54';
    ctx.strokeStyle = '#14082b';
    ctx.lineWidth = 0.85;
    ctx.fillRect(-3.6, -3.4, 7.2, 6.8);
    ctx.strokeRect(-3.6, -3.4, 7.2, 6.8);
    ctx.fillStyle = '#dce6f5';
    ctx.beginPath();
    ctx.arc(0, -4.4, 2.2, Math.PI, 0);
    ctx.fill();
    ctx.restore();
    return;
  }
  if (style === 'crashed_warhead') {
    // Undetonated warhead nosecone with hazard band
    ctx.rotate(-0.28);
    ctx.fillStyle = '#4a5568';
    ctx.strokeStyle = '#14082b';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(-6.5, -2.6);
    ctx.lineTo(3.5, -2.6);
    ctx.lineTo(7.5, 0);
    ctx.lineTo(3.5, 2.6);
    ctx.lineTo(-6.5, 2.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffcf54';
    ctx.fillRect(-1.5, -2.4, 2.6, 4.8);
    ctx.fillStyle = '#ff3864';
    ctx.fillRect(3.5, -2.1, 1.5, 4.2);
    ctx.restore();
    return;
  }
  if (style === 'thermal_core') {
    // Glowing magma thermal containment core
    ctx.fillStyle = '#331426';
    ctx.strokeStyle = '#ff9d3b';
    ctx.lineWidth = 0.9;
    roundRect(ctx, -4.6, -4.4, 9.2, 8.8, 1.8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ff5938';
    ctx.beginPath();
    ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff59d';
    ctx.beginPath();
    ctx.arc(0, 0, 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  const styles = {
    standard: { body: '#ff9636', dark: '#9e2e5c', hi: '#fff08a' },
    fragile: { body: '#00f2ad', dark: '#0b6e78', hi: '#c2ffef' },
    dynamite: { body: '#ff2b4a', dark: '#780b23', hi: '#ffe066' },
    relic: { body: '#ffcf54', dark: '#7d1561', hi: '#fff8cc' },
    ore: { body: customCol || '#ff9d3b', dark: '#2d1647', hi: customHi || '#ffcf54' },
    heavy: { body: '#00e5ff', dark: '#6a1fd1', hi: '#e6ffff' },
    colonist: { body: '#ff3ba7', dark: '#7d1261', hi: '#ffc9ea' }
  };
  const s = styles[style] || styles.standard;

  ctx.fillStyle = s.body;
  ctx.strokeStyle = '#14082b';
  ctx.lineWidth = 0.7;
  roundRect(ctx, -3.6, -2.5, 7.2, 5.0, 1.2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = s.dark;
  roundRect(ctx, -3.2, 0.5, 6.4, 1.6, 0.5);
  ctx.fill();

  ctx.fillStyle = s.hi;
  roundRect(ctx, -2.4, -1.8, 4.8, 1.1, 0.5);
  ctx.fill();

  if (style === 'dynamite') {
    // Black hazard bands + bright explosive warning stripe
    ctx.fillStyle = '#14082b';
    ctx.fillRect(-1.5, -2.4, 0.9, 4.8);
    ctx.fillRect(0.6, -2.4, 0.9, 4.8);
    ctx.fillStyle = '#fff399';
    ctx.beginPath();
    ctx.arc(0, -1.2, 0.75, 0, Math.PI * 2);
    ctx.fill();
  } else if (style === 'relic') {
    // Glowing magenta & cyan relic diamond emblem
    ctx.fillStyle = '#ff2e97';
    ctx.beginPath();
    ctx.moveTo(0, -2.0);
    ctx.lineTo(1.7, 0);
    ctx.lineTo(0, 2.0);
    ctx.lineTo(-1.7, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#00f5ff';
    ctx.beginPath();
    ctx.arc(0, 0, 0.75, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawProp(ctx, p, time) {
  ctx.save();
  ctx.translate(p.x + 4, p.y);
  const scaleY = p.scale ?? 1;
  const scaleX = scaleY * (p.wide ?? 1) * (p.flip ? -1 : 1);
  if (scaleX !== 1 || scaleY !== 1) ctx.scale(scaleX, scaleY);
  const sway = Math.sin(time * 1.8 + p.x * 0.05) * 0.7;

  if (p.type === 'tree_large') {
    // Deep cyber-violet trunk with magenta edge highlight
    ctx.fillStyle = '#2d1147';
    ctx.beginPath();
    ctx.moveTo(-2.6, 1);
    ctx.quadraticCurveTo(-1.4, -6, -1.6 + sway * 0.3, -13);
    ctx.lineTo(1.6 + sway * 0.3, -13);
    ctx.quadraticCurveTo(1.4, -6, 3.0, 1);
    ctx.closePath();
    ctx.fill();

    // Bioluminescent synth-emerald & laser-cyan canopy!
    ctx.translate(sway, -15);
    const drawCanopy = (cx, cy, r, col) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    };
    drawCanopy(-4.5, 1.5, 6.2, '#076b5a');
    drawCanopy(4.8, 2.0, 5.8, '#055449');
    drawCanopy(0, -1.5, 7.8, '#00a88f');
    drawCanopy(-3.2, -2.6, 5.5, '#00e6b4');
    drawCanopy(3.5, -1.2, 4.8, '#00c4a7');
    drawCanopy(-1.6, -5.0, 4.0, '#7dffdf');
  } else if (p.type === 'tree_pine') {
    // Layered Synthwave Evergreen / Pine
    ctx.fillStyle = '#2d1147';
    ctx.fillRect(-1.5, -12, 3.0, 13);
    const tiers = [
      [-9.5, -5.5, 0, -14.5, '#055449'],
      [-7.8, -11.0, 0, -20.0, '#00a88f'],
      [-6.0, -16.5, 0, -25.0, '#00e6b4'],
      [-3.8, -21.5, 0, -28.5, '#7dffdf']
    ];
    for (const [lx, by, tx, ty, col] of tiers) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(lx + sway * 0.4, by);
      ctx.lineTo(tx + sway * 0.8, ty);
      ctx.lineTo(-lx + sway * 0.4, by);
      ctx.closePath();
      ctx.fill();
    }
  } else if (p.type === 'tree_forked') {
    // Forked bonsai-style twin-canopy tree
    ctx.strokeStyle = '#2d1147';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 1);
    ctx.lineTo(0, -8);
    ctx.quadraticCurveTo(-2, -11, -5.5 + sway * 0.4, -14.5);
    ctx.moveTo(0, -8);
    ctx.quadraticCurveTo(2.5, -10.5, 5.2 + sway * 0.4, -12.5);
    ctx.stroke();

    const puff = (cx, cy, r, col) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    };
    puff(-5.5 + sway * 0.6, -15.5, 4.8, '#076b5a');
    puff(-6.2 + sway * 0.6, -16.8, 3.6, '#00e6b4');
    puff(5.2 + sway * 0.6, -13.5, 4.0, '#055449');
    puff(4.6 + sway * 0.6, -14.5, 2.9, '#7dffdf');
  } else if (p.type === 'tree_blossom') {
    // Synthwave Cherry-Blossom tree with glowing pink/magenta canopy
    ctx.fillStyle = '#2d1147';
    ctx.beginPath();
    ctx.moveTo(-2.2, 1);
    ctx.quadraticCurveTo(-1.0, -6, -1.2 + sway * 0.3, -13);
    ctx.lineTo(1.4 + sway * 0.3, -13);
    ctx.quadraticCurveTo(1.2, -6, 2.6, 1);
    ctx.closePath();
    ctx.fill();

    ctx.translate(sway, -15);
    const bPuff = (cx, cy, r, col) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    };
    bPuff(-4.2, 1.2, 5.4, '#8f1d69');
    bPuff(4.2, 1.5, 5.0, '#731454');
    bPuff(0, -1.5, 6.8, '#d93898');
    bPuff(-2.8, -2.8, 4.6, '#ff6ec7');
    bPuff(2.6, -1.5, 4.0, '#ff42b3');
    bPuff(-1.2, -4.8, 3.2, '#ffc2eb');
  } else if (p.type === 'tree_tall') {
    // Tall synthwave cypress with neon cyan/magenta gradient glow
    ctx.fillStyle = '#2d1147';
    ctx.beginPath();
    ctx.moveTo(-1.8, 1);
    ctx.lineTo(-1.0 + sway * 0.4, -14);
    ctx.lineTo(1.0 + sway * 0.4, -14);
    ctx.lineTo(2.0, 1);
    ctx.closePath();
    ctx.fill();

    ctx.translate(sway, -16);
    const g = ctx.createLinearGradient(-5, -8, 5, 6);
    g.addColorStop(0, '#7dffdf');
    g.addColorStop(0.5, '#00cfa5');
    g.addColorStop(1, '#2a165e');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, 5.6, 8.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 85, 190, 0.32)';
    ctx.beginPath();
    ctx.ellipse(2.0, -2.0, 2.0, 4.2, 0.15, 0, Math.PI * 2);
    ctx.fill();
  } else if (p.type === 'bush') {
    const drawPuff = (cx, cy, r, col) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    };
    // Rich darker synth-emerald background foliage matching the brighter foreground green
    drawPuff(-4.2, -2.5, 4.0, '#076b5a');
    drawPuff(4.2, -2.2, 3.8, '#06594c');
    drawPuff(0, -4.4, 5.2, '#087d68');
    // Foreground bright synth-emerald puffs + highlight
    drawPuff(-1.8, -5.0, 3.5, '#00cfa3');
    drawPuff(2.5, -4.2, 2.8, '#00b892');
    drawPuff(-2.0, -6.2, 1.8, '#85ffe2');
    if (p.berries) {
      ctx.fillStyle = p.berries;
      const berrySpots = [
        [-4.0, -2.8],
        [-1.6, -5.4],
        [0.4, -3.5],
        [2.6, -4.4],
        [4.2, -2.1],
        [-2.8, -1.8]
      ];
      for (const [bx, by] of berrySpots) {
        ctx.beginPath();
        ctx.arc(bx, by, 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (p.type === 'palm_left' || p.type === 'palm_right') {
    // Iconic Synthwave Beach Palm Tree leaning gently toward the ocean!
    const dir = p.type === 'palm_left' ? -1 : 1;
    const topX = dir * 6.5 + sway * 1.3;
    const topY = -22;

    // Curved tapered dark-violet ringed trunk
    ctx.strokeStyle = '#331252';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 1.5);
    ctx.quadraticCurveTo(dir * 1.5, -11, topX, topY);
    ctx.stroke();

    // Hot sunset rim highlight along trunk curve
    ctx.strokeStyle = 'rgba(255, 70, 175, 0.55)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-dir * 1.1, 0.5);
    ctx.quadraticCurveTo(dir * 0.4, -11, topX - dir * 0.7, topY);
    ctx.stroke();

    // Sweeping arched synth-emerald / cyan palm fronds
    ctx.translate(topX, topY);
    const frondDefs = [
      [-11, 3, -6, -5, '#00e6b4'],
      [11, 3, 6, -5, '#00c4a7'],
      [-9, -5, -4, -8, '#7dffdf'],
      [9, -5, 4, -8, '#00f5ff'],
      [-6, 7, -5, 1, '#0b7d7d'],
      [6, 7, 5, 1, '#0b7d7d']
    ];
    for (const [fx, fy, cx, cy, col] of frondDefs) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(cx, cy - 2.2, fx + sway * 0.6, fy);
      ctx.quadraticCurveTo(cx, cy + 1.4, 0, 1.2);
      ctx.closePath();
      ctx.fill();
    }
    // Tiny glowing synth coconuts
    ctx.fillStyle = '#ff42b3';
    ctx.beginPath();
    ctx.arc(-1.2, 1.8, 1.2, 0, Math.PI * 2);
    ctx.arc(1.2, 2.0, 1.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (p.type === 'statue_liberty') {
    // Half-buried Statue of Liberty tilted in the beach sand!
    ctx.save();
    ctx.translate(-4, 0.5);
    ctx.rotate(-0.34);

    // Draped oxidized-copper torso & shoulder emerging from sand
    ctx.fillStyle = '#1b6d63';
    ctx.beginPath();
    ctx.moveTo(-7.5, 4);
    ctx.lineTo(-5.8, -11);
    ctx.lineTo(5.2, -10.5);
    ctx.lineTo(7.2, 4);
    ctx.closePath();
    ctx.fill();

    // Toga fold & rim highlights
    ctx.fillStyle = '#38bfa7';
    ctx.beginPath();
    ctx.moveTo(-5.4, -10.5);
    ctx.lineTo(-1.0, -10.5);
    ctx.lineTo(-4.2, 2.5);
    ctx.lineTo(-6.8, 2.5);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#7dffdf';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(-3.2, -9.5);
    ctx.lineTo(2.4, -1.5);
    ctx.moveTo(-0.8, -9.5);
    ctx.lineTo(3.8, -2.5);
    ctx.stroke();

    // Left arm & tablet half-submerged
    ctx.fillStyle = '#2a9685';
    ctx.fillRect(3.2, -7.8, 4.2, 5.4);
    ctx.strokeStyle = '#144f48';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(3.2, -7.8, 4.2, 5.4);

    // Raised right arm holding the torch
    ctx.strokeStyle = '#2ea390';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4.8, -10);
    ctx.lineTo(-7.2, -21);
    ctx.stroke();

    // Unlit weathered copper torch cup
    ctx.fillStyle = '#2ea390';
    ctx.beginPath();
    ctx.moveTo(-8.8, -21);
    ctx.lineTo(-5.6, -21);
    ctx.lineTo(-6.3, -23.0);
    ctx.lineTo(-8.1, -23.0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#144f48';
    ctx.fillRect(-8.3, -23.4, 2.2, 0.7);

    // Head & neck
    ctx.fillStyle = '#2ea390';
    ctx.fillRect(-1.8, -13.2, 3.2, 2.8);
    ctx.beginPath();
    ctx.arc(-0.2, -15.4, 3.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7dffdf';
    ctx.beginPath();
    ctx.arc(-0.9, -15.8, 1.3, 0, Math.PI * 2);
    ctx.fill();

    // Iconic 7-spike Liberty crown
    ctx.strokeStyle = '#7dffdf';
    ctx.lineWidth = 0.85;
    for (let s = -3; s <= 3; s++) {
      const ang = -Math.PI / 2 + s * 0.34;
      ctx.beginPath();
      ctx.moveTo(-0.2 + Math.cos(ang) * 2.6, -15.8 + Math.sin(ang) * 2.6);
      ctx.lineTo(-0.2 + Math.cos(ang) * 5.6, -15.8 + Math.sin(ang) * 5.6);
      ctx.stroke();
    }
    ctx.restore();
  } else if (p.type === 'stargate') {
    // Stargate sitting on a stepped stone pedestal with glowing chevrons & shimmering event horizon!
    ctx.save();
    ctx.translate(-4, 0);

    // Shimmering liquid-cyan event horizon inside the gate
    const cx = 0;
    const cy = -10.5;
    const rOuter = 10.2;
    const rInner = 7.4;
    const pulse = 0.78 + 0.22 * Math.sin(time * 3.4 + p.x);

    const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, rInner);
    grad.addColorStop(0, `rgba(180, 252, 255, ${0.88 * pulse})`);
    grad.addColorStop(0.55, `rgba(0, 212, 255, ${0.72 * pulse})`);
    grad.addColorStop(1, 'rgba(18, 86, 168, 0.85)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, rInner, 0, Math.PI * 2);
    ctx.fill();

    // Subtle concentric water-ripple rings on the event horizon
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = 0.55;
    for (let k = 0; k < 2; k++) {
      const rr = ((time * 3.5 + k * 3.6) % (rInner - 1)) + 1;
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Carved dark-slate naquadah ring
    ctx.strokeStyle = '#47556e';
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.arc(cx, cy, (rOuter + rInner) * 0.5, 0, Math.PI * 2);
    ctx.stroke();

    // Inner bevel & outer rim highlight
    ctx.strokeStyle = '#7e91b0';
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, rInner, 0, Math.PI * 2);
    ctx.stroke();

    // 9 evenly-spaced chevrons around the ring (7 visible above pedestal, 2 tucked behind base)
    for (let c = 0; c < 9; c++) {
      const ang = -Math.PI / 2 + (c * Math.PI * 2) / 9;
      const vx = cx + Math.cos(ang) * ((rOuter + rInner) * 0.5);
      const vy = cy + Math.sin(ang) * ((rOuter + rInner) * 0.5);
      ctx.save();
      ctx.translate(vx, vy);
      ctx.rotate(ang + Math.PI / 2);
      ctx.fillStyle = '#ff9d3b';
      ctx.beginPath();
      ctx.moveTo(-1.15, -1.15);
      ctx.lineTo(1.15, -1.15);
      ctx.lineTo(0, 1.15);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Stepped stone pedestal & ramp at the base
    ctx.fillStyle = '#2d354a';
    ctx.fillRect(-11.5, -2.6, 23, 2.8);
    ctx.fillStyle = '#434f6b';
    ctx.fillRect(-8.5, -4.4, 17, 2.0);
    ctx.restore();
  } else if (p.type === 'monolith') {
    // 2001: A Space Odyssey 1:4:9 obsidian slab
    ctx.save();
    ctx.translate(-4, 0);
    ctx.fillStyle = '#070612';
    ctx.fillRect(-3.6, -21, 7.2, 21);
    ctx.strokeStyle = 'rgba(0, 245, 255, 0.55)';
    ctx.lineWidth = 0.65;
    ctx.strokeRect(-3.6, -21, 7.2, 21);
    ctx.fillStyle = 'rgba(255, 66, 179, 0.16)';
    ctx.fillRect(-3.2, -20.5, 2.0, 20);
    ctx.restore();
  } else if (p.type === 'delorean') {
    // Back to the Future DeLorean with twin flame tire tracks & cyan flux glow
    ctx.save();
    ctx.translate(-4, 0);
    // Twin flame tire tracks behind it
    ctx.fillStyle = '#ff6d2e';
    ctx.fillRect(-19, -0.8, 10, 0.9);
    ctx.fillStyle = '#ffcf54';
    ctx.fillRect(-17, -1.3, 7, 0.6);
    // Brushed-steel wedge body
    ctx.fillStyle = '#b9c6d8';
    ctx.beginPath();
    ctx.moveTo(-9, -1.5);
    ctx.lineTo(-9, -4.8);
    ctx.lineTo(-4, -7.2);
    ctx.lineTo(3, -7.2);
    ctx.lineTo(9, -3.5);
    ctx.lineTo(9, -1.5);
    ctx.closePath();
    ctx.fill();
    // Open gullwing door & flux-capacitor cyan trim
    ctx.strokeStyle = '#9aa8bd';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-1, -7.2);
    ctx.lineTo(2, -11.5);
    ctx.stroke();
    ctx.fillStyle = '#00f5ff';
    ctx.fillRect(-8.5, -3.4, 17, 0.9);
    // Wheels
    ctx.fillStyle = '#181826';
    ctx.beginPath();
    ctx.arc(-5.5, -1.5, 1.8, 0, Math.PI * 2);
    ctx.arc(5.5, -1.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (p.type === 'walle') {
    // Weathered yellow WALL-E robot
    ctx.save();
    ctx.translate(-4, 0);
    // Treads
    ctx.fillStyle = '#2b2d3b';
    ctx.beginPath();
    ctx.roundRect(-4.5, -2.8, 9, 2.8, 1.2);
    ctx.fill();
    // Boxy yellow compactor body
    ctx.fillStyle = '#e5a93c';
    ctx.fillRect(-3.6, -7.5, 7.2, 5.0);
    ctx.fillStyle = '#9c6e24';
    ctx.fillRect(-2.5, -6.5, 5.0, 1.5);
    // Neck & binocular eyes
    ctx.strokeStyle = '#9aa3b2';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, -7.5);
    ctx.lineTo(0, -10.5);
    ctx.stroke();
    ctx.fillStyle = '#c9d4e3';
    ctx.fillRect(-3.2, -12.4, 2.8, 2.2);
    ctx.fillRect(0.4, -12.4, 2.8, 2.2);
    ctx.fillStyle = '#182436';
    ctx.beginPath();
    ctx.arc(-1.8, -11.3, 0.7, 0, Math.PI * 2);
    ctx.arc(1.8, -11.3, 0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (p.type === 'r2d2') {
    // R2-D2 astromech droid
    ctx.save();
    ctx.translate(-4, 0);
    ctx.fillStyle = '#d9e3f0';
    ctx.fillRect(-3.2, -7.5, 6.4, 6.5);
    // Side legs
    ctx.fillRect(-4.2, -6.5, 1.2, 6.5);
    ctx.fillRect(3.0, -6.5, 1.2, 6.5);
    // Blue dome & panels
    ctx.fillStyle = '#2d72d9';
    ctx.beginPath();
    ctx.arc(0, -7.5, 3.2, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(-2.0, -6.2, 4.0, 1.2);
    ctx.fillRect(-1.4, -4.2, 2.8, 1.2);
    // Blinking holoprojector LED
    ctx.fillStyle = Math.sin(time * 4.2) > 0 ? '#ff3864' : '#00f5ff';
    ctx.beginPath();
    ctx.arc(0, -8.8, 0.75, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (p.type === 'portal_cube') {
    // Companion Cube + Aperture Turret
    ctx.save();
    ctx.translate(-4, 0);
    // Companion Cube
    ctx.fillStyle = '#b9c4d6';
    ctx.fillRect(-6.5, -6.5, 6.5, 6.5);
    ctx.strokeStyle = '#ff59a3';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(-6.5, -6.5, 6.5, 6.5);
    ctx.fillStyle = '#ff59a3';
    ctx.beginPath();
    ctx.arc(-3.25, -3.25, 1.4, 0, Math.PI * 2);
    ctx.fill();
    // Small white Aperture Turret with red laser dot
    ctx.strokeStyle = '#8b95a8';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(5.0, -3.5);
    ctx.lineTo(3.2, 0);
    ctx.moveTo(5.0, -3.5);
    ctx.lineTo(6.8, 0);
    ctx.stroke();
    ctx.fillStyle = '#eef4ff';
    ctx.beginPath();
    ctx.ellipse(5.0, -5.2, 2.0, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff2e55';
    ctx.beginPath();
    ctx.arc(6.0, -5.4, 0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 46, 85, 0.45)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(6.4, -5.4);
    ctx.lineTo(14.0, -5.4);
    ctx.stroke();
    ctx.restore();
  } else if (p.type === 'xeno_egg') {
    // Pulsing Xenomorph Ovomorph Egg in a cave
    ctx.save();
    ctx.translate(-4, 0);
    const pulse = 0.92 + 0.08 * Math.sin(time * 2.8);
    ctx.fillStyle = '#293b2a';
    ctx.beginPath();
    ctx.ellipse(0, -5.5 * pulse, 4.2, 6.0 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#567844';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    // Bioluminescent top slit
    ctx.fillStyle = '#9eff63';
    ctx.beginPath();
    ctx.ellipse(0, -10.2 * pulse, 1.7, 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (p.type === 'xwing_pond') {
    // Dagobah-style crashed X-Wing emerging from pond
    ctx.save();
    ctx.translate(-4, 0);
    ctx.rotate(-0.42);
    ctx.fillStyle = '#cfd8e6';
    ctx.beginPath();
    ctx.moveTo(-6, -2.5);
    ctx.lineTo(11, -1.2);
    ctx.lineTo(11, 1.2);
    ctx.lineTo(-6, 2.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ff4d6d';
    ctx.fillRect(3, -1.4, 4, 0.9);
    // Open S-foil wings
    ctx.strokeStyle = '#b4c2d8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-4, -1.8);
    ctx.lineTo(-10, -8.5);
    ctx.moveTo(-4, 1.8);
    ctx.lineTo(-9, 6.0);
    ctx.stroke();
    // Astromech dome
    ctx.fillStyle = '#2d72d9';
    ctx.beginPath();
    ctx.arc(0.5, -2.2, 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (p.type === 'fern') {
    const fronds = [
      [-6, -5, -2, -7],
      [6, -5, 2, -7],
      [-4, -8, -1, -9],
      [4, -8, 1, -9],
      [0, -9.5, 0.5, -6]
    ];
    ctx.strokeStyle = p.x % 16 === 0 ? '#ff42b3' : '#00f5ba';
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    for (const [tx, ty, cx, cy] of fronds) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(cx + sway * 0.4, cy, tx + sway * 0.6, ty);
      ctx.stroke();
    }
  } else if (p.type === 'crystal_cluster') {
    // Dual-tone Neon Magenta & Electric Cyan crystal shards!
    const shards = [
      [-4.2, 0, -6.2, -7.5, -2.2, -8.5, -0.8, 0, '#9d2be0', '#ff80e5'],
      [0.8, 0, 2.4, -10.5, 5.4, -8.2, 4.4, 0, '#0088cc', '#78f9ff'],
      [-2.2, 0, -0.4, -12.8, 2.6, -10.8, 2.2, 0, '#ff2e97', '#ffd6f5']
    ];
    for (const [x1, y1, x2, y2, x3, y3, x4, y4, body, hi] of shards) {
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x3, y3);
      ctx.lineTo(x4, y4);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = hi;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo((x2 + x3) * 0.5, (y2 + y3) * 0.5);
      ctx.lineTo((x1 + x4) * 0.5, y1);
      ctx.closePath();
      ctx.fill();
    }
  } else if (p.type === 'stalactite_sm' || p.type === 'stalactite_lg') {
    const w = p.type === 'stalactite_lg' ? 5.8 : 3.8;
    const h = p.type === 'stalactite_lg' ? 18 : 11;
    const isPink = p.colorVariant ? p.colorVariant === 'magenta' : ((p.x / 8) % 2 === 0);
    ctx.fillStyle = isPink ? '#8a1c8a' : '#0f5c8a';
    ctx.beginPath();
    ctx.moveTo(-w, -1);
    ctx.lineTo(w, -1);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Crisp flat faceted neon highlight (zero per-stalactite gradient allocation for fast Firefox rendering)
    ctx.fillStyle = isPink ? '#ff42a8' : '#00e6ff';
    ctx.beginPath();
    ctx.moveTo(-w, -1);
    ctx.lineTo(0, -1);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = isPink ? '#ffb8ec' : '#d6ffff';
    ctx.beginPath();
    ctx.moveTo(-w * 0.72, -1);
    ctx.lineTo(-w * 0.18, -1);
    ctx.lineTo(0, h * 0.55);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

function drawDome(ctx, x, y, time) {
  ctx.save();
  ctx.translate(x + 10, y + 1);
  ctx.scale(1.5, 1.5);

  const glow = ctx.createRadialGradient(0, -4, 1, 0, -4, 15);
  glow.addColorStop(0, 'rgba(0, 245, 255, 0.34)');
  glow.addColorStop(0.6, 'rgba(255, 46, 151, 0.14)');
  glow.addColorStop(1, 'rgba(0, 245, 255, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, -4, 15, 0, Math.PI * 2);
  ctx.fill();

  const glass = ctx.createLinearGradient(-8, -11, 8, -2);
  glass.addColorStop(0, '#c4ffff');
  glass.addColorStop(0.45, '#00e1ff');
  glass.addColorStop(1, '#581c87');
  ctx.fillStyle = glass;
  ctx.strokeStyle = '#120726';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.arc(0, -3.2, 8.2, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.82)';
  ctx.lineWidth = 1.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, -3.2, 6.2, Math.PI * 1.15, Math.PI * 1.48);
  ctx.stroke();

  // Dark cyber-chrome collar
  ctx.fillStyle = '#483473';
  roundRect(ctx, -9.8, -3.6, 19.6, 4.2, 1.1);
  ctx.fill();
  ctx.strokeStyle = '#120726';
  ctx.lineWidth = 0.75;
  ctx.stroke();

  // Glowing hot-pink / warm gold airlock
  ctx.fillStyle = Math.sin(time * 2.5) > -0.8 ? '#ff42b3' : '#9e1969';
  roundRect(ctx, -2.0, -3.0, 4.0, 3.2, 0.8);
  ctx.fill();

  ctx.restore();
}

// Grand Home Base Command Complex: oversized emerald-gold Command Bio-Dome, fuel silos, comms dish & tower!
function drawBaseComplex(ctx, pad, time) {
  const pulse = 0.65 + Math.sin(time * 3.2) * 0.35;
  const blink = Math.sin(time * 5.2) > 0;

  // --- 1. LEFT SIDE: Grand Command Bio-Dome with Golden Ribs & Spire Beacon (50% larger) ---
  ctx.save();
  const domeCx = pad.leftPx - 25;
  const domeY = pad.y + 1;
  ctx.translate(domeCx, domeY);
  ctx.scale(1.5, 1.5);

  // Lush emerald-cyan atmospheric halo
  const halo = ctx.createRadialGradient(0, -8, 2, 0, -8, 26);
  halo.addColorStop(0, `rgba(0, 255, 170, ${(0.36 * pulse).toFixed(3)})`);
  halo.addColorStop(0.55, 'rgba(0, 245, 255, 0.16)');
  halo.addColorStop(1, 'rgba(0, 255, 170, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, -8, 26, 0, Math.PI * 2);
  ctx.fill();

  // Top spire antenna on dome crown
  ctx.strokeStyle = '#525b6b';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(0, -16.5);
  ctx.lineTo(0, -23.5);
  ctx.stroke();
  ctx.fillStyle = blink ? '#00ffaa' : '#525b6b';
  ctx.beginPath();
  ctx.arc(0, -24, 1.55, 0, Math.PI * 2);
  ctx.fill();

  // Large Bio-Dome glass shell
  const glass = ctx.createLinearGradient(-12, -17, 12, -3);
  glass.addColorStop(0, '#e6fff7');
  glass.addColorStop(0.38, '#00ffaa');
  glass.addColorStop(0.75, '#00b8d4');
  glass.addColorStop(1, '#311263');
  ctx.fillStyle = glass;
  ctx.strokeStyle = '#120726';
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.arc(0, -4.6, 12.6, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Dark gunmetal gray structural dome ribs
  ctx.strokeStyle = 'rgba(72, 80, 96, 0.84)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.ellipse(0, -4.6, 5.4, 12.4, 0, Math.PI, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -17.0);
  ctx.lineTo(0, -4.6);
  ctx.stroke();

  // Crisp specular highlight arc
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.86)';
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, -4.6, 9.8, Math.PI * 1.14, Math.PI * 1.44);
  ctx.stroke();

  // Reinforced metallic habitat base collar
  ctx.fillStyle = '#3f2a6b';
  ctx.strokeStyle = '#120726';
  ctx.lineWidth = 0.85;
  roundRect(ctx, -14.8, -5.2, 29.6, 5.6, 1.3);
  ctx.fill();
  ctx.stroke();

  // Dark gunmetal trim stripe
  ctx.fillStyle = '#525b6b';
  ctx.fillRect(-13.8, -5.0, 27.6, 0.9);

  // Illuminated Command Bay windows + emerald central airlock
  ctx.fillStyle = '#00ffaa';
  roundRect(ctx, -2.5, -3.6, 5.0, 3.6, 0.8);
  ctx.fill();
  ctx.fillStyle = '#636e82';
  roundRect(ctx, -10.8, -3.2, 3.6, 1.8, 0.5);
  ctx.fill();
  roundRect(ctx, 7.2, -3.2, 3.6, 1.8, 0.5);
  ctx.fill();
  ctx.restore();
}

function drawBeacon(ctx, x, y, glowCol, lit) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#382561';
  roundRect(ctx, -1.0, -7.2, 2.0, 7.2, 0.6);
  ctx.fill();
  ctx.fillStyle = '#6c52a3';
  roundRect(ctx, -2.2, -1.6, 4.4, 1.8, 0.5);
  ctx.fill();
  if (lit) {
    ctx.fillStyle = glowCol;
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    ctx.arc(0, -7.6, 6.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.42;
    ctx.beginPath();
    ctx.arc(0, -7.6, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = lit ? glowCol : '#2c174a';
  ctx.beginPath();
  ctx.arc(0, -7.6, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawColonist(ctx, x, y, time) {
  const wave = Math.sin(time * 10);
  ctx.save();
  ctx.translate(x, y);

  ctx.strokeStyle = '#a81970';
  ctx.lineWidth = 1.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-1, -2.5);
  ctx.lineTo(-1.3, 0);
  ctx.moveTo(1, -2.5);
  ctx.lineTo(1.3, 0);
  ctx.stroke();

  ctx.fillStyle = '#ff3ba7';
  roundRect(ctx, -1.8, -5.2, 3.6, 3.2, 1);
  ctx.fill();

  ctx.strokeStyle = '#ff80ca';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(1.5, -4.5);
  ctx.lineTo(3.6, -6.4 + wave * 1.4);
  ctx.stroke();

  ctx.fillStyle = '#f5ebff';
  ctx.beginPath();
  ctx.arc(0, -6.6, 2.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#00f5ff';
  ctx.beginPath();
  ctx.ellipse(0.5, -6.6, 1.2, 0.9, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawCollectibleCrystal(ctx, x, y, time, phase) {
  const bob = Math.sin(time * 3.5 + phase) * 2.2;
  const pulse = 0.8 + Math.sin(time * 5 + phase) * 0.2;
  ctx.save();
  ctx.translate(x, y + bob);

  // Fast concentric neon crystal halo (zero per-crystal radial gradient allocation!)
  ctx.fillStyle = 'rgba(255, 46, 151, 0.16)';
  ctx.beginPath();
  ctx.arc(0, 0, 11.5 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0, 245, 255, 0.28)';
  ctx.beginPath();
  ctx.arc(0, 0, 7.2 * pulse, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ff2e97';
  ctx.beginPath();
  ctx.moveTo(0, -5.5);
  ctx.lineTo(3.9, 0);
  ctx.lineTo(0, 5.5);
  ctx.lineTo(-3.9, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#00f5ff';
  ctx.beginPath();
  ctx.moveTo(0, -5.5);
  ctx.lineTo(0, 5.5);
  ctx.lineTo(-3.9, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -5.5);
  ctx.lineTo(1.5, -1.2);
  ctx.lineTo(-1.8, -0.6);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
