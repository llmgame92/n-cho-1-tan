    const SFX = {
      ctx: null,
      enabled: true,

      ensure() {
        if (!this.enabled) return null;
        try {
          if (!this.ctx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            this.ctx = new AC();
          }
          if (this.ctx.state === "suspended") this.ctx.resume();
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

    document.addEventListener("pointerdown", function () {
      if (SFX.enabled) SFX.ensure();
    }, { passive: true });

    function toggleSound() {
      SFX.enabled = !SFX.enabled;
      if (SFX.enabled) SFX.select();
      renderTopbar();
      showToast(SFX.enabled ? "効果音 ON" : "効果音 OFF");
    }

    // =========================================================================
    // 2. 専用Canvas演出エンジン（ジョーカー光粒・紙吹雪・フラッシュ・衝撃波）
    // =========================================================================
    const FX = {
      canvas: null,
      ctx: null,
      particles: [],
      running: false,

      init() {
        this.canvas = document.getElementById("fx-canvas");
        if (!this.canvas) return;
        this.ctx = this.canvas.getContext("2d");
        this.resize();
        window.addEventListener("resize", () => this.resize());
      },

      resize() {
        if (!this.canvas) return;
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;
      },

      flash(type) {
        const el = document.getElementById("fx-flash");
        if (!el) return;
        el.className = "fx-flash";
        void el.offsetWidth;
        el.className = "fx-flash " + type;
      },

      shockwave() {
        const ring = document.createElement("div");
        ring.className = "shockwave-ring";
        document.body.appendChild(ring);
        setTimeout(() => ring.remove(), 700);
      },

      shakeScreen() {
        document.body.classList.remove("screen-shake");
        void document.body.offsetWidth;
        document.body.classList.add("screen-shake");
        setTimeout(() => document.body.classList.remove("screen-shake"), 480);
      },

      sparkleJoker() {
        this.flash("gold");
        if (!this.ctx) return;
        const cx = window.innerWidth / 2;
        const cy = window.innerHeight * 0.45;
        const colors = ["#f3dc8f", "#d4af37", "#ffffff", "#f472b6", "#38bdf8", "#a78bfa"];
        for (let i = 0; i < 64; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 2.5 + Math.random() * 8.5;
          this.particles.push({
            kind: "spark",
            x: cx + (Math.random() - 0.5) * 90,
            y: cy + (Math.random() - 0.5) * 70,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 1.5,
            size: 2.5 + Math.random() * 4.5,
            color: colors[Math.floor(Math.random() * colors.length)],
            life: 1,
            decay: 0.016 + Math.random() * 0.015
          });
        }
        this.startLoop();
      },

      confetti(count) {
        if (!this.ctx) return;
        const n = count || 90;
        const colors = ["#d4af37", "#f3dc8f", "#9e2a2b", "#faf6ec", "#eab308"];
        for (let i = 0; i < n; i++) {
          this.particles.push({
            kind: "confetti",
            x: Math.random() * window.innerWidth,
            y: -20 - Math.random() * 240,
            vx: (Math.random() - 0.5) * 3.4,
            vy: 2.4 + Math.random() * 4.2,
            w: 7 + Math.random() * 6,
            h: 4 + Math.random() * 4,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 0.22,
            color: colors[Math.floor(Math.random() * colors.length)],
            life: 1,
            decay: 0.0055 + Math.random() * 0.004
          });
        }
        this.startLoop();
      },

      startLoop() {
        if (this.running || !this.ctx) return;
        this.running = true;
        const step = () => {
          const ctx = this.ctx;
          ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
          for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.life -= p.decay;
            if (p.life <= 0 || p.y > this.canvas.height + 40) {
              this.particles.splice(i, 1);
              continue;
            }
            if (p.kind === "spark") {
              p.x += p.vx;
              p.y += p.vy;
              p.vy += 0.12;
              p.vx *= 0.98;
              ctx.save();
              ctx.globalAlpha = Math.max(0, p.life);
              ctx.fillStyle = p.color;
              ctx.shadowColor = p.color;
              ctx.shadowBlur = 10;
              ctx.beginPath();
              ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            } else {
              p.x += p.vx + Math.sin(p.rot) * 0.6;
              p.y += p.vy;
              p.rot += p.vrot;
              ctx.save();
              ctx.globalAlpha = Math.min(1, p.life * 1.4);
              ctx.translate(p.x, p.y);
              ctx.rotate(p.rot);
              ctx.fillStyle = p.color;
              ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
              ctx.restore();
            }
          }
          if (this.particles.length > 0) {
            requestAnimationFrame(step);
          } else {
            this.running = false;
            ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
          }
        };
        requestAnimationFrame(step);
      }
    };

