// Gamepad Support for Verdant Lander (W3C Standard Gamepad API)
// - Flight: LB / RB = Left & Right Thrusters (invertible), Left Stick = Camera Pan (invertible),
//   LT / RT Analog Triggers = Smooth Zoom Out / In (invertible), L3 (Left Stick Press) = Recenter on Lander,
//   Start = Pause, X / Y while docked at Base = Open Base
// - Menus: D-Pad 2D spatial navigation (+ Left/Right adjusts focused volume sliders),
//   A = Confirm, B / Start = Back/Resume, LB / RB in Base = Switch Tabs

import { DEFAULT_PAD_BINDS } from './upgrades.js';

const STICK_DEADZONE = 0.16;
const TRIGGER_DEADZONE = 0.08;
const REPEAT_INITIAL = 0.34;
const REPEAT_RATE = 0.11;

export class GamepadManager {
  constructor(engine, meta, overlayRoot, onToast) {
    this.engine = engine;
    this.meta = meta;
    this.overlayRoot = overlayRoot;
    this.onToast = onToast;

    this.prevButtons = [];
    this.navHoldDir = null;
    this.navHoldTimer = 0;
    this.navActive = false; // Shows crisp neon focus ring only while navigating by gamepad
    this.focusedEl = null;
    this.lastFocusIndex = 0;
    this.lastTime = performance.now();
    this.rafId = null;

    // Hide gamepad focus ring cleanly when the user uses mouse/touch
    window.addEventListener('pointerdown', () => {
      if (this.navActive) {
        this.navActive = false;
        this.clearFocusRing();
      }
    }, { passive: true });

    window.addEventListener('vl-overlay-rendered', () => {
      this.onOverlayChanged();
    });

    window.addEventListener('gamepadconnected', (e) => {
      const name = e.gamepad?.id ? e.gamepad.id.split('(')[0].trim().slice(0, 28) : 'GAMEPAD';
      this.onToast?.(`CONTROLLER CONNECTED: ${name.toUpperCase()}`, false);
      this.engine.cb?.onHudUpdate?.(this.engine);
    });

    window.addEventListener('gamepaddisconnected', () => {
      this.engine.setGamepadThrusters(false, false);
      this.prevButtons = [];
      this.onToast?.('CONTROLLER DISCONNECTED', true);
      this.engine.cb?.onHudUpdate?.(this.engine);
    });
  }

