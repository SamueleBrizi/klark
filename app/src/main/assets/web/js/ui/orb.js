// Il "reattore" animato al centro: anelli rotanti, nucleo pulsante, onda vocale, particelle.
// Cambia colore e velocità a seconda dello stato (attesa, ascolto, elaborazione, voce).

const COLORS = {
  idle: [47, 217, 255],
  listening: [168, 243, 255],
  thinking: [255, 181, 71],
  speaking: [77, 255, 176],
  error: [255, 77, 109],
};
const SPEED = { idle: 0.35, listening: 1.1, thinking: 2.4, speaking: 0.9, error: 0.2 };

export class Orb {
  constructor(canvas) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.state = 'idle';
    this.level = 0;
    this.targetLevel = 0;
    this.rot = 0;
    this.col = [...COLORS.idle];
    this.t0 = performance.now();
    this.particles = Array.from({ length: 46 }, () => ({
      a: Math.random() * Math.PI * 2,
      r: 0.52 + Math.random() * 0.38,
      s: (Math.random() * 0.6 + 0.2) * (Math.random() < 0.5 ? -1 : 1),
      z: Math.random() * 1.6 + 0.4,
    }));
    this.resize = this.resize.bind(this);
    window.addEventListener('resize', this.resize);
    this.resize();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  resize() {
    const r = this.c.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.c.width = Math.max(10, Math.round(r.width * dpr));
    this.c.height = Math.max(10, Math.round(r.height * dpr));
  }

  setState(s) {
    this.state = COLORS[s] ? s : 'idle';
  }

  setLevel(v) {
    this.targetLevel = Math.max(this.targetLevel, v);
  }

  loop(now) {
    requestAnimationFrame(this.loop);
    if (document.hidden) return;
    const t = (now - this.t0) / 1000;
    const { ctx, c } = this;
    const W = c.width, H = c.height, cx = W / 2, cy = H / 2;
    const R = Math.min(W, H) * 0.46;

    // transizioni morbide
    const target = COLORS[this.state];
    for (let i = 0; i < 3; i++) this.col[i] += (target[i] - this.col[i]) * 0.08;
    if (this.state === 'speaking') this.targetLevel = Math.max(this.targetLevel, 0.35 + 0.35 * Math.abs(Math.sin(t * 7.3) * Math.sin(t * 3.1)));
    if (this.state === 'thinking') this.targetLevel = Math.max(this.targetLevel, 0.25);
    this.level += (this.targetLevel - this.level) * 0.25;
    this.targetLevel *= 0.86;
    this.rot += 0.016 * SPEED[this.state];

    const [r, g, b] = this.col.map(Math.round);
    const C = (a) => `rgba(${r},${g},${b},${a})`;
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = 'round';

    // alone di fondo
    const halo = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * 1.05);
    halo.addColorStop(0, C(0.16 + this.level * 0.18));
    halo.addColorStop(0.55, C(0.05));
    halo.addColorStop(1, C(0));
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, H);

    // tacche esterne
    const ticks = 90;
    for (let i = 0; i < ticks; i++) {
      const a = (i / ticks) * Math.PI * 2 + this.rot * 0.25;
      const long = i % 6 === 0;
      const r1 = R * (long ? 0.9 : 0.93), r2 = R * 0.97;
      ctx.strokeStyle = C(long ? 0.75 : 0.28);
      ctx.lineWidth = (long ? 2.2 : 1.2) * (W / 600);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }

    // anelli a segmenti
    const ring = (rad, segs, gap, width, speed, alpha) => {
      ctx.strokeStyle = C(alpha);
      ctx.lineWidth = width * (W / 600);
      const step = (Math.PI * 2) / segs;
      for (let i = 0; i < segs; i++) {
        const a0 = i * step + this.rot * speed;
        ctx.beginPath();
        ctx.arc(cx, cy, R * rad, a0, a0 + step - gap);
        ctx.stroke();
      }
    };
    ring(0.84, 3, 0.5, 3, 1.0, 0.85);
    ring(0.77, 12, 0.18, 1.6, -1.6, 0.45);
    ring(0.7, 2, 1.2, 5, 2.3, 0.6);
    ring(0.62, 24, 0.12, 1.2, -0.7, 0.3);

    // radar in elaborazione
    if (this.state === 'thinking') {
      const a = this.rot * 2.2;
      const grad = ctx.createConicGradient ? ctx.createConicGradient(a, cx, cy) : null;
      if (grad) {
        grad.addColorStop(0, C(0.35));
        grad.addColorStop(0.12, C(0));
        grad.addColorStop(1, C(0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, R * 0.82, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // particelle
    for (const p of this.particles) {
      p.a += 0.004 * p.s * SPEED[this.state];
      const pr = R * p.r * (1 + this.level * 0.06);
      ctx.fillStyle = C(0.25 + 0.4 * Math.abs(Math.sin(t * p.z + p.a)));
      ctx.beginPath();
      ctx.arc(cx + Math.cos(p.a) * pr, cy + Math.sin(p.a) * pr, p.z * (W / 600) * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // onda vocale attorno al nucleo
    const base = R * 0.42;
    ctx.strokeStyle = C(0.9);
    ctx.lineWidth = 2 * (W / 600);
    ctx.beginPath();
    const N = 120;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const wob = Math.sin(a * 6 + t * 4) * 0.5 + Math.sin(a * 11 - t * 6.5) * 0.35 + Math.sin(a * 3 + t * 2.1) * 0.15;
      const rr = base * (1 + wob * (0.03 + this.level * 0.22));
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();

    // nucleo
    const core = R * (0.28 + this.level * 0.07 + Math.sin(t * 2) * 0.008);
    const cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, core * 1.6);
    cg.addColorStop(0, 'rgba(255,255,255,0.95)');
    cg.addColorStop(0.25, C(0.95));
    cg.addColorStop(0.6, C(0.35));
    cg.addColorStop(1, C(0));
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(cx, cy, core * 1.6, 0, Math.PI * 2);
    ctx.fill();

    // triangolo interno (firma del reattore)
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.5 * (W / 600);
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 3 - this.rot * 0.6;
      const x = cx + Math.cos(a) * core * 0.75, y = cy + Math.sin(a) * core * 0.75;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }
}
