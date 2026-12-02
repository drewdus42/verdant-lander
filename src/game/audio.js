// Procedural Retro SFX Synthesizer + Sample-Accurate Synced Dual-Loop Synthwave Music Crossfader
// Loop A: Free flight / no active mission | Loop B: Active delivery/transport mission
// Both loops start at the exact same AudioContext timestamp so they stay sample-locked in sync forever.

import loopAUrl from '../../music/80s Synthwave Loop A.wav?url';
import loopBUrl from '../../music/80s Synthwave Loop B.wav?url';

const MUSIC_VOLUME = 0.16;
const CROSSFADE_SEC = 1.1;

export class RetroAudio {
  constructor(settings = {}) {
    this.ctx = null;
    this.musicVol = typeof settings.musicVol === 'number' ? settings.musicVol : 0.75;
    this.sfxVol = typeof settings.sfxVol === 'number' ? settings.sfxVol : 0.8;
    this.muted = Boolean(settings.muted);
    this.thrusterGain = null;
    this.thrusterFilter = null;
    this.sfxMaster = null;
    this.initialized = false;

    // Dual-loop synced music engine
    this.musicLoading = false;
    this.musicStarted = false;
    this.missionActive = false;
    this.musicMaster = null;
    this.gainA = null;
    this.gainB = null;
    this.srcA = null;
    this.srcB = null;
  }

  unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.musicStarted && !this.musicLoading) {
        this.startSyncedMusicLoops();
      }
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();

      // Continuous white-noise thruster roar
      const sampleRate = this.ctx.sampleRate;
      const len = sampleRate * 1.5;
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 180;
      filter.Q.value = 1.4;

      // Dedicated SFX & Music master buses for independent volume sliders
      this.sfxMaster = this.ctx.createGain();
      this.sfxMaster.gain.value = this.muted ? 0 : this.sfxVol;
      this.sfxMaster.connect(this.ctx.destination);

      this.musicMaster = this.ctx.createGain();
      this.musicMaster.gain.value = this.muted ? 0 : this.musicVol;
      this.musicMaster.connect(this.ctx.destination);

      const gain = this.ctx.createGain();
      gain.gain.value = 0;

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxMaster);
      noise.start();

      this.thrusterFilter = filter;
      this.thrusterGain = gain;

      this.initialized = true;
      this.startSyncedMusicLoops();
    } catch {
      // AudioContext not available
    }
  }

  async startSyncedMusicLoops() {
    if (!this.ctx || this.musicLoading || this.musicStarted) return;
    this.musicLoading = true;
    try {
      const [resA, resB] = await Promise.all([fetch(loopAUrl), fetch(loopBUrl)]);
      const [arrA, arrB] = await Promise.all([resA.arrayBuffer(), resB.arrayBuffer()]);
      const [bufA, bufB] = await Promise.all([
        this.ctx.decodeAudioData(arrA),
        this.ctx.decodeAudioData(arrB)
      ]);

      const gainA = this.ctx.createGain();
      const gainB = this.ctx.createGain();
      gainA.gain.value = this.missionActive ? 0 : MUSIC_VOLUME;
      gainB.gain.value = this.missionActive ? MUSIC_VOLUME : 0;

      gainA.connect(this.musicMaster);
      gainB.connect(this.musicMaster);

      const srcA = this.ctx.createBufferSource();
      const srcB = this.ctx.createBufferSource();
      srcA.buffer = bufA;
      srcB.buffer = bufB;
      srcA.loop = true;
      srcB.loop = true;

      srcA.connect(gainA);
      srcB.connect(gainB);

      // Start BOTH loops at the exact same sample timestamp so they stay locked in sync!
      const startAt = this.ctx.currentTime + 0.05;
      srcA.start(startAt);
      srcB.start(startAt);

      this.gainA = gainA;
      this.gainB = gainB;
      this.srcA = srcA;
      this.srcB = srcB;
      this.musicStarted = true;
      this.applyMusicCrossfade(true);
    } catch {
      // Gracefully continue with SFX if music files cannot decode
    } finally {
      this.musicLoading = false;
    }
  }

  setMissionMusic(hasActiveMission) {
    const next = Boolean(hasActiveMission);
    if (this.missionActive === next) return;
    this.missionActive = next;
    this.applyMusicCrossfade(false);
  }

  applyMusicCrossfade(immediate = false) {
    if (!this.ctx || !this.gainA || !this.gainB) return;
    const now = this.ctx.currentTime;
    const targetA = this.missionActive ? 0.0 : MUSIC_VOLUME;
    const targetB = this.missionActive ? MUSIC_VOLUME : 0.0;

    this.gainA.gain.cancelScheduledValues(now);
    this.gainB.gain.cancelScheduledValues(now);

    if (immediate) {
      this.gainA.gain.setValueAtTime(targetA, now);
      this.gainB.gain.setValueAtTime(targetB, now);
    } else {
      this.gainA.gain.setValueAtTime(this.gainA.gain.value, now);
      this.gainB.gain.setValueAtTime(this.gainB.gain.value, now);
      this.gainA.gain.linearRampToValueAtTime(targetA, now + CROSSFADE_SEC);
      this.gainB.gain.linearRampToValueAtTime(targetB, now + CROSSFADE_SEC);
    }
  }

  setMusicVolume(vol) {
    this.musicVol = Math.max(0, Math.min(1, Number(vol) || 0));
    this.muted = this.musicVol <= 0.001 && this.sfxVol <= 0.001;
    if (this.ctx && this.musicMaster) {
      const now = this.ctx.currentTime;
      this.musicMaster.gain.cancelScheduledValues(now);
      this.musicMaster.gain.setTargetAtTime(this.musicVol, now, 0.04);
    }
  }

  setSfxVolume(vol) {
    this.sfxVol = Math.max(0, Math.min(1, Number(vol) || 0));
    this.muted = this.musicVol <= 0.001 && this.sfxVol <= 0.001;
    if (this.ctx && this.sfxMaster) {
      const now = this.ctx.currentTime;
      this.sfxMaster.gain.cancelScheduledValues(now);
      this.sfxMaster.gain.setTargetAtTime(this.sfxVol, now, 0.03);
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.thrusterGain && muted) {
      this.thrusterGain.gain.setTargetAtTime(0, now, 0.03);
    }
    if (this.sfxMaster) {
      this.sfxMaster.gain.cancelScheduledValues(now);
      this.sfxMaster.gain.setTargetAtTime(muted ? 0 : this.sfxVol, now, 0.05);
    }
    if (this.musicMaster) {
      this.musicMaster.gain.cancelScheduledValues(now);
      this.musicMaster.gain.setTargetAtTime(muted ? 0 : this.musicVol, now, 0.08);
    }
  }

  suspendForBackground() {
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  resumeFromBackground() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  updateThruster(power) {
    if (!this.initialized || !this.ctx || !this.thrusterGain) return;
    const now = this.ctx.currentTime;
    if (this.muted || this.sfxVol <= 0.001 || power <= 0.02) {
      this.thrusterGain.gain.setTargetAtTime(0, now, 0.04);
      return;
    }
    const targetGain = Math.min(0.15, 0.05 + power * 0.075);
    const targetFreq = 140 + power * 180;
    this.thrusterGain.gain.setTargetAtTime(targetGain, now, 0.04);
    this.thrusterFilter.frequency.setTargetAtTime(targetFreq, now, 0.05);
  }

  tone(freq, dur, type = 'square', vol = 0.1, slideTo = null, delay = 0) {
    if (this.muted || this.sfxVol <= 0.001 || !this.ctx || !this.sfxMaster) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), now + dur);
    }
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.sfxMaster);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playClick() {
    this.unlock();
    this.tone(520, 0.05, 'square', 0.07, 680);
  }

  playLanding() {
    this.tone(330, 0.09, 'triangle', 0.11, 440, 0);
    this.tone(523, 0.14, 'triangle', 0.11, 660, 0.08);
  }

  playPickup() {
    this.tone(440, 0.08, 'square', 0.08, null, 0);
    this.tone(554, 0.08, 'square', 0.08, null, 0.07);
    this.tone(659, 0.14, 'square', 0.09, null, 0.14);
  }

  playDelivery() {
    this.tone(523, 0.09, 'square', 0.09, null, 0);
    this.tone(659, 0.09, 'square', 0.09, null, 0.08);
    this.tone(784, 0.09, 'square', 0.09, null, 0.16);
    this.tone(1046, 0.24, 'triangle', 0.12, null, 0.24);
  }

  playCrystal() {
    this.tone(880, 0.07, 'sine', 0.1, 1320, 0);
    this.tone(1320, 0.12, 'triangle', 0.09, 1760, 0.06);
  }

  playHit() {
    this.tone(140, 0.15, 'sawtooth', 0.14, 48, 0);
  }

  playCrash() {
    this.tone(120, 0.4, 'sawtooth', 0.18, 28, 0);
    this.tone(90, 0.5, 'square', 0.14, 24, 0.06);
  }

  playUpgrade() {
    this.tone(440, 0.07, 'triangle', 0.1, null, 0);
    this.tone(587, 0.07, 'triangle', 0.1, null, 0.06);
    this.tone(880, 0.16, 'triangle', 0.11, null, 0.12);
  }
}
