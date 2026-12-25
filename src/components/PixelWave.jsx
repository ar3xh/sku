import { useEffect, useRef } from "react";

/**
 * Dot-matrix swell background.
 * A fine grid of pixel dots that mostly sits invisible, with a soft wave of
 * brightness drifting through it. Fixed to the screen, ~20 fps, stops when the
 * tab is hidden, and holds still for reduced-motion visitors.
 */
export default function PixelWave() {
  const ref = useRef(null);

  useEffect(() => {
    const c = ref.current;
    if (!c || !c.getContext) return;
    const ctx = c.getContext("2d");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const CELL = 9;
    let W = 0;
    let H = 0;
    let dpr = 1;
    let t = 0;
    let last = 0;
    let raf = 0;

    const size = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
    };

    const draw = () => {
      ctx.clearRect(0, 0, W, H);
      for (let y = 0; y < H; y += CELL) {
        for (let x = 0; x < W; x += CELL) {
          const w = Math.sin(x / 110 - t * 1.4 + Math.sin(y / 150 + t * 0.5) * 1.6);
          const a = Math.max(0, w) ** 3 * 0.34;
          if (a < 0.025) continue;
          const s = a > 0.18 ? 3 : 2;
          const k = x / W;
          // light plum #c084b5 to rose #854f6c, glowing on the dark ground
          ctx.fillStyle = `rgba(${Math.round(192 - 59 * k)},${Math.round(132 - 53 * k)},${Math.round(
            181 - 73 * k
          )},${(a * 1.1).toFixed(3)})`;
          ctx.fillRect(Math.round(x + (CELL - s) / 2), Math.round(y + (CELL - s) / 2), s, s);
        }
      }
    };

    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 50) return;
      t += ((now - last) / 1000) * 0.72;
      last = now;
      draw();
    };

    const start = () => {
      if (!raf && !reduced && !document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      }
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    size();
    draw();

    let resizeTimer = 0;
    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (window.innerWidth === W && Math.abs(window.innerHeight - H) < 120) return;
        size();
        draw();
      }, 150);
    };
    const onVisibility = () => (document.hidden ? stop() : start());

    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    start();

    return () => {
      stop();
      clearTimeout(resizeTimer);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return <canvas ref={ref} className="pixelwave" aria-hidden="true" />;
}
