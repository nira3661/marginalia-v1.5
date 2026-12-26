import { useEffect } from "react";

interface RGB {
  r: number;
  g: number;
  b: number;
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

function rgbToHex(c: RGB): string {
  const h = (n: number) => clampByte(n).toString(16).padStart(2, "0");
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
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

  return {
    r: linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s) * 255,
    g: linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s) * 255,
    b: linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s) * 255,
  };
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

export function buildThemeCursorVars(fill: string, stroke: string, pointerFill: string) {
  // Minimal sharp tailless pointer/nib — hotspot at tip (3, 2)
  const defaultSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M3 2L17.5 9.8L10.4 11.4L8.6 18.2Z" fill="${fill}" stroke="${stroke}" stroke-width="1.5" stroke-linejoin="round"/></svg>`;

  // Clean minimal index-finger pointing hand — hotspot at fingertip (9, 2)
  const pointerSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M9.5 2.5a1.5 1.5 0 0 1 1.5 1.5v5.6c.4-.3.9-.4 1.4-.4.7 0 1.3.3 1.7.8.4-.2.8-.3 1.3-.3.8 0 1.4.4 1.8 1 .4-.1.8-.1 1.2.1.8.3 1.3 1.1 1.3 2v3.1c0 3.2-2.4 5.6-5.6 5.6h-2.1c-1.8 0-3.4-.9-4.4-2.4L4.7 14.7c-.5-.8-.3-1.9.5-2.4.7-.5 1.7-.4 2.3.3L8 13.1V4a1.5 1.5 0 0 1 1.5-1.5Z" fill="${pointerFill}" stroke="${stroke}" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/><path d="M11 9.8v2.2M14.1 10.2v2M17.1 11v1.8" fill="none" stroke="${stroke}" stroke-width="1.15" stroke-linecap="round" opacity="0.72"/></svg>`;

  return {
    defaultCursor: `url("data:image/svg+xml,${encodeURIComponent(defaultSvg)}") 3 2, auto`,
    pointerCursor: `url("data:image/svg+xml,${encodeURIComponent(pointerSvg)}") 9 2, pointer`,
  };
}

function readCursorColors(el: Element) {
  const styles = window.getComputedStyle(el);
  const bg = parseCssColor(styles.getPropertyValue("--background")) ?? { r: 245, g: 242, b: 235 };
  const isDark = relativeLuminance(bg) < 0.42;
  const fg =
    parseCssColor(styles.getPropertyValue("--foreground")) ??
    (isDark ? { r: 238, g: 232, b: 224 } : { r: 28, g: 32, b: 42 });
  const primary = parseCssColor(styles.getPropertyValue("--primary")) ?? fg;

  // High-contrast fill + opposing theme stroke so cursors remain crisp on both light and dark surfaces.
  const defaultFill = isDark ? lerpRgb(primary, fg, 0.58) : lerpRgb(fg, primary, 0.2);
  const pointerFill = isDark ? lerpRgb(primary, fg, 0.35) : lerpRgb(primary, fg, 0.35);
  const stroke = bg;

  return {
    fill: rgbToHex(defaultFill),
    pointerFill: rgbToHex(pointerFill),
    stroke: rgbToHex(stroke),
  };
}

/**
 * Dynamically updates --cursor-default and --cursor-pointer CSS custom properties
 * with zero-lag inline SVG cursors matched to the active theme.
 * Desktop / fine-pointer devices only; renders no DOM elements.
 */
export function ThemeCursor() {
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;

    const finePointer =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(pointer: fine) and (hover: hover)")
        : null;
    if (finePointer && !finePointer.matches) return;

    const root = document.documentElement;
    let lastSignature = "";

    const sync = () => {
      const { fill, pointerFill, stroke } = readCursorColors(root);
      const signature = `${fill}|${pointerFill}|${stroke}`;
      if (signature === lastSignature) return;
      lastSignature = signature;

      const { defaultCursor, pointerCursor } = buildThemeCursorVars(fill, stroke, pointerFill);
      root.style.setProperty("--cursor-default", defaultCursor);
      root.style.setProperty("--cursor-pointer", pointerCursor);
    };

    let rafId = 0;
    const scheduleSync = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        sync();
      });
    };

    sync();

    const observer = new MutationObserver(scheduleSync);
    observer.observe(root, {
      attributes: true,
      attributeFilter: ["data-theme", "class", "style"],
    });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      root.style.removeProperty("--cursor-default");
      root.style.removeProperty("--cursor-pointer");
    };
  }, []);

  return null;
}