  start() {
    this.lastTime = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.poll(dt);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  onOverlayChanged() {
    // Re-sync focus cleanly whenever an overlay renders or updates (tab switch, upgrade click, etc.)
    this.focusedEl = null;
    if (this.navActive && this.engine.mode !== 'playing') {
      const items = this.getFocusableItems();
      if (items.length > 0) {
        if (this.engine.mode === 'gameover') {
          this.lastFocusIndex = 0;
        }
        const idx = Math.max(0, Math.min(items.length - 1, this.lastFocusIndex));
        this.setFocus(items[idx]);
      }
    }
  }

  getActiveGamepad() {
    if (!navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    if (!pads) return null;
    for (let i = 0; i < pads.length; i++) {
      const gp = pads[i];
      if (gp && gp.connected) return gp;
    }
    return null;
  }

  isPressed(gp, idx, threshold = 0.5) {
    const b = gp.buttons[idx];
    if (!b) return false;
    return Boolean(b.pressed || b.value >= threshold);
  }

  justPressed(gp, idx, threshold = 0.5) {
    return this.isPressed(gp, idx, threshold) && !this.prevButtons[idx];
  }

  getTriggerValue(gp, idx) {
    const b = gp.buttons[idx];
    if (!b) return 0;
    const raw = typeof b.value === 'number' ? b.value : (b.pressed ? 1 : 0);
    if (raw <= TRIGGER_DEADZONE) return 0;
    return (raw - TRIGGER_DEADZONE) / (1 - TRIGGER_DEADZONE);
  }

  poll(dt) {
    const gp = this.getActiveGamepad();
    if (!gp) {
      if (this.engine.gpInputs.left || this.engine.gpInputs.right) {
        this.engine.setGamepadThrusters(false, false);
      }
      return;
    }

    // Unlock audio on first gamepad button press
    const anyBtnDown = gp.buttons.some((b) => b && (b.pressed || b.value > 0.5));
    if (anyBtnDown) {
      this.engine.audio.unlock();
    }

    const mode = this.engine.mode;
    if (window.__vlCapturingControl) {
      this.engine.setGamepadThrusters(false, false);
    } else if (mode === 'playing') {
      this.clearFocusRing();
      this.handleFlight(gp, dt);
    } else {
      // Never hold thrusters open while inside a menu overlay
      this.engine.setGamepadThrusters(false, false);
      this.handleMenu(gp, dt);
    }

    // Snapshot button states for next frame's edge detection
    const nextPrev = [];
    for (let i = 0; i < gp.buttons.length; i++) {
      nextPrev[i] = this.isPressed(gp, i);
    }
    this.prevButtons = nextPrev;
  }

  handleFlight(gp, dt) {
    const settings = this.meta.settings || {};
    const binds = settings.padBinds || DEFAULT_PAD_BINDS;
    const btnIdx = (key) => (typeof binds[key] === 'number' ? binds[key] : DEFAULT_PAD_BINDS[key]);

    // 1. Left & Right Thrusters (default LB 4 / RB 5, with optional Invert Bumpers!)
    const rawLeft = this.isPressed(gp, btnIdx('thrustLeft'));
    const rawRight = this.isPressed(gp, btnIdx('thrustRight'));
    const thrustLeft = settings.invertBumpers ? rawRight : rawLeft;
    const thrustRight = settings.invertBumpers ? rawLeft : rawRight;
    this.engine.setGamepadThrusters(thrustLeft, thrustRight);
    this.engine.setGamepadBoost(this.isPressed(gp, btnIdx('boost')));

    // 2. Left Thumbstick (axes 0, 1) = Smooth Camera Pan!
    const ax = gp.axes[0] || 0;
    const ay = gp.axes[1] || 0;
    const mag = Math.hypot(ax, ay);
    if (mag > STICK_DEADZONE) {
      const norm = Math.min(1, (mag - STICK_DEADZONE) / (1 - STICK_DEADZONE));
      const curved = norm * norm;
      const ux = ax / mag;
      const uy = ay / mag;
      const dir = settings.invertStickPan ? 1 : -1;
      // panCameraByScreenDelta subtracts dxCss/scale, so pushing stick right (+ux) pans camera right (-dxCss)
      const panSpeedCss = 560;
      this.engine.panCameraByScreenDelta(dir * ux * curved * panSpeedCss * dt, dir * uy * curved * panSpeedCss * dt);
    }

    // 3. Left & Right Analog Triggers (LT = 6, RT = 7) = Smooth Zoom Out / Zoom In!
    const lt = this.getTriggerValue(gp, 6);
    const rt = this.getTriggerValue(gp, 7);
    const netZoomInput = settings.invertTriggers ? (lt - rt) : (rt - lt);
    if (Math.abs(netZoomInput) > 0.01) {
      const zoomFactor = Math.exp(netZoomInput * 1.45 * dt);
      this.engine.zoomCameraByFactor(zoomFactor, null, null);
    }

    // 4. Recenter Camera on Lander (default L3 / 10)
    if (this.justPressed(gp, btnIdx('recenter'))) {
      this.engine.audio.playClick();
      this.engine.refocusCamera();
    }

    // 5. Pause Game (default Start / 9)
    if (this.justPressed(gp, btnIdx('pause'))) {
      this.engine.audio.playClick();
      this.navActive = true;
      this.lastFocusIndex = 0;
      this.engine.pauseGame();
      return;
    }

    // 6. Attach / Detach Winch (default X / 2) — or open Base Menu when docked at Base
    if (this.justPressed(gp, btnIdx('winch'))) {
      const ws = this.engine.getWinchState ? this.engine.getWinchState() : { mode: 'none' };
      if (ws.mode !== 'none') {
        this.engine.toggleWinch();
      } else if (this.engine.lander.landedPad?.isBase) {
        this.engine.audio.playClick();
        this.navActive = true;
        this.lastFocusIndex = 0;
        this.engine.openBaseHangar();
      }
    }

    // 7. Deploy / Repack Parachute when airborne (default Y / 3) — or open Base Menu when docked at Base
    if (this.justPressed(gp, btnIdx('chute'))) {
      const l = this.engine.lander;
      if (this.engine.runStats.perks?.parachute && !l.landedPad && !l.landedGround) {
        this.engine.toggleParachute();
      } else if (l.landedPad?.isBase) {
        this.engine.audio.playClick();
        this.navActive = true;
        this.lastFocusIndex = 0;
        this.engine.openBaseHangar();
      }
    }
  }

  handleMenu(gp, dt) {
    const mode = this.engine.mode;

    // B (1) or Start (9) closes Pause / Base / Debug back to flight
    if (this.justPressed(gp, 1) || (this.justPressed(gp, 9) && (mode === 'paused' || mode === 'base' || mode === 'debug'))) {
      if (mode === 'paused' || mode === 'base' || mode === 'debug') {
        this.engine.audio.playClick();
        this.engine.resumeFromOverlay();
        return;
      }
    }

    // In tabbed menus (Base & Pause): LB (4) / RB (5) quickly cycle tabs!
    if (mode === 'base' || mode === 'paused') {
      const tabs = Array.from(this.overlayRoot.querySelectorAll('.base-tab'));
      if (tabs.length > 0) {
        const curIdx = tabs.findIndex((t) => t.classList.contains('active'));
        if (this.justPressed(gp, 4)) {
          this.navActive = true;
          this.lastFocusIndex = 0;
          tabs[(curIdx - 1 + tabs.length) % tabs.length].click();
          return;
        }
        if (this.justPressed(gp, 5)) {
          this.navActive = true;
          this.lastFocusIndex = 0;
          tabs[(curIdx + 1) % tabs.length].click();
          return;
        }
      }
    }

    // Determine D-Pad direction (12=Up, 13=Down, 14=Left, 15=Right)
    let dir = null;
    if (this.isPressed(gp, 12)) dir = 'up';
    else if (this.isPressed(gp, 13)) dir = 'down';
    else if (this.isPressed(gp, 14)) dir = 'left';
    else if (this.isPressed(gp, 15)) dir = 'right';

    if (dir) {
      this.navActive = true;
      if (dir !== this.navHoldDir) {
        this.navHoldDir = dir;
        this.navHoldTimer = REPEAT_INITIAL;
        this.navigateDirection(dir);
      } else {
        this.navHoldTimer -= dt;
        if (this.navHoldTimer <= 0) {
          this.navHoldTimer = REPEAT_RATE;
          this.navigateDirection(dir);
        }
      }
    } else {
      this.navHoldDir = null;
      this.navHoldTimer = 0;
    }

    // A (0) = Activate focused control
    if (this.justPressed(gp, 0)) {
      this.navActive = true;
      const items = this.getFocusableItems();
      if (!this.focusedEl || !this.overlayRoot.contains(this.focusedEl)) {
        if (items.length > 0) this.setFocus(items[0]);
      }
      if (this.focusedEl && this.focusedEl.tagName !== 'INPUT') {
        const idx = items.indexOf(this.focusedEl);
        if (idx >= 0) this.lastFocusIndex = idx;
        this.focusedEl.click();
      }
    }
  }

  getFocusableItems() {
    if (!this.overlayRoot) return [];
    const raw = this.overlayRoot.querySelectorAll(
      'button:not(:disabled), .card, input[type="range"]'
    );
    const out = [];
    for (const el of raw) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 4 && rect.height > 4) {
        out.push(el);
      }
    }
    return out;
  }

