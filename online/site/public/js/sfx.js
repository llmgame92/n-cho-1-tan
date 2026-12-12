// N長1短 online の画面: 効果音（Web Audio API でその場で合成する。音声ファイルは使わない）。
// 1台版の sfx.js と同じ音。AudioContext は、利用者が画面を操作した後（initSfx() が最初の操作で unlocked にした後）にだけ作る。
// それより前に鳴らそうとした音（サーバーからの状態の変化など）は鳴らさない（ブラウザの自動再生の決まりに合わせる）。

export const SFX = {
  ctx: null,
  enabled: true,
  unlocked: false,

  ensure() {
    if (!this.enabled || !this.unlocked) return null;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      // resume() は、ページを離れると Firefox が「Navigated away from page」で打ち切る。音が鳴らないだけなので受け止めて捨てる
      if (this.ctx.state === "suspended") { const p = this.ctx.resume(); if (p && p.catch) p.catch(() => {}); }
      return this.ctx;
    } catch (e) {
      return null;
    }
  },

  tone(freq, dur, type, vol, delay, endFreq) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined && endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + dur);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol || 0.14, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  },

  noise(dur, vol, delay, filterFreq) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + (delay || 0);
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(filterFreq || 1800, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol || 0.08, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  },

  select() {
    this.noise(0.03, 0.07, 0, 2600);
    this.tone(720, 0.055, "triangle", 0.13, 0, 960);
  },
  deselect() {
    this.tone(480, 0.055, "triangle", 0.1, 0, 320);
  },
  buzzer() {
    this.tone(165, 0.12, "sawtooth", 0.09, 0, 140);
    this.tone(142, 0.14, "sawtooth", 0.08, 0.09, 118);
  },
  submit() {
    this.noise(0.07, 0.06, 0, 1400);
    this.tone(440, 0.09, "triangle", 0.14, 0.03);
    this.tone(659.25, 0.16, "triangle", 0.15, 0.09);
  },
  vote() {
    this.noise(0.025, 0.08, 0, 3200);
    this.tone(980, 0.06, "sine", 0.12, 0, 1280);
    this.tone(1320, 0.09, "sine", 0.09, 0.04);
  },
  joker() {
    this.tone(130.81, 0.38, "sine", 0.22, 0, 65);
    const arp = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
    arp.forEach((n, i) => {
      this.tone(n, 0.34, "triangle", 0.12, i * 0.045);
      this.tone(n * 2, 0.22, "sine", 0.05, i * 0.045 + 0.02);
    });
  },
  // テーマ・回戦のカットイン（短いきらめき。1台版と同じ音）
  cutin() {
    this.noise(0.18, 0.05, 0, 900);
    this.tone(523.25, 0.12, "triangle", 0.12, 0.02);
    this.tone(783.99, 0.14, "triangle", 0.12, 0.1);
    this.tone(1046.5, 0.22, "sine", 0.1, 0.18);
  },
  // N長2短：伏せた短所②をめくる前のドラムロール（1台版と同じ音）
  suspenseRoll() {
    for (let i = 0; i < 12; i++) {
      const t = i * 0.06;
      this.noise(0.045, 0.05 + i * 0.008, t, 1700 + i * 110);
      this.tone(110 + i * 8, 0.05, "triangle", 0.05 + i * 0.005, t);
    }
    this.tone(220, 0.72, "sawtooth", 0.06, 0, 740);
  },
  revealImpact() {
    this.tone(110, 0.65, "sine", 0.28, 0, 48);
    this.noise(0.18, 0.14, 0, 900);
    const chord = [146.83, 220, 261.63, 311.13, 440];
    chord.forEach(n => {
      this.tone(n, 0.72, "sawtooth", 0.075, 0.01);
      this.tone(n, 0.68, "triangle", 0.08, 0.01);
    });
  },
  roundWin() {
    const seq = [
      { f: 523.25, t: 0, d: 0.14 },
      { f: 659.25, t: 0.11, d: 0.14 },
      { f: 783.99, t: 0.22, d: 0.16 },
      { f: 1046.5, t: 0.34, d: 0.5 }
    ];
    seq.forEach(s => {
      this.tone(s.f, s.d, "triangle", 0.15, s.t);
      this.tone(s.f * 0.5, s.d, "sawtooth", 0.055, s.t);
    });
    this.tone(1318.5, 0.45, "sine", 0.09, 0.34);
    this.tone(1567.98, 0.45, "sine", 0.08, 0.34);
  },
  grandWin() {
    for (let i = 0; i < 4; i++) {
      this.tone(98, 0.1, "sine", 0.2, i * 0.085, 65);
      this.noise(0.05, 0.06, i * 0.085, 800);
    }
    const notes = [
      { f: 523.25, t: 0.34, d: 0.14 },
      { f: 659.25, t: 0.46, d: 0.14 },
      { f: 783.99, t: 0.58, d: 0.14 },
      { f: 1046.5, t: 0.72, d: 0.75 }
    ];
    notes.forEach(n => {
      this.tone(n.f, n.d, "triangle", 0.16, n.t);
      this.tone(n.f * 0.5, n.d, "sawtooth", 0.065, n.t);
    });
    [1318.5, 1567.98, 2093].forEach((f, idx) => {
      this.tone(f, 0.72, "sine", 0.08, 0.72 + idx * 0.03);
    });
  },
  gong() {
    this.tone(196, 0.9, "sine", 0.2, 0, 188);
    this.tone(293.66, 0.85, "triangle", 0.11, 0, 285);
    this.tone(415.3, 0.7, "sine", 0.07, 0.01);
    this.noise(0.14, 0.09, 0, 1100);
  }
};

export function initSfx() {
  const unlock = () => { SFX.unlocked = true; if (SFX.enabled) SFX.ensure(); };
  document.addEventListener("pointerdown", unlock, { passive: true });
  document.addEventListener("keydown", unlock);
}
