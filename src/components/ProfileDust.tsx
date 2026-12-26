import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export interface ProfileDustProps {
  className?: string;
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

interface JewelPalette {
  isDark: boolean;
  tones: [RGB, RGB, RGB]; // [crispCore, jewelAccent, softShimmer]
}

interface JewelMote {
  x: number;
  y: number;
  radius: number;
  vy: number;
  vxDrift: number;
  flowAmp: number;
  flowFreq: number;
  flowPhase: number;
  depth: number;
  baseAlpha: number;
  twinkleSpeed: number;
  twinklePhase: number;
  sparkleTimer: number;
  sparkleDur: number;
  toneIdx: 0 | 1 | 2;
  canSparkle: boolean;
  rotation: number;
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

function readJewelPalette(): JewelPalette {
  const styles = window.getComputedStyle(document.documentElement);
  const bg = parseCssColor(styles.getPropertyValue("--background")) ?? { r: 24, g: 22, b: 26 };
  const isDark = relativeLuminance(bg) < 0.42;
  const fg =
    parseCssColor(styles.getPropertyValue("--foreground")) ??
    (isDark ? { r: 238, g: 232, b: 224 } : { r: 28, g: 32, b: 44 });
  const primaryRaw = styles.getPropertyValue("--primary");
  const primary = parseCssColor(primaryRaw) ?? fg;

  if (isDark) {
    return {
      isDark: true,
      tones: [
        lerpRgb(fg, { r: 255, g: 255, b: 255 }, 0.35), // stark diamond core
        lerpRgb(primary, fg, 0.32), // luminous theme jewel tone
        lerpRgb(primary, { r: 255, g: 255, b: 255 }, 0.42), // crisp highlight glint
      ],
    };
  }

  // Light themes: generate 3 distinct prismatic jewel facets rotated around --primary's OKLCH hue
  // so neutral/monochrome themes (like Alpine Frost) sparkle with varied hues instead of one ink color.
  const primaryOklch = parseOklchParts(primaryRaw);
  if (primaryOklch) {
    const baseL = Math.max(0.42, Math.min(0.56, primaryOklch.L < 0.35 ? 0.46 : primaryOklch.L));
    const facetC = Math.max(0.095, Math.min(0.14, primaryOklch.C + 0.03));
    return {
      isDark: false,
      tones: [
        oklchToRgb(baseL, facetC, primaryOklch.H), // theme primary jewel
        oklchToRgb(baseL + 0.04, facetC * 0.92, (primaryOklch.H + 38) % 360), // warm shifted facet
        oklchToRgb(baseL - 0.02, facetC * 1.05, (primaryOklch.H - 42 + 360) % 360), // cool shifted facet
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

function getMoteCount(width: number): number {
  if (width < 640) return 28;
  if (width < 1024) return 44;
  return 62;
}

function createMotes(count: number, width: number, height: number): JewelMote[] {
  const list: JewelMote[] = [];
  for (let i = 0; i < count; i++) {
    const depth = Math.random();
    const isFacet = Math.random() < 0.32;
    const tonePick = Math.random();
    const toneIdx: 0 | 1 | 2 = tonePick < 0.38 ? 0 : tonePick < 0.7 ? 1 : 2;
    list.push({
      x: Math.random() * width,
      y: Math.random() * height,
      radius: isFacet ? 0.65 + depth * 0.42 : 0.4 + depth * 0.4,
      vy: -(0.05 + depth * 0.13), // calm, suspended upward drift
      vxDrift: (Math.random() - 0.45) * 0.04,
      flowAmp: 0.09 + (1 - depth * 0.35) * 0.16,
      flowFreq: 0.2 + Math.random() * 0.26,
      flowPhase: Math.random() * Math.PI * 2,
      depth,
      baseAlpha: 0.16 + depth * 0.24,
      twinkleSpeed: 0.55 + Math.random() * 0.75,
      twinklePhase: Math.random() * Math.PI * 2,
      sparkleTimer: 0,
      sparkleDur: 1.5,
      toneIdx,
      canSparkle: isFacet,
      rotation: Math.random() * Math.PI * 0.25,
    });
  }
  return list;
}

/** Draw a crisp, razor-thin 4-point diamond glint radiating from (x, y). */
function drawDiamondSparkle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  armLen: number,
  thickness: number,
  rotation: number,
  color: RGB,
  alpha: number,
) {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const drawRay = (dx: number, dy: number, px: number, py: number, len: number, w: number) => {
    ctx.moveTo(x + dx * len, y + dy * len);
    ctx.lineTo(x + px * w, y + py * w);
    ctx.lineTo(x - dx * len, y - dy * len);
    ctx.lineTo(x - px * w, y - py * w);
    ctx.closePath();
  };

  ctx.beginPath();
  ctx.fillStyle = rgba(color, alpha);
  drawRay(cos, sin, -sin, cos, armLen, thickness);
  drawRay(-sin, cos, -cos, -sin, armLen * 0.85, thickness);
  ctx.fill();
}

/**
 * Stark, twinkling, flowing jewel-dust canvas dedicated to the writer profile page.
 * Theme-aware via MutationObserver; respects prefers-reduced-motion; zero cursor clutter.
 */
export function ProfileDust({ className }: ProfileDustProps) {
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
    let palette = readJewelPalette();
    let motes = createMotes(getMoteCount(width), width, height);
    let sparkleAccum = 0;

    const drawFrame = (dtSec: number, tSec: number, staticOnly: boolean) => {
      const dt = Math.min(2.5, Math.max(0.25, dtSec * 60));
      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, width, height);

      // Randomly spark delicate diamond glints across facet motes at a calm, unhurried pace
      if (!staticOnly && motes.length > 0) {
        const rate = width < 640 ? 2.5 : 4.5;
        sparkleAccum += rate * dtSec;
        while (sparkleAccum >= 1) {
          sparkleAccum -= 1;
          for (let attempt = 0; attempt < 6; attempt++) {
            const m = motes[Math.floor(Math.random() * motes.length)];
            if (m && m.canSparkle && m.sparkleTimer <= 0) {
              const dur = 1.2 + Math.random() * 0.9;
              m.sparkleTimer = dur;
              m.sparkleDur = dur;
              break;
            }
          }
        }
      }

      if (palette.isDark) {
        ctx.globalCompositeOperation = "lighter";
      }

      for (let i = 0; i < motes.length; i++) {
        const m = motes[i]!;
        if (!staticOnly) {
          // Layered slow air current: unhurried upward rise + gentle horizontal eddy
          const flowX =
            Math.sin(tSec * m.flowFreq + m.y * 0.0042 + m.flowPhase) * m.flowAmp +
            Math.cos(tSec * 0.12 + m.x * 0.0028) * 0.07;
          const buoyancy = 1 + Math.sin(tSec * 0.28 + m.flowPhase) * 0.12;

          m.x += (m.vxDrift + flowX) * dt;
          m.y += m.vy * buoyancy * dt;

          // Seamless edge wrapping
          if (m.y < -6) {
            m.y = height + 6;
            m.x = Math.random() * width;
          } else if (m.y > height + 8) {
            m.y = -4;
            m.x = Math.random() * width;
          }
          if (m.x < -8) m.x = width + 6;
          else if (m.x > width + 8) m.x = -6;

          if (m.sparkleTimer > 0) {
            m.sparkleTimer = Math.max(0, m.sparkleTimer - dtSec);
          }
        }

        // Crisp continuous twinkle pulse (higher contrast peak than soft dust)
        const wave = 0.5 + 0.5 * Math.sin(tSec * m.twinkleSpeed + m.twinklePhase);
        const twinkle = Math.pow(wave, 1.8);

        let sparkleEnv = 0;
        if (m.sparkleTimer > 0) {
          const progress = clamp01(1 - m.sparkleTimer / Math.max(0.01, m.sparkleDur));
          sparkleEnv = Math.pow(Math.sin(progress * Math.PI), 1.5);
        } else if (staticOnly && m.canSparkle && i % 4 === 0) {
          sparkleEnv = 0.65;
        }

        const color = palette.tones[m.toneIdx];
        const alpha = clamp01(
          m.baseAlpha * (0.45 + twinkle * 1.15) + sparkleEnv * (palette.isDark ? 0.58 : 0.45),
        );

        // Tiny, razor-fine 4-point diamond glint during peak sparkles
        if (sparkleEnv > 0.06) {
          const armLen = (1.8 + m.radius * 1.9) * (0.45 + sparkleEnv * 0.65);
          const thickness = Math.max(0.2, m.radius * 0.24);
          drawDiamondSparkle(
            ctx,
            m.x,
            m.y,
            armLen,
            thickness,
            m.rotation + tSec * 0.18,
            color,
            sparkleEnv * (palette.isDark ? 0.92 : 0.72),
          );
        }

        // Crisp pinpoint jewel speck
        const dotR = m.radius * (0.85 + sparkleEnv * 0.25);
        ctx.beginPath();
        ctx.fillStyle = rgba(color, palette.isDark ? Math.max(alpha, sparkleEnv * 0.95) : alpha);
        ctx.arc(m.x, m.y, dotR, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalCompositeOperation = "source-over";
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

      const nextCount = getMoteCount(width);
      if (nextCount !== motes.length) {
        motes = createMotes(nextCount, width, height);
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
        palette = readJewelPalette();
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
