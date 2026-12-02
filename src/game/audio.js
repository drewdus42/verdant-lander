// Procedural Retro SFX Synthesizer + Streaming Synthwave Music Playlist Rotation
// Automatically discovers and rotates through all audio tracks in verdant-lander/music/.

const musicModules = import.meta.glob('../../music/*.{wav,mp3,ogg,m4a}', {
  eager: true,
  query: '?url',
  import: 'default'
});
const MUSIC_PLAYLIST = Object.values(musicModules);

const MUSIC_VOLUME = 0.16;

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

    // Streaming music playlist player (instant startup, low RAM on mobile phones!)
    this.musicEl = null;
    this.trackIdx = MUSIC_PLAYLIST.length > 0 ? Math.floor(Math.random() * MUSIC_PLAYLIST.length) : 0;
    this.musicStarted = false;
    this.wasPlayingBeforeBg = false;
  }

  unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.musicStarted) {
        this.startPlaylist();
      } else if (this.musicEl && this.musicEl.paused && !this.wasPlayingBeforeBg) {
        this.musicEl.play().catch(() => {});
      }
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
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

        // Dedicated SFX master bus for independent SFX volume slider
        this.sfxMaster = this.ctx.createGain();
        this.sfxMaster.gain.value = this.muted ? 0 : this.sfxVol;
        this.sfxMaster.connect(this.ctx.destination);

        const gain = this.ctx.createGain();
        gain.gain.value = 0;

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxMaster);
        noise.start();

        this.thrusterFilter = filter;
        this.thrusterGain = gain;
      }

      this.initialized = true;
      this.startPlaylist();
    } catch {
      // AudioContext not available
    }
  }

  startPlaylist() {
    if (this.musicStarted || MUSIC_PLAYLIST.length === 0) return;
    const el = new Audio();
    el.preload = 'auto';
    el.loop = MUSIC_PLAYLIST.length === 1;
    el.volume = this.computeMusicGain();

    el.addEventListener('ended', () => {
      if (MUSIC_PLAYLIST.length <= 1) return;
      this.trackIdx = (this.trackIdx + 1) % MUSIC_PLAYLIST.length;
      el.src = MUSIC_PLAYLIST[this.trackIdx];
      el.volume = this.computeMusicGain();
      el.play().catch(() => {});
    });

    el.src = MUSIC_PLAYLIST[this.trackIdx];
    this.musicEl = el;
    this.musicStarted = true;
    el.play().catch(() => {
      this.musicStarted = false;
    });
  }

  computeMusicGain() {
    if (this.muted) return 0;
    return Math.max(0, Math.min(1, MUSIC_VOLUME * this.musicVol));
  }

  setMissionMusic() {
    // Playlist rotates continuously across tracks in music/
  }

  setMusicVolume(vol) {
    this.musicVol = Math.max(0, Math.min(1, Number(vol) || 0));
    this.muted = this.musicVol <= 0.001 && this.sfxVol <= 0.001;
    if (this.musicEl) {
      this.musicEl.volume = this.computeMusicGain();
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
    if (this.musicEl) {
      this.musicEl.volume = this.computeMusicGain();
    }
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.thrusterGain && muted) {
      this.thrusterGain.gain.setTargetAtTime(0, now, 0.03);
    }
    if (this.sfxMaster) {
      this.sfxMaster.gain.cancelScheduledValues(now);
      this.sfxMaster.gain.setTargetAtTime(muted ? 0 : this.sfxVol, now, 0.05);
    }
  }

  suspendForBackground() {
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
    if (this.musicEl && !this.musicEl.paused) {
      this.wasPlayingBeforeBg = true;
      this.musicEl.pause();
    }
  }

  resumeFromBackground() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.musicEl && this.wasPlayingBeforeBg) {
      this.wasPlayingBeforeBg = false;
      this.musicEl.play().catch(() => {});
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

  playLaser() {
    this.unlock();
    this.tone(1500, 0.16, 'sawtooth', 0.06, 240, 0);
    this.tone(920, 0.1, 'square', 0.045, 320, 0.04);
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

  playWarning() {
    this.tone(620, 0.11, 'sawtooth', 0.09, 440, 0);
    this.tone(620, 0.11, 'sawtooth', 0.09, 440, 0.18);
  }

  playMeteorImpact() {
    this.tone(110, 0.14, 'sawtooth', 0.08, 38, 0);
  }
}
