(function () {
  window.ChuyenCuoi = window.ChuyenCuoi || {};

  class HorrorAudio {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.droneOsc = null;
      this.droneGain = null;
      this.rumbleSource = null;
      this.rumbleFilter = null;
      this.rumbleGain = null;
      this.muted = false;
      this.noiseBuffer = null;
      this.initialized = false;
    }

    init() {
      if (this.initialized) {
        if (this.ctx && this.ctx.state === "suspended") {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;

      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.72;
      this.master.connect(this.ctx.destination);

      // Build reusable 2s white noise buffer
      const length = this.ctx.sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Low elevator/train electrical drone
      this.droneOsc = this.ctx.createOscillator();
      this.droneOsc.type = "sawtooth";
      this.droneOsc.frequency.value = 46;
      const droneFilter = this.ctx.createBiquadFilter();
      droneFilter.type = "lowpass";
      droneFilter.frequency.value = 110;
      this.droneGain = this.ctx.createGain();
      this.droneGain.gain.value = 0.04;
      this.droneOsc.connect(droneFilter);
      droneFilter.connect(this.droneGain);
      this.droneGain.connect(this.master);
      this.droneOsc.start();

      // Continuous rumble / rain / rail noise
      this.rumbleSource = this.ctx.createBufferSource();
      this.rumbleSource.buffer = this.noiseBuffer;
      this.rumbleSource.loop = true;
      this.rumbleFilter = this.ctx.createBiquadFilter();
      this.rumbleFilter.type = "lowpass";
      this.rumbleFilter.frequency.value = 180;
      this.rumbleGain = this.ctx.createGain();
      this.rumbleGain.gain.value = 0.06;
      this.rumbleSource.connect(this.rumbleFilter);
      this.rumbleFilter.connect(this.rumbleGain);
      this.rumbleGain.connect(this.master);
      this.rumbleSource.start();

      this.initialized = true;
    }

    setMuted(muted) {
      this.muted = muted;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.04);
      }
    }

    setAmbience(mode, isRedAlert) {
      if (!this.initialized || !this.ctx) return;
      const t = this.ctx.currentTime;
      if (mode === "travel") {
        this.droneOsc.frequency.setTargetAtTime(isRedAlert ? 62 : 52, t, 0.2);
        this.droneGain.gain.setTargetAtTime(0.065, t, 0.2);
        this.rumbleFilter.frequency.setTargetAtTime(340, t, 0.25);
        this.rumbleGain.gain.setTargetAtTime(0.14, t, 0.25);
      } else if (mode === "stopped") {
        this.droneOsc.frequency.setTargetAtTime(isRedAlert ? 56 : 44, t, 0.2);
        this.droneGain.gain.setTargetAtTime(isRedAlert ? 0.055 : 0.032, t, 0.2);
        this.rumbleFilter.frequency.setTargetAtTime(160, t, 0.25);
        this.rumbleGain.gain.setTargetAtTime(0.05, t, 0.25);
      } else {
        this.droneGain.gain.setTargetAtTime(0.025, t, 0.3);
        this.rumbleGain.gain.setTargetAtTime(0.04, t, 0.3);
      }
    }

    playNoiseBurst(duration, freq, Q, volume, type = "bandpass") {
      if (!this.initialized || this.muted || !this.ctx) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = Q;
      const gain = this.ctx.createGain();
      const t = this.ctx.currentTime;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(volume, t + Math.min(0.015, duration * 0.2));
      gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start(t, Math.random() * 0.6, duration + 0.02);
    }

    playDoorOpen() {
      if (!this.initialized || this.muted || !this.ctx) return;
      this.playNoiseBurst(0.32, 950, 2.2, 0.16, "bandpass");
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(92, t + 0.28);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.31);
    }

    playDoorSlam() {
      if (!this.initialized || this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;
      // Heavy metallic thud
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(155, t);
      osc.frequency.exponentialRampToValueAtTime(36, t + 0.22);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.45, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.28);

      // Clank + hydraulic hiss
      this.playNoiseBurst(0.18, 620, 1.4, 0.28, "bandpass");
      this.playNoiseBurst(0.24, 1800, 3.0, 0.11, "highpass");
    }

    playLockEngage(on) {
      if (!this.initialized || this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = "square";
      osc.frequency.setValueAtTime(on ? 320 : 210, t);
      osc.frequency.setValueAtTime(on ? 490 : 145, t + 0.05);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.17);
    }

    playBoardingChime() {
      if (!this.initialized || this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;
      const notes = [880, 1318.5];
      notes.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.value = f;
        const g = this.ctx.createGain();
        const st = t + idx * 0.085;
        g.gain.setValueAtTime(0.001, st);
        g.gain.linearRampToValueAtTime(0.2, st + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.45);
        osc.connect(g);
        g.connect(this.master);
        osc.start(st);
        osc.stop(st + 0.48);
      });
    }

    playCarSwitch() {
      if (!this.initialized || this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(640, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.045);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.07, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.055);
    }

    playBrakeArrival() {
      if (!this.initialized || this.muted || !this.ctx) return;
      this.playNoiseBurst(0.65, 2100, 7.5, 0.08, "bandpass");
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(523.25, t + 0.25);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t + 0.25);
      g.gain.linearRampToValueAtTime(0.11, t + 0.27);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t + 0.25);
      osc.stop(t + 0.92);
    }

    playKnock(heavy = false, volumeScale = 1) {
      if (!this.initialized || this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(heavy ? 115 : 175, t);
      osc.frequency.exponentialRampToValueAtTime(heavy ? 38 : 68, t + (heavy ? 0.14 : 0.075));
      const g = this.ctx.createGain();
      g.gain.setValueAtTime((heavy ? 0.36 : 0.17) * volumeScale, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.16 : 0.085));
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.18);
      this.playNoiseBurst(heavy ? 0.1 : 0.045, heavy ? 320 : 520, 1.8, (heavy ? 0.2 : 0.08) * volumeScale, "bandpass");
    }

    playFootstep(heavy = false, vol = 0.09) {
      if (!this.initialized || this.muted || !this.ctx) return;
      this.playNoiseBurst(heavy ? 0.09 : 0.05, heavy ? 220 : 480, 1.3, vol, "lowpass");
    }

    playThermalScan() {
      if (!this.initialized || this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(1480, t + 0.24);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.34);
    }

    playIntercomStatic(glitched = false) {
      if (!this.initialized || this.muted || !this.ctx) return;
      this.playNoiseBurst(0.28, glitched ? 1400 : 1850, 2.5, glitched ? 0.16 : 0.1, "bandpass");
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = glitched ? "sawtooth" : "triangle";
      osc.frequency.setValueAtTime(glitched ? 190 : 320, t);
      osc.frequency.linearRampToValueAtTime(glitched ? 96 : 280, t + 0.2);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(glitched ? 0.09 : 0.05, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.25);
    }

    playBoneCrack() {
      if (!this.initialized || this.muted || !this.ctx) return;
      this.playNoiseBurst(0.05, 1900, 3.8, 0.14, "bandpass");
      setTimeout(() => this.playNoiseBurst(0.04, 1250, 4.2, 0.11, "bandpass"), 55);
    }

    playHeartbeat(intensity = 0.5) {
      if (!this.initialized || this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;
      [0, 0.17].forEach((offset, i) => {
        const osc = this.ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(i === 0 ? 74 : 58, t + offset);
        osc.frequency.exponentialRampToValueAtTime(34, t + offset + 0.11);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime((i === 0 ? 0.22 : 0.14) * intensity, t + offset);
        g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.13);
        osc.connect(g);
        g.connect(this.master);
        osc.start(t + offset);
        osc.stop(t + offset + 0.14);
      });
    }

    playWarnBeep() {
      if (!this.initialized || this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = "square";
      osc.frequency.value = 920;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.06, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.1);
    }

    playMissedPenalty() {
      if (!this.initialized || this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(110, t + 0.35);
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 600;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.4);
    }

    playJumpscare() {
      if (!this.initialized || this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;
      const freqs = [110, 155.5, 293.6, 540, 811];
      freqs.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = idx % 2 === 0 ? "sawtooth" : "square";
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.linearRampToValueAtTime(f * (idx % 2 === 0 ? 0.72 : 1.18), t + 0.65);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.18, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
        osc.connect(g);
        g.connect(this.master);
        osc.start(t);
        osc.stop(t + 0.9);
      });
      this.playNoiseBurst(0.75, 1100, 0.9, 0.48, "bandpass");
    }

    playVictory() {
      if (!this.initialized || this.muted || !this.ctx) return;
      const t = this.ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = "triangle";
        osc.frequency.value = f;
        const g = this.ctx.createGain();
        const st = t + idx * 0.14;
        g.gain.setValueAtTime(0.001, st);
        g.gain.linearRampToValueAtTime(0.16, st + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.7);
        osc.connect(g);
        g.connect(this.master);
        osc.start(st);
        osc.stop(st + 0.75);
      });
    }
  }

  window.ChuyenCuoi.audio = new HorrorAudio();
})();
