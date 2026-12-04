// Halftone dot fields and the ASCII scramble on section indexes.
import { onTheme } from "./theme.js";

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

function fit(canvas) {
  const dpr = Math.min(devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  return [ctx, w, h];
}

// Dot grid whose dot size falls off from a focal point; it breathes slowly and swells under the pointer.
function halftone(canvas) {
  const { step = 11, reach = .5, focus } = canvas.dataset;
  let { fx = .5, fy = .5 } = canvas.dataset;
  const host = canvas.parentElement, max = step * .44;
  let ctx, w, h, color, px = -1e4, py = -1e4, raf = 0, seen = false;

  const size = () => {
    [ctx, w, h] = fit(canvas); color = getComputedStyle(canvas).color;
    const f = focus && host.querySelector(focus); // centre the field on an element; layout offsets ignore transforms

    if (f && w) { fx = (f.offsetLeft + f.offsetWidth / 2 - canvas.offsetLeft) / w; fy = (f.offsetTop + f.offsetHeight / 2 - canvas.offsetTop) / h; }
  };

  const frame = t => {
    raf = 0;
    const cx = w * fx, cy = h * fy, R = Math.max(170, Math.max(w, h) * reach);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = color;
    ctx.beginPath();

    for (let y = step / 2; y < h; y += +step) for (let x = step / 2; x < w; x += +step) {
      const d = Math.hypot(x - cx, y - cy) / R;
      let v = 1 - d + .1 * Math.sin(d * 9 - t * .0011);
      v += Math.max(0, 1 - Math.hypot(x - px, y - py) / 130) * .55;
      const r = max * Math.min(1, Math.max(0, v)) ** 1.6;

      if (r > .3) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 6.2832); }
    }

    ctx.fill();

    if (!calm && seen) raf = requestAnimationFrame(frame);
  };

  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

  size();
  new ResizeObserver(() => { size(); kick(); }).observe(canvas);
  new IntersectionObserver(es => { seen = es.at(-1).isIntersecting;

 if (seen) kick(); }).observe(canvas);
  onTheme(() => { size(); kick(); });

  if (!calm && matchMedia('(hover: hover)').matches) {
    host.addEventListener('pointermove', e => { const r = canvas.getBoundingClientRect(); px = e.clientX - r.left; py = e.clientY - r.top; });
    host.addEventListener('pointerleave', () => { px = py = -1e4; });
  }
}

document.querySelectorAll('canvas[data-halftone]').forEach(halftone);

// Section indexes decode from block glyphs the first time they are seen.
if (!calm) {
  const glyphs = '░▒▓█▚/+#';

  const io = new IntersectionObserver(entries => entries.forEach(({ isIntersecting, target: el }) => {
    if (!isIntersecting) return;
    io.unobserve(el);
    const final = el.textContent;
    let f = 0;

    const id = setInterval(() => {
      f++;
      el.textContent = [...final].map((ch, i) => ch === ' ' || i < f / 2 ? ch : glyphs[Math.random() * glyphs.length | 0]).join('');

      if (f / 2 >= final.length) { clearInterval(id); el.textContent = final; }
    }, 45);
  }), { threshold: 1 });

  document.querySelectorAll('[data-scramble]').forEach(el => io.observe(el));
}
