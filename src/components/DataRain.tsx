import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface DataRainProps {
  /** Override desktop particle count (responsive scaling still applies on smaller screens). */
  particleCount?: number;
  /** Gently move the deflection point in a figure-eight path when the cursor is idle. */
  autopilot?: boolean;
  /** Milliseconds of cursor inactivity before Autopilot takes over. */
  idleDelayMs?: number;
  /** Render subtle edge vignette shading derived from the active theme. */
  vignette?: boolean;
  /** Render very light tiled film grain texture overlay. */
  grain?: boolean;
  /** Override film grain opacity (0–1). */
  grainOpacity?: number;
  /** Show constellation / spider-web cursor links (default true). */
  constellation?: boolean;
  /** Overall canvas opacity multiplier (0–1, default 1). */
  opacity?: number;
  /** Optional extra classes on the outer fixed container. */
  className?: string;
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

interface ThemePalette {
  isDark: boolean;
  background: RGB;
  foreground: RGB;
  accent: RGB;
  /** Ordered stream tones: [primaryAccent, secondaryMid, softHighlight, ambientMist] */
  streams: [RGB, RGB, RGB, RGB];
  vignetteColor: string;
}

interface GlowSpriteSet {
  isDark: boolean;
  sprites: HTMLCanvasElement[];
}

const DEFAULT_LIGHT_BG: RGB = { r: 245, g: 242, b: 235 };
const DEFAULT_LIGHT_FG: RGB = { r: 35, g: 40, b: 52 };
const DEFAULT_DARK_BG: RGB = { r: 24, g: 22, b: 26 };
const DEFAULT_DARK_FG: RGB = { r: 238, g: 232, b: 224 };

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function clampByte(value: number): number {
  const n = Math.round(value);
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(a: RGB, b: RGB, t: number): RGB {
  return {
    r: lerp(a.r, b.r, t),
    g: lerp(a.g, b.g, t),
    b: lerp(a.b, b.b, t),
  };
}

function rgbString(c: RGB, alpha: number): string {
  return `rgba(${clampByte(c.r)}, ${clampByte(c.g)}, ${clampByte(c.b)}, ${clamp01(alpha).toFixed(3)})`;
}

function colorDistance(a: RGB, b: RGB): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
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

/**
 * Convert CSS Color 4 oklch(L C H [/ A]) directly to sRGB.
 * Works identically across all browsers, jsdom, and without DOM layout reads.
 */
function parseOklch(raw: string): RGB | null {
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

  const hDeg = hPart.toLowerCase() === "none" ? 0 : parseAngleDegrees(hPart);
  const hRad = (hDeg * Math.PI) / 180;

  const a = C * Math.cos(hRad);
  const b = C * Math.sin(hRad);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const rLin = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  return {
    r: linearToSrgb(rLin) * 255,
    g: linearToSrgb(gLin) * 255,
    b: linearToSrgb(bLin) * 255,
  };
}

function parseHex(raw: string): RGB | null {
  const hex = raw.trim().replace(/^#/, "");
  if (hex.length === 3 || hex.length === 4) {
    const rChar = hex[0];
    const gChar = hex[1];
    const bChar = hex[2];
    if (!rChar || !gChar || !bChar) return null;
    return {
      r: parseInt(rChar + rChar, 16),
      g: parseInt(gChar + gChar, 16),
      b: parseInt(bChar + bChar, 16),
    };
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

let probeCtx: CanvasRenderingContext2D | null | undefined;
function getProbeContext(): CanvasRenderingContext2D | null {
  if (probeCtx !== undefined) return probeCtx;
  if (typeof document === "undefined") return null;
  try {
    const c = document.createElement("canvas");
    c.width = 1;
    c.height = 1;
    probeCtx = c.getContext("2d", { willReadFrequently: true });
  } catch {
    probeCtx = null;
  }
  return probeCtx;
}

export function parseCssColor(raw: string): RGB | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const fromOklch = parseOklch(trimmed);
  if (fromOklch) return fromOklch;

  if (trimmed.startsWith("#")) return parseHex(trimmed);

  const fromRgb = parseRgbFunction(trimmed);
  if (fromRgb) return fromRgb;

  const ctx = getProbeContext();
  if (!ctx) return null;
  try {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = "#000000";
    ctx.fillStyle = trimmed;
    ctx.fillRect(0, 0, 1, 1);
    const data = ctx.getImageData(0, 0, 1, 1).data;
    const r = data[0];
    const g = data[1];
    const b = data[2];
    if (r === undefined || g === undefined || b === undefined) return null;
    return { r, g, b };
  } catch {
    return null;
  }
}

export function readThemePalette(sourceEl?: Element | null): ThemePalette {
  const target =
    sourceEl ?? (typeof document !== "undefined" ? document.documentElement : null);

  if (!target || typeof window === "undefined") {
    return {
      isDark: false,
      background: DEFAULT_LIGHT_BG,
      foreground: DEFAULT_LIGHT_FG,
      accent: { r: 51, g: 65, b: 85 },
      streams: [
        { r: 51, g: 65, b: 85 },
        { r: 100, g: 116, b: 139 },
        { r: 71, g: 85, b: 105 },
        { r: 148, g: 163, b: 184 },
      ],
      vignetteColor: "rgba(35, 40, 52, 0.14)",
    };
  }

  const styles = window.getComputedStyle(target);
  const readVar = (name: string): RGB | null => parseCssColor(styles.getPropertyValue(name));

  const bgRaw = readVar("--background");
  const fgRaw = readVar("--foreground");
  const background = bgRaw ?? DEFAULT_LIGHT_BG;
  const lum = relativeLuminance(background);
  const isDark = lum < 0.42;
  const foreground = fgRaw ?? (isDark ? DEFAULT_DARK_FG : DEFAULT_LIGHT_FG);

  const primary = readVar("--primary") ?? lerpRgb(background, foreground, 0.72);
  const mutedFg = readVar("--muted-foreground") ?? lerpRgb(background, foreground, 0.52);
  const accent = readVar("--accent");
  const border = readVar("--border") ?? lerpRgb(background, foreground, 0.28);

  // Only adopt --accent directly when it has enough visual separation from --background.
  const usableAccent =
    accent && colorDistance(accent, background) > 48
      ? accent
      : lerpRgb(primary, foreground, isDark ? 0.35 : 0.18);

  const bgMix = isDark ? 0.32 : 0.15;
  const darkenIfLight = (c: RGB): RGB =>
    isDark ? c : { r: c.r * 0.215, g: c.g * 0.215, b: c.b * 0.215 };

  const stream0 = darkenIfLight(
    lerpRgb(isDark ? lerpRgb(primary, foreground, 0.12) : primary, background, bgMix),
  );
  const stream1 = darkenIfLight(lerpRgb(usableAccent, background, bgMix));
  const stream2 = darkenIfLight(
    lerpRgb(isDark ? lerpRgb(foreground, primary, 0.28) : mutedFg, background, bgMix),
  );
  const stream3 = darkenIfLight(
    lerpRgb(
      isDark ? lerpRgb(mutedFg, background, 0.18) : lerpRgb(mutedFg, border, 0.35),
      background,
      bgMix,
    ),
  );

  const vigBase = isDark ? lerpRgb(background, { r: 0, g: 0, b: 0 }, 0.65) : lerpRgb(foreground, background, 0.22);
  const vignetteColor = rgbString(vigBase, isDark ? 0.46 : 0.11);
  // Keep a dedicated theme accent for constellation filaments with clear contrast against the background.
  const webAccent = isDark ? lerpRgb(primary, foreground, 0.3) : lerpRgb(primary, foreground, 0.22);

  return {
    isDark,
    background,
    foreground,
    accent: webAccent,
    streams: [stream0, stream1, stream2, stream3],
    vignetteColor,
  };
}

function clonePalette(p: ThemePalette): ThemePalette {
  return {
    isDark: p.isDark,
    background: { ...p.background },
    foreground: { ...p.foreground },
    accent: { ...p.accent },
    streams: [{ ...p.streams[0] }, { ...p.streams[1] }, { ...p.streams[2] }, { ...p.streams[3] }],
    vignetteColor: p.vignetteColor,
  };
}

function lerpPalette(from: ThemePalette, to: ThemePalette, t: number): ThemePalette {
  return {
    isDark: to.isDark,
    background: lerpRgb(from.background, to.background, t),
    foreground: lerpRgb(from.foreground, to.foreground, t),
    accent: lerpRgb(from.accent, to.accent, t),
    streams: [
      lerpRgb(from.streams[0], to.streams[0], t),
      lerpRgb(from.streams[1], to.streams[1], t),
      lerpRgb(from.streams[2], to.streams[2], t),
      lerpRgb(from.streams[3], to.streams[3], t),
    ],
    vignetteColor: to.vignetteColor,
  };
}

function buildGlowSprites(palette: ThemePalette): GlowSpriteSet {
  const size = 40;
  const half = size / 2;
  const sprites = palette.streams.map((color) => {
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const gctx = c.getContext("2d");
    if (gctx) {
      const grad = gctx.createRadialGradient(half, half, 0, half, half, half);
      if (palette.isDark) {
        grad.addColorStop(0, rgbString(lerpRgb(color, palette.foreground, 0.35), 0.72));
        grad.addColorStop(0.28, rgbString(color, 0.32));
        grad.addColorStop(0.65, rgbString(color, 0.08));
        grad.addColorStop(1, rgbString(color, 0));
      } else {
        grad.addColorStop(0, rgbString(color, 0.38));
        grad.addColorStop(0.32, rgbString(color, 0.16));
        grad.addColorStop(0.7, rgbString(color, 0.04));
        grad.addColorStop(1, rgbString(color, 0));
      }
      gctx.fillStyle = grad;
      gctx.fillRect(0, 0, size, size);
    }
    return c;
  });
  return { isDark: palette.isDark, sprites };
}

function buildGrainDataUrl(): string | null {
  if (typeof document === "undefined") return null;
  try {
    const size = 128;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    const img = ctx.createImageData(size, size);
    const data = img.data;
    for (let i = 0; i < data.length; i += 4) {
      const v = Math.floor(Math.random() * 255);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return c.toDataURL("image/png");
  } catch {
    return null;
  }
}

function getResponsiveParticleCount(width: number, height: number, override?: number): number {
  if (width < 640) {
    const mobileCap = Math.min(460, Math.round((width * height) / 760));
    return Math.max(240, override ? Math.min(override, mobileCap) : mobileCap);
  }
  if (width < 1024) {
    const tabletTarget = Math.min(820, Math.round((width * height) / 960));
    return Math.max(460, override ? Math.min(override, 900) : tabletTarget);
  }
  if (override !== undefined) {
    return Math.max(200, Math.min(2000, Math.round(override)));
  }
  return Math.max(900, Math.min(1450, Math.round((width * height) / 920)));
}

interface ParticleSystem {
  count: number;
  x: Float32Array;
  y: Float32Array;
  px1: Float32Array;
  py1: Float32Array;
  px2: Float32Array;
  py2: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  baseSpeed: Float32Array;
  size: Float32Array;
  alpha: Float32Array;
  phase: Float32Array;
  depth: Float32Array;
  shimmer: Float32Array;
  linkAlpha: Float32Array;
  twinkle: Float32Array;
  twinkleDur: Float32Array;
  tone: Uint8Array;
  glow: Uint8Array;
}

function seedParticle(ps: ParticleSystem, i: number, width: number, height: number, scatterY: boolean) {
  const depth = Math.random();
  const x = Math.random() * (width + 120) - 60;
  const y = scatterY ? Math.random() * (height + 120) - 60 : -20 - Math.random() * 140;
  const speed = (0.55 + depth * 1.65) * (0.78 + Math.random() * 0.55);
  const driftX = speed * 0.14 + (Math.random() - 0.35) * 0.12;

  ps.x[i] = x;
  ps.y[i] = y;
  ps.px1[i] = x - driftX * 3.5;
  ps.py1[i] = y - speed * 3.5;
  ps.px2[i] = x - driftX * 7;
  ps.py2[i] = y - speed * 7;
  ps.vx[i] = driftX;
  ps.vy[i] = speed;
  ps.baseSpeed[i] = speed;
  ps.depth[i] = depth;
  ps.size[i] = 0.65 + depth * 1.45;
  ps.alpha[i] = 0.18 + depth * 0.54;
  ps.phase[i] = Math.random() * Math.PI * 2;
  ps.linkAlpha[i] = 0;
  ps.twinkle[i] = 0;
  ps.twinkleDur[i] = 1;

  const r = Math.random();
  // Weighted toward primary/accent streams with soft supporting foreground/mist particles.
  ps.tone[i] = r < 0.34 ? 0 : r < 0.6 ? 1 : r < 0.82 ? 2 : 3;
  // ~20% of mid-to-foreground particles carry a soft bloom halo.
  ps.glow[i] = depth > 0.52 && Math.random() < 0.28 ? 1 : 0;
}

function createParticleSystem(count: number, width: number, height: number): ParticleSystem {
  const ps: ParticleSystem = {
    count,
    x: new Float32Array(count),
    y: new Float32Array(count),
    px1: new Float32Array(count),
    py1: new Float32Array(count),
    px2: new Float32Array(count),
    py2: new Float32Array(count),
    vx: new Float32Array(count),
    vy: new Float32Array(count),
    baseSpeed: new Float32Array(count),
    size: new Float32Array(count),
    alpha: new Float32Array(count),
    phase: new Float32Array(count),
    depth: new Float32Array(count),
    shimmer: new Float32Array(count),
    linkAlpha: new Float32Array(count),
    twinkle: new Float32Array(count),
    twinkleDur: new Float32Array(count),
    tone: new Uint8Array(count),
    glow: new Uint8Array(count),
  };
  for (let i = 0; i < count; i++) {
    seedParticle(ps, i, width, height, true);
  }
  return ps;
}

export function DataRain({
  particleCount,
  autopilot = true,
  idleDelayMs = 3000,
  vignette = false,
  grain = false,
  grainOpacity,
  constellation = true,
  opacity = 1,
  className,
}: DataRainProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [overlayStyle, setOverlayStyle] = useState<{
    vignetteBg: string;
    isDark: boolean;
  }>({
    vignetteBg: "none",
    isDark: false,
  });
  const [grainUrl, setGrainUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!grain) {
      setGrainUrl(null);
      return;
    }
    setGrainUrl(buildGrainDataUrl());
  }, [grain]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const motionQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    let prefersReducedMotion = motionQuery?.matches ?? false;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let isMobile = width < 768;
    let dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2);

    const resolveThemeHost = (): Element => {
      const themedAncestor = container.closest("[data-theme]");
      return themedAncestor ?? document.documentElement;
    };

    let currentPalette = readThemePalette(resolveThemeHost());
    let targetPalette = clonePalette(currentPalette);
    let paletteBlend = 1;
    let glowSet: GlowSpriteSet | null = null;
    let lastSpriteRebuild = 0;

    const syncOverlayState = (p: ThemePalette) => {
      setOverlayStyle({
        isDark: p.isDark,
        vignetteBg: `radial-gradient(ellipse at center, transparent 42%, ${p.vignetteColor} 100%)`,
      });
    };
    syncOverlayState(currentPalette);

    const rebuildSprites = (p: ThemePalette) => {
      glowSet = buildGlowSprites(p);
      lastSpriteRebuild = performance.now();
    };
    rebuildSprites(currentPalette);

    let particles = createParticleSystem(
      getResponsiveParticleCount(width, height, particleCount),
      width,
      height,
    );

    const bucketsInner: [number[], number[], number[], number[]] = [[], [], [], []];
    const twinkleIndices: number[] = [];
    const MAX_CURSOR_LINKS = 14;
    const MAX_LINKS_PER_PARTICLE = 2;
    const topIdx: number[] = new Array(MAX_CURSOR_LINKS).fill(-1);
    const topDistSq: number[] = new Array(MAX_CURSOR_LINKS).fill(Infinity);
    const activeWebIds: number[] = [];
    const activeWebSet = new Set<number>();
    const webLinkCounts: number[] = [];
    const webEdges: Array<{ a: number; b: number; dist: number }> = [];
    let twinkleSpawnAccum = 0;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      isMobile = width < 768;
      dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2);

      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const nextCount = getResponsiveParticleCount(width, height, particleCount);
      if (Math.abs(nextCount - particles.count) > 60) {
        particles = createParticleSystem(nextCount, width, height);
      }

      if (prefersReducedMotion) {
        renderFrame(0.016, performance.now(), true);
      }
    };

    // Pointer & Autopilot state
    const pointer = {
      targetX: width * 0.5,
      targetY: height * 0.46,
      x: width * 0.5,
      y: height * 0.46,
      vx: 0,
      vy: 0,
      active: false,
      lastMoveAt: -idleDelayMs,
      strength: 0,
    };

    const handlePointerMove = (e: PointerEvent) => {
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
      pointer.active = true;
      pointer.lastMoveAt = performance.now();
    };

    const handlePointerLeave = () => {
      pointer.active = false;
      // Allow Autopilot to gracefully pick up after idleDelayMs
      pointer.lastMoveAt = performance.now();
    };

    const handleThemeMutation = () => {
      const next = readThemePalette(resolveThemeHost());
      const changed =
        next.isDark !== targetPalette.isDark ||
        colorDistance(next.background, targetPalette.background) > 2 ||
        colorDistance(next.streams[0], targetPalette.streams[0]) > 2 ||
        colorDistance(next.foreground, targetPalette.foreground) > 2;
      if (!changed) return;

      targetPalette = next;
      paletteBlend = prefersReducedMotion ? 1 : 0;
      if (prefersReducedMotion) {
        currentPalette = clonePalette(targetPalette);
        rebuildSprites(currentPalette);
        syncOverlayState(currentPalette);
        renderFrame(0.016, performance.now(), true);
      } else {
        syncOverlayState(targetPalette);
      }
    };

    let themeSyncRaf = 0;
    const scheduleThemeSync = () => {
      if (themeSyncRaf) cancelAnimationFrame(themeSyncRaf);
      themeSyncRaf = requestAnimationFrame(() => {
        themeSyncRaf = 0;
        handleThemeMutation();
      });
    };

    const observer = new MutationObserver(scheduleThemeSync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "class", "style"],
    });
    const hostEl = resolveThemeHost();
    if (hostEl !== document.documentElement) {
      observer.observe(hostEl, {
        attributes: true,
        attributeFilter: ["data-theme", "class", "style"],
      });
    }

    const renderFrame = (dtSec: number, nowMs: number, staticOnly = false) => {
      const dt = Math.min(2.2, Math.max(0.4, dtSec * 60));

      // Smooth palette transition when switching themes
      if (paletteBlend < 1) {
        paletteBlend = Math.min(1, paletteBlend + dtSec * 2.4);
        const eased = 1 - Math.pow(1 - paletteBlend, 3);
        currentPalette = lerpPalette(currentPalette, targetPalette, Math.max(0.14, eased));
        if (paletteBlend >= 1) {
          currentPalette = clonePalette(targetPalette);
          rebuildSprites(currentPalette);
        } else if (nowMs - lastSpriteRebuild > 90) {
          rebuildSprites(currentPalette);
        }
      }

      const isDark = currentPalette.isDark;
      const idleElapsed = nowMs - pointer.lastMoveAt;
      const cursorEngaged = !staticOnly && pointer.active && idleElapsed < idleDelayMs;

      if (!staticOnly) {
        if (cursorEngaged) {
          pointer.strength = lerp(pointer.strength, 1, 1 - Math.pow(0.86, dt));
        } else {
          // Smoothly fade the constellation web out when the cursor leaves or goes idle
          pointer.strength = lerp(pointer.strength, 0, 1 - Math.pow(0.92, dt));
          if (pointer.strength < 0.005) pointer.strength = 0;
        }

        const prevX = pointer.x;
        const prevY = pointer.y;
        const followRate = 0.16;
        pointer.x = lerp(pointer.x, pointer.targetX, 1 - Math.pow(1 - followRate, dt));
        pointer.y = lerp(pointer.y, pointer.targetY, 1 - Math.pow(1 - followRate, dt));
        pointer.vx = (pointer.x - prevX) / dt;
        pointer.vy = (pointer.y - prevY) / dt;
      }

      // Constellation cursor zone (~220–260px) & spider-web neighbor distance (~140–176px)
      const radius = Math.min(260, Math.max(220, Math.min(width, height) * 0.28));
      const radiusSq = radius * radius;
      const pairRadius = Math.min(176, Math.max(140, radius * 0.68));
      const pairRadiusSq = pairRadius * pairRadius;

      // Update particle physics
      const count = particles.count;
      const pxArr = particles.x;
      const pyArr = particles.y;
      const px1Arr = particles.px1;
      const py1Arr = particles.py1;
      const px2Arr = particles.px2;
      const py2Arr = particles.py2;
      const vxArr = particles.vx;
      const vyArr = particles.vy;
      const speedArr = particles.baseSpeed;
      const depthArr = particles.depth;
      const phaseArr = particles.phase;
      const sizeArr = particles.size;
      const alphaArr = particles.alpha;
      const toneArr = particles.tone;
      const glowArr = particles.glow;

      const tWave = nowMs * 0.00055;
      const fieldActive = constellation && !staticOnly && pointer.strength > 0.02;

      // Clear transparently so the page's exact theme background transitions cleanly through.
      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, width, height);

      // Soft ambient tint around the active constellation cursor
      if (constellation && !staticOnly && pointer.strength > 0.03) {
        const auraRadius = radius * 1.1;
        const auraColor = currentPalette.accent;
        const auraGrad = ctx.createRadialGradient(
          pointer.x,
          pointer.y,
          0,
          pointer.x,
          pointer.y,
          auraRadius,
        );
        const auraAlpha = (isDark ? 0.055 : 0.028) * pointer.strength;
        auraGrad.addColorStop(0, rgbString(auraColor, auraAlpha));
        auraGrad.addColorStop(0.6, rgbString(auraColor, auraAlpha * 0.22));
        auraGrad.addColorStop(1, rgbString(auraColor, 0));
        ctx.fillStyle = auraGrad;
        ctx.fillRect(
          pointer.x - auraRadius,
          pointer.y - auraRadius,
          auraRadius * 2,
          auraRadius * 2,
        );
      }

      // On dark themes additive blending creates soft natural bloom; light themes use crisp ink layering.
      ctx.globalCompositeOperation = isDark ? "lighter" : "source-over";
      ctx.lineCap = "round";

      // Bucketed fills reduce state changes to 4 draw calls per frame.
      const streamColors = currentPalette.streams;
      const streamBaseAlpha = isDark ? [0.48, 0.36, 0.24, 0.1] : [0.26, 0.16, 0.1, 0.06];
      bucketsInner[0].length = 0;
      bucketsInner[1].length = 0;
      bucketsInner[2].length = 0;
      bucketsInner[3].length = 0;
      twinkleIndices.length = 0;
      for (let k = 0; k < MAX_CURSOR_LINKS; k++) {
        topIdx[k] = -1;
        topDistSq[k] = Infinity;
      }
      activeWebSet.clear();
      const shimmerBoost = particles.shimmer;
      const linkAlphaArr = particles.linkAlpha;
      const twinkleArr = particles.twinkle;
      const twinkleDurArr = particles.twinkleDur;
      shimmerBoost.fill(0);

      // Randomly trigger ~1-second twinkling falling-star headlights across different drops.
      if (!staticOnly && count > 0) {
        const sparksPerSec = isMobile ? 3.5 : 7.5;
        twinkleSpawnAccum += sparksPerSec * dtSec;
        while (twinkleSpawnAccum >= 1) {
          twinkleSpawnAccum -= 1;
          for (let attempt = 0; attempt < 6; attempt++) {
            const pick = Math.floor(Math.random() * count);
            const py = pyArr[pick] ?? -10;
            const px = pxArr[pick] ?? -10;
            if ((twinkleArr[pick] ?? 0) <= 0 && py > 10 && py < height - 20 && px > 10 && px < width - 10) {
              const dur = 0.85 + Math.random() * 0.4;
              twinkleArr[pick] = dur;
              twinkleDurArr[pick] = dur;
              break;
            }
          }
        }
      }

      for (let i = 0; i < count; i++) {
        let x = pxArr[i] ?? 0;
        let y = pyArr[i] ?? 0;
        let vx = vxArr[i] ?? 0;
        let vy = vyArr[i] ?? 0;
        const baseSpeed = speedArr[i] ?? 1;
        const depth = depthArr[i] ?? 0.5;
        const phase = phaseArr[i] ?? 0;

        if (!staticOnly) {
          // Shift trail history
          px2Arr[i] = px1Arr[i] ?? x;
          py2Arr[i] = py1Arr[i] ?? y;
          px1Arr[i] = x;
          py1Arr[i] = y;

          // Laminar diagonal rain flow with gentle organic curl drift
          const targetVx = baseSpeed * 0.14 + Math.sin(tWave + phase + y * 0.004) * (0.18 + depth * 0.14);
          const targetVy = baseSpeed * (1 + Math.cos(tWave * 0.7 + phase) * 0.06);

          vx = lerp(vx, targetVx, 0.035 * dt);
          vy = lerp(vy, targetVy, 0.045 * dt);

          // Very gentle tether pull near the cursor (no bouncing or repulsion)
          if (fieldActive) {
            const dx = pointer.x - x;
            const dy = pointer.y - y;
            const distSq = dx * dx + dy * dy;
            if (distSq < radiusSq && distSq > 1) {
              const dist = Math.sqrt(distSq);
              const proximity = 1 - dist / radius;
              const pull = proximity * 0.012 * pointer.strength * dt;
              vx += (dx / dist) * pull;
              vy += (dy / dist) * pull * 0.45;
              shimmerBoost[i] = proximity * pointer.strength;
            }
          }

          x += vx * dt * 1.16;
          y += vy * dt * 1.16;

          // Wrap seamlessly across viewport edges
          if (y > height + 40) {
            seedParticle(particles, i, width, height, false);
            continue;
          }
          if (x > width + 60) {
            x = -40;
            px1Arr[i] = x;
            px2Arr[i] = x;
          } else if (x < -60) {
            x = width + 40;
            px1Arr[i] = x;
            px2Arr[i] = x;
          }

          pxArr[i] = x;
          pyArr[i] = y;
          vxArr[i] = vx;
          vyArr[i] = vy;
        }

        const toneIdx = (toneArr[i] ?? 0) & 3;
        bucketsInner[toneIdx]?.push(i);

        // Maintain the exact top-6 closest raindrops inside the cursor radius
        if (fieldActive) {
          const dx = (pxArr[i] ?? 0) - pointer.x;
          const dy = (pyArr[i] ?? 0) - pointer.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < radiusSq && distSq < (topDistSq[MAX_CURSOR_LINKS - 1] ?? Infinity)) {
            let pos = MAX_CURSOR_LINKS - 1;
            while (pos > 0 && distSq < (topDistSq[pos - 1] ?? Infinity)) {
              topIdx[pos] = topIdx[pos - 1] ?? -1;
              topDistSq[pos] = topDistSq[pos - 1] ?? Infinity;
              pos--;
            }
            topIdx[pos] = i;
            topDistSq[pos] = distSq;
          }
        }

        if (!staticOnly && (twinkleArr[i] ?? 0) > 0) {
          const next = (twinkleArr[i] ?? 0) - dtSec;
          twinkleArr[i] = next > 0 ? next : 0;
        }

        if ((twinkleArr[i] ?? 0) > 0) {
          twinkleIndices.push(i);
        }
      }

      // Smoothly fade link alpha in for the closest 6 raindrops, and out as they exit that set
      if (fieldActive) {
        for (let k = 0; k < MAX_CURSOR_LINKS; k++) {
          const idx = topIdx[k] ?? -1;
          if (idx >= 0) {
            activeWebSet.add(idx);
            if (!activeWebIds.includes(idx)) {
              activeWebIds.push(idx);
            }
          }
        }
      }

      const fadeInRate = 1 - Math.pow(0.82, dt);
      const fadeOutRate = 1 - Math.pow(0.86, dt);
      for (let w = activeWebIds.length - 1; w >= 0; w--) {
        const idx = activeWebIds[w]!;
        const isSelected = activeWebSet.has(idx);
        const cur = linkAlphaArr[idx] ?? 0;
        const next = lerp(cur, isSelected ? 1 : 0, isSelected ? fadeInRate : fadeOutRate);
        if (!isSelected && next < 0.01) {
          linkAlphaArr[idx] = 0;
          activeWebIds.splice(w, 1);
        } else {
          linkAlphaArr[idx] = next;
        }
      }

      // 0) Draw clean, airy constellation filaments across only the closest 6 drops (and fading exits)
      if (pointer.strength > 0.02 && activeWebIds.length > 0) {
        const webColor = currentPalette.accent;
        const maxCursorAlpha = (isDark ? 0.52 : 0.44) * pointer.strength;
        const maxPairAlpha = (isDark ? 0.4 : 0.34) * pointer.strength;
        const nCount = activeWebIds.length;

        // Cursor-to-drop links (crisp yet airy, fading by both distance and top-6 membership)
        ctx.lineWidth = isDark ? 0.9 : 0.85;
        for (let a = 0; a < nCount; a++) {
          const idx = activeWebIds[a]!;
          const fade = linkAlphaArr[idx] ?? 0;
          if (fade <= 0.01) continue;
          const ax = pxArr[idx] ?? 0;
          const ay = pyArr[idx] ?? 0;
          const dx = ax - pointer.x;
          const dy = ay - pointer.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist >= radius) continue;

          const prox = 1 - dist / radius;
          const alpha = prox * fade * maxCursorAlpha;
          if (alpha <= 0.006) continue;

          ctx.beginPath();
          ctx.strokeStyle = rgbString(webColor, alpha);
          ctx.moveTo(pointer.x, pointer.y);
          ctx.lineTo(ax, ay);
          ctx.stroke();
        }

        // Gather candidate neighbor edges strictly within those few connected drops (shortest first)
        webEdges.length = 0;
        webLinkCounts.length = nCount;
        webLinkCounts.fill(0);
        for (let a = 0; a < nCount; a++) {
          const idxA = activeWebIds[a]!;
          const ax = pxArr[idxA] ?? 0;
          const ay = pyArr[idxA] ?? 0;
          for (let b = a + 1; b < nCount; b++) {
            const idxB = activeWebIds[b]!;
            const bx = pxArr[idxB] ?? 0;
            const by = pyArr[idxB] ?? 0;
            const dx = bx - ax;
            const dy = by - ay;
            const distSq = dx * dx + dy * dy;
            if (distSq >= pairRadiusSq || distSq <= 1) continue;
            webEdges.push({ a, b, dist: Math.sqrt(distSq) });
          }
        }

        if (webEdges.length > 0) {
          webEdges.sort((e1, e2) => e1.dist - e2.dist);
          ctx.lineWidth = isDark ? 0.8 : 0.75;
          for (let e = 0; e < webEdges.length; e++) {
            const edge = webEdges[e]!;
            const countA = webLinkCounts[edge.a] ?? 0;
            const countB = webLinkCounts[edge.b] ?? 0;
            if (countA >= MAX_LINKS_PER_PARTICLE || countB >= MAX_LINKS_PER_PARTICLE) continue;

            const idxA = activeWebIds[edge.a]!;
            const idxB = activeWebIds[edge.b]!;
            const pairFade = Math.min(linkAlphaArr[idxA] ?? 0, linkAlphaArr[idxB] ?? 0);
            const alpha = (1 - edge.dist / pairRadius) * pairFade * maxPairAlpha;
            if (alpha <= 0.006) continue;

            webLinkCounts[edge.a] = countA + 1;
            webLinkCounts[edge.b] = countB + 1;

            ctx.beginPath();
            ctx.strokeStyle = rgbString(webColor, alpha);
            ctx.moveTo(pxArr[idxA] ?? 0, pyArr[idxA] ?? 0);
            ctx.lineTo(pxArr[idxB] ?? 0, pyArr[idxB] ?? 0);
            ctx.stroke();
          }
        }
      }

      // 1) Draw tapered water-drop silhouettes per tone bucket (uniform soft head thinning to a point)
      const headHalfW = isDark ? 0.8 : 0.72;
      const waistHalfW = headHalfW * 0.28;
      for (let t = 0; t < 4; t++) {
        const dropIds = bucketsInner[t];
        if (!dropIds || dropIds.length === 0) continue;

        const color = streamColors[t] ?? streamColors[0];
        const baseA = streamBaseAlpha[t] ?? 0.35;

        ctx.beginPath();
        ctx.fillStyle = rgbString(color, baseA * (isDark ? 0.82 : 0.72));
        for (let k = 0; k < dropIds.length; k++) {
          const idx = dropIds[k]!;
          const hx = pxArr[idx] ?? 0;
          const hy = pyArr[idx] ?? 0;
          const vx = vxArr[idx] ?? 0;
          const vy = vyArr[idx] ?? 1;
          const px1 = px1Arr[idx] ?? hx - vx * 3;
          const py1 = py1Arr[idx] ?? hy - vy * 3;
          const px2 = px2Arr[idx] ?? hx - vx * 6;
          const py2 = py2Arr[idx] ?? hy - vy * 6;

          // Keep a clean water-drop tail that elongates softly when accelerated in the wake
          const tx = hx + (px2 - hx) * 2.1 - vx * 4.8;
          const ty = hy + (py2 - hy) * 2.1 - vy * 4.8;
          const dx = hx - tx;
          const dy = hy - ty;
          const len = Math.sqrt(dx * dx + dy * dy);
          if (len < 1.2) continue;

          const invLen = 1 / len;
          const ux = dx * invLen;
          const uy = dy * invLen;
          const nx = -uy;
          const ny = ux;

          // Shoulder points sit just behind the rounded head tip
          const sxBase = hx - ux * headHalfW * 0.45;
          const syBase = hy - uy * headHalfW * 0.45;
          const lx = sxBase + nx * headHalfW;
          const ly = syBase + ny * headHalfW;
          const rx = sxBase - nx * headHalfW;
          const ry = syBase - ny * headHalfW;

          // Blend slight curvature from px1/py1 so droplets bend smoothly around the cursor
          const midX = tx * 0.42 + hx * 0.58;
          const midY = ty * 0.42 + hy * 0.58;
          const bendX = (px1 - (tx + hx) * 0.5) * 0.55;
          const bendY = (py1 - (ty + hy) * 0.5) * 0.55;

          const lcX = midX + bendX + nx * waistHalfW;
          const lcY = midY + bendY + ny * waistHalfW;
          const rcX = midX + bendX - nx * waistHalfW;
          const rcY = midY + bendY - ny * waistHalfW;

          // Softly rounded nose tip extending slightly ahead of the shoulders
          const tipX = hx + ux * headHalfW * 1.15;
          const tipY = hy + uy * headHalfW * 1.15;

          ctx.moveTo(tx, ty);
          ctx.quadraticCurveTo(lcX, lcY, lx, ly);
          ctx.quadraticCurveTo(tipX, tipY, rx, ry);
          ctx.quadraticCurveTo(rcX, rcY, tx, ty);
          ctx.closePath();
        }
        ctx.fill();
      }

      // 2) Draw fleeting ~1s twinkling star headlights (soft halo + delicate dot) only on active sparks
      if (twinkleIndices.length > 0) {
        if (glowSet) {
          const sprites = glowSet.sprites;
          for (let k = 0; k < twinkleIndices.length; k++) {
            const idx = twinkleIndices[k]!;
            const dur = twinkleDurArr[idx] ?? 1;
            const rem = twinkleArr[idx] ?? 0;
            const progress = clamp01(1 - rem / Math.max(0.01, dur));
            const env = Math.pow(Math.sin(progress * Math.PI), 1.35);
            if (env <= 0.01) continue;

            const toneIdx = (toneArr[idx] ?? 0) & 3;
            const sprite = sprites[toneIdx] ?? sprites[0];
            if (!sprite) continue;
            const x = pxArr[idx] ?? 0;
            const y = pyArr[idx] ?? 0;
            const sz = (sizeArr[idx] ?? 1) * (isDark ? 11.5 : 8.5) * (0.75 + env * 0.55);
            ctx.globalAlpha = clamp01(env * (isDark ? 0.55 : 0.32));
            ctx.drawImage(sprite, x - sz * 0.5, y - sz * 0.5, sz, sz);
          }
          ctx.globalAlpha = 1;
        }

        const headColor = isDark
          ? lerpRgb(currentPalette.foreground, currentPalette.streams[0], 0.35)
          : currentPalette.streams[0];
        for (let k = 0; k < twinkleIndices.length; k++) {
          const idx = twinkleIndices[k]!;
          const dur = twinkleDurArr[idx] ?? 1;
          const rem = twinkleArr[idx] ?? 0;
          const progress = clamp01(1 - rem / Math.max(0.01, dur));
          const env = Math.pow(Math.sin(progress * Math.PI), 1.35);
          if (env <= 0.02) continue;

          const x = pxArr[idx] ?? 0;
          const y = pyArr[idx] ?? 0;
          const r = Math.min(2.2, (sizeArr[idx] ?? 1) * 0.72 * (0.6 + env * 0.65));
          ctx.beginPath();
          ctx.fillStyle = rgbString(headColor, env * (isDark ? 0.62 : 0.35));
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.globalCompositeOperation = "source-over";
    };

    let rafId = 0;
    let lastTime = performance.now();
    let isVisible = !document.hidden;

    const tick = (now: number) => {
      if (prefersReducedMotion || !isVisible) {
        rafId = 0;
        return;
      }
      const elapsedMs = now - lastTime;
      // Throttle to ~30fps on small/mobile screens to keep battery usage low and animations smooth.
      const minFrameMs = isMobile ? 31 : 0;
      if (elapsedMs >= minFrameMs) {
        const dtSec = Math.min(0.05, Math.max(0.008, elapsedMs / 1000));
        lastTime = now;
        renderFrame(dtSec, now, false);
      }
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
      if (isVisible && !prefersReducedMotion) {
        startLoop();
      } else {
        stopLoop();
      }
    };

    const handleMotionChange = (e: MediaQueryListEvent) => {
      prefersReducedMotion = e.matches;
      if (prefersReducedMotion) {
        stopLoop();
        renderFrame(0.016, performance.now(), true);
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
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", handlePointerLeave, {
      passive: true,
    });
    document.addEventListener("visibilitychange", handleVisibilityChange);
    motionQuery?.addEventListener("change", handleMotionChange);

    if (prefersReducedMotion) {
      renderFrame(0.016, performance.now(), true);
    } else {
      startLoop();
    }

    return () => {
      stopLoop();
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      if (themeSyncRaf) cancelAnimationFrame(themeSyncRaf);
      observer.disconnect();
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("pointermove", handlePointerMove);
      document.documentElement.removeEventListener("pointerleave", handlePointerLeave);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      motionQuery?.removeEventListener("change", handleMotionChange);
    };
  }, [autopilot, constellation, idleDelayMs, particleCount]);

  const effectiveGrainOpacity =
    grainOpacity !== undefined ? clamp01(grainOpacity) : overlayStyle.isDark ? 0.036 : 0.022;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={cn(
        "fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none",
        className,
      )}
    >
      <canvas
        ref={canvasRef}
        className="block h-full w-full"
        style={opacity < 1 ? { opacity: clamp01(opacity) } : undefined}
      />

      {vignette && (
        <div
          className="absolute inset-0 transition-opacity duration-500"
          style={{ background: overlayStyle.vignetteBg }}
        />
      )}

      {grain && grainUrl && effectiveGrainOpacity > 0 && (
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: `url(${grainUrl})`,
            backgroundRepeat: "repeat",
            opacity: effectiveGrainOpacity,
            mixBlendMode: overlayStyle.isDark ? "screen" : "multiply",
          }}
        />
      )}
    </div>
  );
}
