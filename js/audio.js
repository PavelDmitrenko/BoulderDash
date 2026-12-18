/* Boulder Dash: Crystal Caverns — procedural Web Audio soundtrack and SFX.
 * No audio files: everything is synthesised live with Web Audio. */
(function (root) {
  'use strict';

  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.sfxBus = null;
      this.musicBus = null;
      this.noiseBuffer = null;
      this.muted = false;
      this.musicOn = false;
      this.musicTimer = null;
      this.nextStepTime = 0;
      this.step = 0;
      this.bar = 0;
      this.noteSerial = 0;
      this.musicLevel = 0.42;
      this.paused = false;
      this.volume = 0.86;
    }

    init() {
      if (this.ctx) {
        this.resume();
        return;
      }
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
      } catch (err) {
        this.ctx = null;
        return;
      }
      const ctx = this.ctx;

      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 22;
      compressor.ratio.value = 5;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.22;

      this.master.connect(compressor);
      compressor.connect(ctx.destination);

      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = 0.9;
      this.sfxBus.connect(this.master);

      // subtle echo used by crystals and music
      this.delay = ctx.createDelay(1.2);
      this.delay.delayTime.value = 0.36;
      this.delayFb = ctx.createGain();
      this.delayFb.gain.value = 0.27;
      this.delayLp = ctx.createBiquadFilter();
      this.delayLp.type = 'lowpass';
      this.delayLp.frequency.value = 2600;
      this.delaySend = ctx.createGain();
      this.delaySend.gain.value = 0.24;
      this.delaySend.connect(this.delay);
      this.delay.connect(this.delayLp);
      this.delayLp.connect(this.delayFb);
      this.delayFb.connect(this.delay);
      this.delayLp.connect(this.master);

      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = this.musicLevel;
      this.musicBus.connect(this.master);

      // noise buffer for earthy percussion
      const len = Math.floor(ctx.sampleRate * 1.2);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;

      this.resume();
    }

    resume() {
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    setMuted(muted) {
      this.muted = !!muted;
      if (!this.master) return;
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, t, 0.03);
    }

    setPaused(paused) {
      this.paused = !!paused;
      if (!this.musicBus || !this.ctx) return;
      const t = this.ctx.currentTime;
      this.musicBus.gain.cancelScheduledValues(t);
      this.musicBus.gain.setTargetAtTime(
        this.paused ? 0.07 : this.musicLevel,
        t,
        0.12
      );
    }

    // ------------------------------------------------------------- primitives

    _tone(opts) {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const when = ctx.currentTime + (opts.when || 0);
      const dur = opts.dur || 0.2;
      const osc = ctx.createOscillator();
      osc.type = opts.type || 'sine';
      const f0 = opts.freq || 440;
      osc.frequency.setValueAtTime(f0, when);
      if (opts.endFreq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), when + dur);
      }
      if (opts.detune) osc.detune.setValueAtTime(opts.detune, when);

      const gain = ctx.createGain();
      const vol = opts.gain !== undefined ? opts.gain : 0.12;
      const attack = opts.attack !== undefined ? opts.attack : 0.006;
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), when + attack);
      if (opts.hold) {
        gain.gain.setValueAtTime(Math.max(0.0002, vol), when + attack + opts.hold);
        gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      } else {
        gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      }

      let node = osc;
      if (opts.lowpass) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(opts.lowpass, when);
        if (opts.lowpassEnd) {
          filter.frequency.exponentialRampToValueAtTime(opts.lowpassEnd, when + dur);
        }
        filter.Q.value = opts.q || 0.7;
        osc.connect(filter);
        node = filter;
      }
      node.connect(gain);
      if (opts.send) {
        const send = ctx.createGain();
        send.gain.value = opts.send;
        gain.connect(send);
        send.connect(this.delaySend);
      }
      gain.connect(opts.bus || this.sfxBus);
      osc.start(when);
      osc.stop(when + dur + 0.06);
    }

    _noise(opts) {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const when = ctx.currentTime + (opts.when || 0);
      const dur = opts.dur || 0.12;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = opts.type || 'lowpass';
      const f0 = opts.freq || 600;
      filter.frequency.setValueAtTime(f0, when);
      if (opts.endFreq) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(30, opts.endFreq), when + dur);
      }
      filter.Q.value = opts.q !== undefined ? opts.q : 0.8;
      const gain = ctx.createGain();
      const vol = opts.gain !== undefined ? opts.gain : 0.15;
      const attack = opts.attack !== undefined ? opts.attack : 0.004;
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), when + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(opts.bus || this.sfxBus);
      src.start(when, Math.random() * 0.4);
      src.stop(when + dur + 0.05);
    }

    // ------------------------------------------------------------------- sfx

    playClick() {
      if (!this.ctx || this.muted) return;
      this._tone({ freq: 720, endFreq: 980, type: 'triangle', dur: 0.07, gain: 0.07 });
    }

    playStep() {
      if (!this.ctx || this.muted) return;
      this._noise({ dur: 0.035, gain: 0.028, type: 'bandpass', freq: 480, q: 0.8 });
      this._tone({ freq: 110, endFreq: 70, type: 'sine', dur: 0.045, gain: 0.035 });
    }

    playDig() {
      if (!this.ctx || this.muted) return;
      this._noise({ dur: 0.085, gain: 0.13, type: 'lowpass', freq: 1100, endFreq: 380 });
      this._tone({ freq: 120, endFreq: 62, type: 'sine', dur: 0.09, gain: 0.1 });
    }

    playPush() {
      if (!this.ctx || this.muted) return;
      this._noise({ dur: 0.2, gain: 0.17, type: 'lowpass', freq: 360, endFreq: 110 });
      this._tone({ freq: 74, endFreq: 44, type: 'sine', dur: 0.22, gain: 0.18 });
    }

    playGem(relic, streak = 0) {
      if (!this.ctx || this.muted) return;
      const semis = Math.min(4, streak) * 2;
      const notes = relic ? [74, 78, 81, 86, 90] : [74, 77, 81, 86];
      notes.forEach((n, i) => {
        const freq = midi(n + semis);
        const when = relic ? i * 0.055 : i * 0.045;
        this._tone({
          freq,
          type: 'sine',
          dur: relic ? 0.62 : 0.4,
          gain: relic ? 0.11 : 0.085,
          when,
          send: relic ? 0.55 : 0.4
        });
        this._tone({
          freq: freq * 2,
          type: 'triangle',
          dur: relic ? 0.3 : 0.22,
          gain: relic ? 0.035 : 0.03,
          when,
          send: 0.3
        });
      });
      if (relic) {
        this._noise({ dur: 0.55, gain: 0.05, type: 'highpass', freq: 5200, when: 0.12, attack: 0.08 });
        this._tone({ freq: midi(50), type: 'sine', dur: 0.7, gain: 0.12, when: 0, send: 0.2 });
      }
    }

    playLand(heavy = true) {
      if (!this.ctx || this.muted) return;
      if (heavy) {
        this._tone({ freq: 98, endFreq: 40, type: 'sine', dur: 0.24, gain: 0.34 });
        this._noise({ dur: 0.16, gain: 0.2, type: 'lowpass', freq: 420, endFreq: 120 });
      } else {
        this._tone({ freq: 140, endFreq: 68, type: 'sine', dur: 0.14, gain: 0.14 });
        this._noise({ dur: 0.08, gain: 0.08, type: 'bandpass', freq: 900 });
      }
    }

    playCrush() {
      if (!this.ctx || this.muted) return;
      this._noise({ dur: 0.3, gain: 0.28, type: 'bandpass', freq: 900, endFreq: 140, q: 0.6 });
      this._tone({ freq: 165, endFreq: 38, type: 'sawtooth', dur: 0.32, gain: 0.17, lowpass: 520, lowpassEnd: 120 });
      this._tone({ freq: 70, endFreq: 34, type: 'sine', dur: 0.36, gain: 0.28 });
    }

    playExitOpen() {
      if (!this.ctx || this.muted) return;
      const notes = [62, 69, 74, 77, 81, 86, 89, 93];
      notes.forEach((n, i) => {
        this._tone({
          freq: midi(n),
          type: i % 2 ? 'triangle' : 'sine',
          dur: 1.1,
          gain: 0.075,
          when: i * 0.065,
          send: 0.55,
          attack: 0.01
        });
      });
      this._noise({ dur: 1.0, gain: 0.07, type: 'highpass', freq: 2400, when: 0.05, attack: 0.35 });
      this._tone({ freq: midi(38), type: 'sine', dur: 1.2, gain: 0.18, when: 0, attack: 0.08, send: 0.12 });
      this._tone({ freq: midi(50), type: 'triangle', dur: 1.1, gain: 0.08, when: 0.08, attack: 0.2, send: 0.2 });
    }

    playLocked() {
      if (!this.ctx || this.muted) return;
      this._tone({ freq: 170, endFreq: 120, type: 'triangle', dur: 0.09, gain: 0.13, lowpass: 420 });
      this._tone({ freq: 140, endFreq: 100, type: 'triangle', dur: 0.11, gain: 0.11, lowpass: 380, when: 0.11 });
    }

    playDeath() {
      if (!this.ctx || this.muted) return;
      this._tone({
        freq: 340,
        endFreq: 52,
        type: 'sawtooth',
        dur: 0.7,
        gain: 0.2,
        lowpass: 1200,
        lowpassEnd: 180,
        attack: 0.01
      });
      this._tone({ freq: 120, endFreq: 40, type: 'triangle', dur: 0.5, gain: 0.22, when: 0.06 });
      this._noise({ dur: 0.35, gain: 0.22, type: 'lowpass', freq: 600, endFreq: 100 });
      this._tone({ freq: midi(57), endFreq: midi(45), type: 'square', dur: 0.45, gain: 0.045, lowpass: 900, when: 0.04 });
    }

    playWin() {
      if (!this.ctx || this.muted) return;
      const melody = [
        [62, 0.0, 0.26],
        [66, 0.11, 0.26],
        [69, 0.22, 0.28],
        [74, 0.36, 0.5]
      ];
      for (const [n, when, dur] of melody) {
        this._tone({ freq: midi(n), type: 'triangle', dur, gain: 0.14, when, send: 0.3 });
        this._tone({ freq: midi(n + 12), type: 'sine', dur: dur * 0.8, gain: 0.075, when, send: 0.35 });
      }
      // warm final chord
      for (const [n, when] of [
        [50, 0.56],
        [62, 0.56],
        [69, 0.56],
        [74, 0.56],
        [78, 0.58],
        [81, 0.6],
        [86, 0.63]
      ]) {
        this._tone({
          freq: midi(n),
          type: 'triangle',
          dur: 1.8,
          gain: n < 55 ? 0.14 : 0.075,
          when,
          attack: 0.02,
          hold: 0.3,
          send: 0.4
        });
      }
      this._noise({ dur: 1.1, gain: 0.055, type: 'highpass', freq: 6000, when: 0.62, attack: 0.2 });
      for (let i = 0; i < 6; i++) {
        this._tone({
          freq: midi(86 + [0, 4, 7, 12, 16, 19][i]),
          type: 'sine',
          dur: 0.5,
          gain: 0.035,
          when: 0.75 + i * 0.07,
          send: 0.6
        });
      }
    }

    // ----------------------------------------------------------------- music

    startMusic() {
      this.init();
      if (!this.ctx || this.musicOn) return;
      this.musicOn = true;
      this.step = 0;
      this.bar = 0;
      this.nextStepTime = this.ctx.currentTime + 0.12;
      this.musicTimer = setInterval(() => this._schedule(), 90);
    }

    stopMusic() {
      if (this.musicTimer) clearInterval(this.musicTimer);
      this.musicTimer = null;
      this.musicOn = false;
    }

    _schedule() {
      if (!this.ctx || !this.musicOn) return;
      const ctx = this.ctx;
      if (ctx.state === 'suspended') return;
      const STEP = 0.3;
      while (this.nextStepTime < ctx.currentTime + 0.45) {
        this._scheduleStep(this.step, this.nextStepTime);
        this.nextStepTime += STEP;
        this.step++;
      }
    }

    _scheduleStep(step, when) {
      const inBar = step % 16;
      const bar = Math.floor(step / 16) % 4;

      // bar-start pads and bass
      if (inBar === 0) {
        this._scheduleBar(bar, when);
      }
    }

    _scheduleBar(bar, when) {
      const bars = [
        {
          bass: 38,
          pad: [50, 57, 62, 65, 69],
          arp: [74, 77, 81, 84, 86],
          pattern: [0, -1, -1, 2, -1, 1, -1, -1, 3, -1, 2, -1, 1, -1, -1, 4]
        },
        {
          bass: 34,
          pad: [46, 53, 58, 62, 65],
          arp: [74, 77, 81, 82, 86],
          pattern: [0, -1, 2, -1, -1, 1, -1, 3, -1, -1, 2, -1, 4, -1, 1, -1]
        },
        {
          bass: 41,
          pad: [53, 57, 60, 64, 67],
          arp: [72, 76, 79, 81, 84],
          pattern: [0, -1, -1, 2, -1, 3, -1, 1, -1, 4, -1, 2, -1, -1, 1, -1]
        },
        {
          bass: 36,
          pad: [48, 55, 60, 64, 67],
          arp: [72, 76, 79, 84, 86],
          pattern: [0, -1, 2, -1, 3, -1, -1, 1, -1, -1, 2, -1, 4, -1, 3, -1]
        }
      ];
      const cfg = bars[bar % bars.length];

      // pad: slow, wide and soft
      cfg.pad.forEach((n, i) => {
        const pan = (i / (cfg.pad.length - 1) - 0.5) * 0.7;
        this._padNote(midi(n), when, 4.7, 0.052 - i * 0.004, pan);
      });

      // sub bass
      this._bassNote(midi(cfg.bass), when, 3.6, 0.16);
      this._bassNote(midi(cfg.bass + 12), when + 0.02, 2.4, 0.06);

      // arpeggio / bells
      cfg.pattern.forEach((idx, i) => {
        if (idx < 0) return;
        const note = cfg.arp[idx % cfg.arp.length];
        const t = when + i * 0.3 + (i % 2 ? 0.008 : 0);
        const vel = (i % 4 === 0 ? 0.085 : 0.06) * (0.85 + Math.random() * 0.3);
        this._pluck(midi(note), t, vel, i % 2 ? 0.3 : -0.3);
        if (i === 0 || i === 8) {
          this._pluck(midi(note - 12), t, vel * 0.65, 0);
        }
      });

      // tiny shaker texture on off-beats
      for (let i = 0; i < 16; i++) {
        if (i % 2 === 1 && Math.random() < 0.5) {
          this._shaker(when + i * 0.3 + 0.05, 0.012 + Math.random() * 0.008);
        }
      }
    }

    _padNote(freq, when, dur, vol, pan) {
      const ctx = this.ctx;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(vol, when + 1.3);
      g.gain.setValueAtTime(vol, when + dur - 1.6);
      g.gain.linearRampToValueAtTime(0.0001, when + dur);

      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(640, when);
      filt.frequency.linearRampToValueAtTime(1050, when + dur * 0.5);
      filt.frequency.linearRampToValueAtTime(680, when + dur);
      filt.Q.value = 0.6;

      const panNode = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      const mk = (type, detune, gainMul) => {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(freq, when);
        o.detune.setValueAtTime(detune, when);
        const og = ctx.createGain();
        og.gain.value = gainMul;
        o.connect(og);
        og.connect(filt);
        o.start(when);
        o.stop(when + dur + 0.1);
      };
      mk('triangle', -4, 0.7);
      mk('sawtooth', 6, 0.32);

      filt.connect(g);
      if (panNode) {
        panNode.pan.value = pan;
        g.connect(panNode);
        panNode.connect(this.musicBus);
      } else {
        g.connect(this.musicBus);
      }
      // a touch of long echo
      const send = ctx.createGain();
      send.gain.value = 0.16;
      g.connect(send);
      send.connect(this.delaySend);
    }

    _bassNote(freq, when, dur, vol) {
      const ctx = this.ctx;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, when);
      const o2 = ctx.createOscillator();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(freq, when);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(vol, when + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      const g2 = ctx.createGain();
      g2.gain.value = 0.25;
      o.connect(g);
      o2.connect(g2);
      g2.connect(g);
      g.connect(this.musicBus);
      o.start(when);
      o.stop(when + dur + 0.1);
      o2.start(when);
      o2.stop(when + dur + 0.1);
    }

    _pluck(freq, when, vol, pan) {
      const ctx = this.ctx;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(Math.max(0.001, vol), when + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.85);

      const o1 = ctx.createOscillator();
      o1.type = 'sine';
      o1.frequency.setValueAtTime(freq, when);
      const o2 = ctx.createOscillator();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(freq * 2.003, when);
      const g2 = ctx.createGain();
      g2.gain.value = 0.16;
      o1.connect(g);
      o2.connect(g2);
      g2.connect(g);
      o1.start(when);
      o1.stop(when + 0.95);
      o2.start(when);
      o2.stop(when + 0.95);

      let dest = g;
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = pan;
        g.connect(p);
        dest = p;
      }
      dest.connect(this.musicBus);
      const send = ctx.createGain();
      send.gain.value = 0.55;
      dest.connect(send);
      send.connect(this.delaySend);
    }

    _shaker(when, vol) {
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = 5200;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(Math.max(0.001, vol), when + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.07);
      src.connect(f);
      f.connect(g);
      g.connect(this.musicBus);
      src.start(when, Math.random());
      src.stop(when + 0.1);
    }
  }

  root.BD.AudioEngine = AudioEngine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
