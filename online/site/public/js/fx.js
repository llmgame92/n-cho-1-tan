// N長1短 online の画面: 演出（ジョーカーの光の粒・紙吹雪・フラッシュ・画面の揺れ）。
// 1台版の fx.js と同じ見た目。光の粒と紙吹雪は #fx-canvas に描くので、起動時に FX.init() を呼ぶ。

// 端末の「視差効果を減らす」（prefers-reduced-motion）が ON なら、揺れ・フラッシュ・紙吹雪・光の粒を出さない
export function reducedMotion() {
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; }
}

export const FX = {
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
    if (reducedMotion()) return;
    const el = document.getElementById("fx-flash");
    if (!el) return;
    el.className = "fx-flash";
    void el.offsetWidth;
    el.className = "fx-flash " + type;
  },

  shakeScreen() {
    if (reducedMotion()) return;
    document.body.classList.remove("screen-shake");
    void document.body.offsetWidth;
    document.body.classList.add("screen-shake");
    setTimeout(() => document.body.classList.remove("screen-shake"), 480);
  },

  // at：きらきらの中心にする要素（投票の段の JOKER のカード）。無ければ画面の真ん中
  sparkleJoker(at) {
    if (reducedMotion()) return;
    this.flash("gold");
    if (!this.ctx) return;
    const r = at && at.getBoundingClientRect ? at.getBoundingClientRect() : null;
    const cx = r && r.width ? r.left + r.width / 2 : window.innerWidth / 2;
    const cy = r && r.height ? r.top + r.height / 2 : window.innerHeight * 0.45;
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
    if (reducedMotion()) return;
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