  clearFocusRing() {
    if (this.focusedEl) {
      this.focusedEl.classList.remove('gp-focus');
      this.focusedEl = null;
    }
  }

  setFocus(el) {
    if (this.focusedEl && this.focusedEl !== el) {
      this.focusedEl.classList.remove('gp-focus');
    }
    this.focusedEl = el;
    if (el) {
      el.classList.add('gp-focus');
      el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      const items = this.getFocusableItems();
      const idx = items.indexOf(el);
      if (idx >= 0) this.lastFocusIndex = idx;
    }
  }

  navigateDirection(dir) {
    const items = this.getFocusableItems();
    if (items.length === 0) return;

    if (!this.focusedEl || !this.overlayRoot.contains(this.focusedEl)) {
      this.setFocus(items[0]);
      this.engine.audio.playClick();
      return;
    }

    // Special handling: Left / Right adjusts focused volume range slider smoothly!
    if (this.focusedEl.tagName === 'INPUT' && this.focusedEl.type === 'range' && (dir === 'left' || dir === 'right')) {
      const cur = Number(this.focusedEl.value) || 0;
      const step = 5;
      const next = Math.max(0, Math.min(100, cur + (dir === 'right' ? step : -step)));
      if (next !== cur) {
        this.focusedEl.value = String(next);
        this.focusedEl.dispatchEvent(new Event('input', { bubbles: true }));
        this.focusedEl.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return;
    }

    const curRect = this.focusedEl.getBoundingClientRect();
    const cx = curRect.left + curRect.width * 0.5;
    const cy = curRect.top + curRect.height * 0.5;

    let best = null;
    let bestScore = Infinity;

    for (const el of items) {
      if (el === this.focusedEl) continue;
      const r = el.getBoundingClientRect();
      const tx = r.left + r.width * 0.5;
      const ty = r.top + r.height * 0.5;
      const dx = tx - cx;
      const dy = ty - cy;

      let primary = 0;
      let perp = 0;
      if (dir === 'up') {
        if (dy >= -4) continue;
        primary = -dy;
        perp = Math.abs(dx);
      } else if (dir === 'down') {
        if (dy <= 4) continue;
        primary = dy;
        perp = Math.abs(dx);
      } else if (dir === 'left') {
        if (dx >= -4) continue;
        primary = -dx;
        perp = Math.abs(dy);
      } else if (dir === 'right') {
        if (dx <= 4) continue;
        primary = dx;
        perp = Math.abs(dy);
      }

      // Favor elements aligned along the travel axis
      const score = primary + perp * 2.2;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }

    // Linear fallback wrap if at the edge of the menu
    if (!best) {
      const idx = items.indexOf(this.focusedEl);
      if (dir === 'down' || dir === 'right') {
        best = items[(idx + 1) % items.length];
      } else {
        best = items[(idx - 1 + items.length) % items.length];
      }
    }

    if (best && best !== this.focusedEl) {
      this.setFocus(best);
      this.engine.audio.playClick();
    }
  }
}
