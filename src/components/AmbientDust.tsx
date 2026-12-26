import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export interface AmbientDustProps {
  className?: string;
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

interface DustPalette {
  isDark: boolean;
  tones: [RGB, RGB, RGB];
}

interface DustParticle {
  x: number;
  y: number;
  radius: number;
  vy: number;
  depth: number;
  swayAmp: number;
  swaySpeed: number;
  swayPhase: number;
  twinkleSpeed: number;
  twinklePhase: number;
  minAlpha: number;
  maxAlpha: number;
  toneIdx: 0 | 1 | 2;
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function clampByte(value: number): number {
  const n = Math.round(value);
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

function lerpRgb(a: RGB, b: RGB, t: number): RGB {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

function rgba(c: RGB, alpha: number): string {
  return `rgba(${clampByte(c.r)}, ${clampByte(c.g)}, ${clampByte(c.b)}, ${clamp01(alpha).toFixed(3)})`;
}

function linearToSrgb(channel: number): number {
  const c = clamp01(channel);
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

function srgbToLinear(channel: number): number {
  const c = clamp01(channel / 255);
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function relativeLuminance(c: RGB): number {
  return 0.2126 * srgbToLinear(c.r) + 0.7152 * srgbToLinear(c.g) + 0.0722 * srgbToLinear(c.b);
}

function parseAngleDegrees(raw: string): number {
  const trimmed = raw.trim().toLowerCase();
  const num = parseFloat(trimmed);
  if (Number.isNaN(num)) return 0;
  if (trimmed.endsWith("rad")) return (num * 180) / Math.PI;
  if (trimmed.endsWith("turn")) return num * 360;
  if (trimmed.endsWith("grad")) return num * 0.9;
  return num;
}

function oklchToRgb(L: number, C: number, hDeg: number): RGB {
  const hRad = (hDeg * Math.PI) / 180;
  const a = C * Math.cos(hRad);
  const b = C * Math.sin(hRad);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  return {
    r: linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s) * 255,
    g: linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s) * 255,
    b: linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s) * 255,
  };
}

function parseOklchParts(raw: string): { L: number; C: number; H: number } | null {
  const match = raw.trim().match(/^oklch\(\s*([^\s/]+)\s+([^\s/]+)\s+([^\s/)]+)/i);
  if (!match) return null;
  const lPart = match[1];
  const cPart = match[2];
  const hPart = match[3];
  if (!lPart || !cPart || !hPart) return null;

  let L = parseFloat(lPart);
  if (Number.isNaN(L)) return null;
  if (lPart.endsWith("%")) L /= 100;

  let C = parseFloat(cPart);
  if (Number.isNaN(C)) return null;
  if (cPart.endsWith("%")) C = (C / 100) * 0.4;

  const H = hPart.toLowerCase() === "none" ? 0 : parseAngleDegrees(hPart);
  return { L, C, H };
}

function parseOklch(raw: string): RGB | null {
  const parts = parseOklchParts(raw);
  return parts ? oklchToRgb(parts.L, parts.C, parts.H) : null;
}

function parseHex(raw: string): RGB | null {
  const hex = raw.trim().replace(/^#/, "");
  if (hex.length === 3 || hex.length === 4) {
    const r = hex[0];
    const g = hex[1];
    const b = hex[2];
    if (!r || !g || !b) return null;
    return { r: parseInt(r + r, 16), g: parseInt(g + g, 16), b: parseInt(b + b, 16) };
  }
  if (hex.length === 6 || hex.length === 8) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return { r, g, b };
  }
  return null;
}

function parseRgbFunction(raw: string): RGB | null {
  const match = raw.trim().match(/^rgba?\(\s*([^)]+)\)/i);
  if (!match || !match[1]) return null;
  const body = match[1].split("/")[0]?.trim() ?? "";
  const parts = body.includes(",") ? body.split(",") : body.split(/\s+/);
  const rPart = parts[0]?.trim();
  const gPart = parts[1]?.trim();
  const bPart = parts[2]?.trim();
  if (!rPart || !gPart || !bPart) return null;
  const toByte = (v: string) => {
    const n = parseFloat(v);
    if (Number.isNaN(n)) return 0;
    return v.endsWith("%") ? (n / 100) * 255 : n;
  };
  return { r: toByte(rPart), g: toByte(gPart), b: toByte(bPart) };
}

function parseCssColor(raw: string): RGB | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return parseOklch(trimmed) ?? (trimmed.startsWith("#") ? parseHex(trimmed) : parseRgbFunction(trimmed));
}

function readDustPalette(): DustPalette {
  const styles = window.getComputedStyle(document.documentElement);
  const bg = parseCssColor(styles.getPropertyValue("--background")) ?? { r: 24, g: 22, b: 26 };
  const isDark = relativeLuminance(bg) < 0.42;
  const fg =
    parseCssColor(styles.getPropertyValue("--foreground")) ??
    (isDark ? { r: 238, g: 232, b: 224 } : { r: 35, g: 40, b: 52 });
  const primaryRaw = styles.getPropertyValue("--primary");
  const primary = parseCssColor(primaryRaw) ?? fg;

  if (isDark) {
    const base = lerpRgb(fg, primary, 0.14);
    const accent = lerpRgb(primary, fg, 0.45);
    return {
      isDark: true,
      tones: [base, base, accent],
    };
  }

  // Light themes: derive 3 distinct harmonious OKLCH hues around --primary
  // so snow specks vary delicately instead of collapsing into one ink color.
  const primaryOklch = parseOklchParts(primaryRaw);
  if (primaryOklch) {
    const baseL = Math.max(0.42, Math.min(0.56, primaryOklch.L < 0.35 ? 0.46 : primaryOklch.L));
    const facetC = Math.max(0.095, Math.min(0.14, primaryOklch.C + 0.03));
    return {
      isDark: false,
      tones: [
        oklchToRgb(baseL, facetC, primaryOklch.H),
        oklchToRgb(baseL + 0.04, facetC * 0.92, (primaryOklch.H + 38) % 360),
        oklchToRgb(baseL - 0.02, facetC * 1.05, (primaryOklch.H - 42 + 360) % 360),
      ],
    };
  }

  return {
    isDark: false,
    tones: [
      lerpRgb(fg, primary, 0.25),
      lerpRgb(primary, { r: 196, g: 148, b: 86 }, 0.42),
      lerpRgb(primary, { r: 92, g: 128, b: 178 }, 0.42),
    ],
  };
}

function getParticleCount(width: number): number {
  if (width < 640) return 22;
  if (width < 1024) return 34;
  return 48;
}

function createParticles(count: number, width: number, height: number): DustParticle[] {
  const list: DustParticle[] = [];
  for (let i = 0; i < count; i++) {
    const depth = Math.random();
    const minAlpha = 0.08 + depth * 0.04;
    const maxAlpha = 0.22 + depth * 0.13; // ~0.22–0.35 peak
    list.push({
      x: Math.random() * width,
      y: Math.random() * height,
      radius: 0.8 + depth * 1.0, // ~0.8–1.8px gentle snowfall dots
      vy: 0.15 + depth * 0.3, // 0.15–0.45 px/frame; smaller dots drift slower
      depth,
      swayAmp: 0.08 + (1 - depth) * 0.14,
      swaySpeed: 0.35 + Math.random() * 0.45,
      swayPhase: Math.random() * Math.PI * 2,
      twinkleSpeed: 0.45 + Math.random() * 0.75,
      twinklePhase: Math.random() * Math.PI * 2,
      minAlpha,
      maxAlpha,
      toneIdx: (() => {
        const pick = Math.random();
        return pick < 0.38 ? 0 : pick < 0.7 ? 1 : 2;
      })(),
    });
  }
  return list;
}

/**
 * Sparse, quiet, theme-aware drifting snow / ambient dust canvas.
 * No trails, no cursor interaction — pure gentle atmospheric snowfall.
 */
export function AmbientDust({ className }: AmbientDustProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === "undefined" || typeof document === "undefined") return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const motionQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    let prefersReducedMotion = motionQuery?.matches ?? false;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, width < 768 ? 1.5 : 2);
    let palette = readDustPalette();
    let particles = createParticles(getParticleCount(width), width, height);

    const drawFrame = (dtSec: number, tSec: number, staticOnly: boolean) => {
      const dt = Math.min(2.5, Math.max(0.25, dtSec * 60));
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i]!;
        if (!staticOnly) {
          p.y += p.vy * dt;
          p.x += Math.sin(tSec * p.swaySpeed + p.swayPhase) * p.swayAmp * dt;

          // Seamless continuous snowfall wrap
          if (p.y > height + 4) {
            p.y = -2;
            p.x = Math.random() * width;
          }
          if (p.x < -6) p.x = width + 4;
          else if (p.x > width + 6) p.x = -4;
        }

        const pulse = 0.5 + 0.5 * Math.sin(tSec * p.twinkleSpeed + p.twinklePhase);
        const alpha = p.minAlpha + (p.maxAlpha - p.minAlpha) * pulse;
        const baseColor = palette.tones[p.toneIdx];

        // Soft subtle halo on closer pinpoints in dark themes
        if (palette.isDark && p.depth > 0.62) {
          const glowR = p.radius * 3.4;
          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowR);
          grad.addColorStop(0, rgba(baseColor, alpha * 0.42));
          grad.addColorStop(1, rgba(baseColor, 0));
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, glowR, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.beginPath();
        ctx.fillStyle = rgba(baseColor, palette.isDark ? alpha : Math.min(0.55, alpha * 1.45));
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, width < 768 ? 1.5 : 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const nextCount = getParticleCount(width);
      if (nextCount !== particles.length) {
        particles = createParticles(nextCount, width, height);
      }

      if (prefersReducedMotion) {
        drawFrame(0.016, 0, true);
      }
    };

    let themeRaf = 0;
    const scheduleThemeSync = () => {
      if (themeRaf) cancelAnimationFrame(themeRaf);
      themeRaf = requestAnimationFrame(() => {
        themeRaf = 0;
        palette = readDustPalette();
        if (prefersReducedMotion) {
          drawFrame(0.016, 0, true);
        }
      });
    };

    const observer = new MutationObserver(scheduleThemeSync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "class", "style"],
    });

    let rafId = 0;
    let lastTime = performance.now();
    let isVisible = !document.hidden;

    const tick = (now: number) => {
      if (prefersReducedMotion || !isVisible) {
        rafId = 0;
        return;
      }
      const dtSec = Math.min(0.05, Math.max(0.008, (now - lastTime) / 1000));
      lastTime = now;
      drawFrame(dtSec, now / 1000, false);
      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (rafId || prefersReducedMotion || !isVisible) return;
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const handleVisibilityChange = () => {
      isVisible = !document.hidden;
      if (isVisible && !prefersReducedMotion) startLoop();
      else stopLoop();
    };

    const handleMotionChange = (e: MediaQueryListEvent) => {
      prefersReducedMotion = e.matches;
      if (prefersReducedMotion) {
        stopLoop();
        drawFrame(0.016, 0, true);
      } else {
        startLoop();
      }
    };

    let resizeRaf = 0;
    const handleResize = () => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        resize();
      });
    };

    resize();
    window.addEventListener("resize", handleResize, { passive: true });
    document.addEventListener("visibilitychange", handleVisibilityChange);
    motionQuery?.addEventListener("change", handleMotionChange);

    if (prefersReducedMotion) {
      drawFrame(0.016, 0, true);
    } else {
      startLoop();
    }

    return () => {
      stopLoop();
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      if (themeRaf) cancelAnimationFrame(themeRaf);
      observer.disconnect();
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      motionQuery?.removeEventListener("change", handleMotionChange);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className={cn(
        "fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none",
        className,
      )}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
