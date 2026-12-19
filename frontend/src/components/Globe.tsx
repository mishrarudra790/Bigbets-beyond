import { useEffect, useRef } from 'react';

/** A slowly rotating network of points on a sphere. Static when reduced motion is preferred. */
export default function Globe({ className = '' }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Fewer points and a lower pixel ratio on phones keep the animation smooth and save battery.
    const small = window.matchMedia('(max-width: 639px)').matches;
    const N = small ? 80 : 150;
    const points = Array.from({ length: N }, (_, i) => {
      const y = 1 - (2 * (i + 0.5)) / N;
      const r = Math.sqrt(1 - y * y);
      const a = i * Math.PI * (3 - Math.sqrt(5));
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    });
    const links: [number, number][] = [];
    points.forEach((p, i) =>
      points.forEach((q, j) => {
        if (j > i && Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.34) links.push([i, j]);
      }),
    );

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    let tick = 0;
    let angle = 0.6;
    let visible = true;

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2);
      const size = canvas.clientWidth;
      if (canvas.width !== Math.round(size * dpr)) canvas.width = canvas.height = Math.round(size * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      const R = size * 0.44;
      const projected = points.map(([x, y, z]) => {
        const rx = x * Math.cos(angle) - z * Math.sin(angle);
        const rz = x * Math.sin(angle) + z * Math.cos(angle);
        return [size / 2 + rx * R, size / 2 + y * R, rz];
      });
      ctx.lineWidth = 0.7;
      for (const [i, j] of links) {
        const depth = (projected[i][2] + projected[j][2]) / 2;
        ctx.strokeStyle = `rgba(58,140,255,${0.08 + (depth + 1) * 0.17})`;
        ctx.beginPath();
        ctx.moveTo(projected[i][0], projected[i][1]);
        ctx.lineTo(projected[j][0], projected[j][1]);
        ctx.stroke();
      }
      for (const [x, y, z] of projected) {
        ctx.fillStyle = `rgba(${x < size / 2 ? '170,110,255' : '0,217,255'},${0.2 + (z + 1) * 0.35})`;
        ctx.beginPath();
        ctx.arc(x, y, 1 + (z + 1) * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const loop = () => {
      tick += 1;
      // Phones redraw every other frame.
      if (visible && (!small || tick % 2 === 0)) {
        angle += small ? 0.0036 : 0.0018;
        draw();
      }
      frame = requestAnimationFrame(loop);
    };
    const observer = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    observer.observe(canvas);
    const resize = new ResizeObserver(draw);
    resize.observe(canvas);
    draw();
    if (!still) frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
    };
  }, []);

  return <canvas ref={ref} aria-hidden className={`aspect-square ${className}`} />;
}
