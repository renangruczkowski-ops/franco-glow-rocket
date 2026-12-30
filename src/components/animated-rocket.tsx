import { useEffect, useRef } from "react";
import rocket from "@/assets/franco-foguete-web.webp.asset.json";
import {
  enginePosition,
  flightPoint,
  ROCKET_FLIGHT_MS,
  ROCKET_REST_MS,
  type FlightPath,
} from "./rocket-flight";

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  radius: number;
  smoke: boolean;
};

export function AnimatedRocket() {
  const laneRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const lane = laneRef.current;
    const image = imageRef.current;
    const canvas = canvasRef.current;
    if (!lane || !image || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const particles: Particle[] = [];
    let width = 0,
      height = 0,
      rocketWidth = 0,
      rocketHeight = 0;
    let frame = 0,
      elapsed = 0,
      last = 0,
      emission = 0;
    let angle = -Math.PI / 2;
    let previousEngine: { x: number; y: number } | undefined;
    let inView = true;
    let colors = { pink: "", violet: "", light: "", smoke: "", yellow: "", orange: "" };
    let path: FlightPath = [
      { x: 0.5, y: 0.94 },
      { x: 0.8, y: 0.7 },
      { x: 0.2, y: 0.3 },
      { x: 0.65, y: 0.05 },
    ];
    let protectedRects: { x: number; y: number; w: number; h: number }[] = [];
    const nativeAngle = Math.atan2(-0.67, 0.74);

    function resize() {
      if (!lane || !image || !canvas) return;
      width = lane.clientWidth;
      height = lane.clientHeight;
      rocketWidth = image.offsetWidth;
      rocketHeight = image.offsetHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
      const style = getComputedStyle(lane);
      colors = {
        pink: style.getPropertyValue("--brand-magenta").trim(),
        violet: style.getPropertyValue("--brand-violet").trim(),
        light: style.getPropertyValue("--rocket-core").trim(),
        smoke: style.getPropertyValue("--rocket-smoke").trim(),
        yellow: style.getPropertyValue("--rocket-yellow").trim(),
        orange: style.getPropertyValue("--rocket-orange").trim(),
      };
      const bounds = lane.getBoundingClientRect();
      const grid = lane.parentElement?.querySelector<HTMLElement>(".grid");
      const text = grid?.firstElementChild?.getBoundingClientRect();
      const banner = grid?.lastElementChild?.getBoundingClientRect();
      if (text && banner && width && height) {
        const stacked = banner.top >= text.bottom;
        const bannerCenter = (banner.left + banner.right) / 2 - bounds.left;
        path = stacked
          ? [
              { x: bannerCenter, y: height - 80 },
              { x: width - 70, y: banner.bottom - bounds.top - 60 },
              { x: bannerCenter - 60, y: banner.top - bounds.top + 80 },
              { x: width - 60, y: 60 },
            ]
          : [
              { x: bannerCenter, y: height - 80 },
              { x: bannerCenter + 140, y: height * 0.68 },
              { x: bannerCenter - 120, y: height * 0.34 },
              { x: bannerCenter + 40, y: 60 },
            ];
        path = path.map((p) => ({ x: p.x / width, y: p.y / height })) as FlightPath;
      }
      // Clip effects only; the supplied rocket must never be cut into pieces.
      protectedRects = Array.from(
        grid?.firstElementChild?.querySelectorAll<HTMLElement>("h1,h2,p,form,button") ?? [],
      )
        .filter(
          (el) =>
            !el.closest(".hero-rocket-lane") &&
            !(
              el.tagName === "BUTTON" &&
              (el.closest("form") || el.getBoundingClientRect().height <= 5)
            ),
        )
        .map((el) => {
          const r = el.getBoundingClientRect();
          return {
            x: r.left - bounds.left - 5,
            y: r.top - bounds.top - 5,
            w: r.width + 10,
            h: r.height + 10,
          };
        });
      // Merge overlapping masks so even-odd clipping cannot reopen protected pixels.
      for (let i = 0; i < protectedRects.length; i++) {
        const a = protectedRects[i];
        if (!a) continue;
        for (let j = i + 1; j < protectedRects.length; j++) {
          const b = protectedRects[j];
          if (!b || a.x > b.x + b.w || b.x > a.x + a.w || a.y > b.y + b.h || b.y > a.y + a.h)
            continue;
          const right = Math.max(a.x + a.w, b.x + b.w),
            bottom = Math.max(a.y + a.h, b.y + b.h);
          a.x = Math.min(a.x, b.x);
          a.y = Math.min(a.y, b.y);
          a.w = right - a.x;
          a.h = bottom - a.y;
          protectedRects.splice(j, 1);
          j = i;
        }
      }
      const holes = protectedRects.map((r) => `M${r.x} ${r.y}h${r.w}v${r.h}h${-r.w}Z`).join(" ");
      canvas.style.clipPath = `path(evenodd, "M0 0H${width}V${height}H0Z ${holes}")`;
    }

    function staticRocket() {
      if (!ctx || !image) return;
      ctx.clearRect(0, 0, width, height);
      particles.length = 0;
      const start = flightPoint(0, path);
      image.style.transform = `translate3d(${start.x * width - rocketWidth / 2}px,${start.y * height - rocketHeight / 2 - 22}px,0) rotate(-25deg)`;
      image.style.opacity = "1";
    }

    function draw(now: number) {
      if (!image) return;
      if (reduced.matches) {
        staticRocket();
        last = 0;
        frame = 0;
        return;
      }
      if (!ctx || document.hidden || !inView) {
        last = 0;
        frame = 0;
        return;
      }
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      elapsed += dt * 1000;
      const cycle = elapsed % (ROCKET_FLIGHT_MS + ROCKET_REST_MS);
      const p = Math.min(cycle / ROCKET_FLIGHT_MS, 1);
      const active = cycle < ROCKET_FLIGHT_MS;
      if (cycle < dt * 1000) {
        previousEngine = undefined;
        angle = -Math.PI / 2;
      }
      const point = flightPoint(p, path);
      // Tangent in actual screen space, rather than normalized lane coordinates.
      const next = flightPoint(Math.min(1, p + 0.002), path);
      const prev = flightPoint(Math.max(0, p - 0.002), path);
      const target = Math.atan2((next.y - prev.y) * height, (next.x - prev.x) * width);
      const delta = Math.atan2(Math.sin(target - angle), Math.cos(target - angle));
      angle += delta * (1 - Math.exp(-dt * 14));
      const rotation = angle - nativeAngle;
      const vibration = Math.max(0, 1 - p / 0.1) * Math.sin(now * 0.09) * 0.35;
      const center = { x: point.x * width + vibration, y: point.y * height };
      const scale = 1 + 0.12 * Math.sin(p * Math.PI) - p * 0.08;
      const opacity = active ? Math.min(1, p / 0.035, (1 - p) / 0.07) : 0;
      const radius = (Math.hypot(rocketWidth, rocketHeight) * scale) / 2;
      const clearance = protectedRects.reduce((distance, r) => {
        const dx = Math.max(r.x - center.x, 0, center.x - (r.x + r.w));
        const dy = Math.max(r.y - center.y, 0, center.y - (r.y + r.h));
        return Math.min(distance, Math.hypot(dx, dy) - radius);
      }, Infinity);
      const visibility = Math.max(0, Math.min(1, clearance / 24));
      image.style.transform = `translate3d(${center.x - rocketWidth / 2}px,${center.y - rocketHeight / 2}px,0) rotate(${rotation}rad) scale(${scale})`;
      image.style.opacity = String(opacity * visibility);
      const engine = enginePosition(center, rocketWidth * scale, rocketHeight * scale, rotation);
      const vx = previousEngine && dt ? (engine.x - previousEngine.x) / dt : 0;
      const vy = previousEngine && dt ? (engine.y - previousEngine.y) / dt : 0;
      const velocity = Math.hypot(vx, vy);
      const thrust = opacity * visibility * (0.6 + 0.4 * Math.min(1, velocity / 180));
      previousEngine = engine;
      ctx.clearRect(0, 0, width, height);
      const limit = width < 640 ? 18 : 32;
      emission += dt;
      if (active && thrust > 0.03 && emission > 0.055 && particles.length < limit) {
        emission = 0;
        const smoke = Math.random() < 0.55;
        const speed = smoke ? 10 : 28;
        particles.push({
          x: engine.x,
          y: engine.y,
          vx: vx * 0.03 - Math.cos(angle) * speed + (Math.random() - 0.5) * 10,
          vy: vy * 0.03 - Math.sin(angle) * speed,
          age: 0,
          life: smoke ? 2.2 : 0.6 + Math.random() * 0.6,
          radius: smoke ? 4 + Math.random() * 4 : 0.9 + Math.random() * 1.7,
          smoke,
        });
      }
      for (let i = particles.length - 1; i >= 0; i--) {
        const particle = particles[i];
        if (!particle) continue;
        particle.age += dt;
        if (particle.age >= particle.life) {
          particles.splice(i, 1);
          continue;
        }
        particle.vx *= Math.exp(-dt * 1.4);
        particle.vy *= Math.exp(-dt * 1.4);
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        const fade = 1 - particle.age / particle.life;
        ctx.globalAlpha = fade * fade * (particle.smoke ? 0.18 : 0.9);
        const puff = ctx.createRadialGradient(
          particle.x,
          particle.y,
          0,
          particle.x,
          particle.y,
          particle.radius * (1 + particle.age * 2),
        );
        puff.addColorStop(0, particle.smoke ? colors.smoke : colors.yellow);
        puff.addColorStop(1, "transparent");
        ctx.fillStyle = particle.smoke ? puff : particle.age < 0.25 ? colors.yellow : colors.orange;
        ctx.beginPath();
        ctx.arc(
          particle.x,
          particle.y,
          particle.radius * (particle.smoke ? 1 + particle.age : 1),
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (thrust > 0) {
        ctx.save();
        ctx.translate(engine.x, engine.y);
        ctx.rotate(angle + Math.PI / 2);
        const length =
          rocketWidth *
          0.95 *
          thrust *
          (1 + 0.14 * Math.sin(now * 0.021) + 0.07 * Math.sin(now * 0.037));
        const spread = rocketWidth * 0.105;
        const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, spread * 3);
        halo.addColorStop(0, colors.pink);
        halo.addColorStop(0.4, colors.orange);
        halo.addColorStop(1, "transparent");
        ctx.globalAlpha = thrust * 0.55;
        ctx.fillStyle = halo;
        ctx.fillRect(-spread * 3, -spread * 3, spread * 6, spread * 6);
        const flame = ctx.createLinearGradient(0, 0, 0, length);
        flame.addColorStop(0, colors.light);
        flame.addColorStop(0.25, colors.yellow);
        flame.addColorStop(0.65, colors.orange);
        flame.addColorStop(1, "transparent");
        ctx.globalAlpha = thrust;
        ctx.fillStyle = flame;
        ctx.beginPath();
        ctx.moveTo(-spread, 0);
        ctx.bezierCurveTo(
          -spread,
          length * 0.45,
          -spread * 0.3,
          length * 0.75,
          Math.sin(now * 0.018) * 2,
          length,
        );
        ctx.bezierCurveTo(spread * 0.3, length * 0.7, spread, length * 0.3, spread, 0);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = thrust;
        ctx.fillStyle = colors.light;
        ctx.beginPath();
        ctx.ellipse(0, spread * 0.45, spread * 0.4, spread * 0.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        // Light reflection only: no edits to the supplied logo or metallic artwork.
        ctx.save();
        ctx.translate(center.x, center.y);
        ctx.rotate(rotation);
        const emblem = ctx.createRadialGradient(0, 0, 0, 0, 0, rocketWidth * 0.18);
        emblem.addColorStop(0, colors.pink);
        emblem.addColorStop(1, "transparent");
        ctx.globalAlpha = thrust * 0.16;
        ctx.fillStyle = emblem;
        ctx.fillRect(
          -rocketWidth * 0.18,
          -rocketWidth * 0.18,
          rocketWidth * 0.36,
          rocketWidth * 0.36,
        );
        ctx.restore();
      }
      frame = requestAnimationFrame(draw);
    }

    function resume() {
      cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
      resize();
      if (reduced.matches) staticRocket();
      else if (!document.hidden && inView) frame = requestAnimationFrame(draw);
    }
    const observer = new ResizeObserver(resume);
    observer.observe(lane);
    if (lane.parentElement) observer.observe(lane.parentElement);
    const intersection = new IntersectionObserver((entries) => {
      inView = entries[0]?.isIntersecting ?? false;
      resume();
    });
    intersection.observe(lane);
    const theme = new MutationObserver(resize);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const content = new MutationObserver(resize);
    const contentGrid = lane.parentElement?.querySelector(".grid");
    if (contentGrid) content.observe(contentGrid, { childList: true, subtree: true });
    lane.parentElement?.addEventListener("animationend", resize);
    image.addEventListener("load", resume);
    const motionChanged = (event: MediaQueryListEvent) => {
      cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
      resize();
      if (event.matches) staticRocket();
      else resume();
    };
    reduced.addEventListener("change", motionChanged);
    document.addEventListener("visibilitychange", resume);
    resume();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      intersection.disconnect();
      theme.disconnect();
      content.disconnect();
      lane.parentElement?.removeEventListener("animationend", resize);
      image.removeEventListener("load", resume);
      reduced.removeEventListener("change", motionChanged);
      document.removeEventListener("visibilitychange", resume);
    };
  }, []);

  return (
    <div ref={laneRef} className="hero-rocket-lane" aria-hidden="true">
      <canvas ref={canvasRef} className="hero-rocket-effects" />
      <img
        ref={imageRef}
        src={rocket.url}
        alt=""
        width={1374}
        height={1145}
        className="hero-rocket-image"
      />
    </div>
  );
}
