import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render } from "@testing-library/react";
import { DataRain, parseCssColor, readThemePalette } from "@/components/DataRain";

function createMockCanvasContext() {
  return {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    closePath: vi.fn(),
    arc: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    drawImage: vi.fn(),
    createRadialGradient: vi.fn(() => ({
      addColorStop: vi.fn(),
    })),
    createImageData: vi.fn((w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
    })),
    putImageData: vi.fn(),
    getImageData: vi.fn(() => ({
      data: new Uint8ClampedArray([120, 130, 140, 255]),
    })),
    globalCompositeOperation: "source-over",
    globalAlpha: 1,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
  };
}

describe("DataRain color & theme utilities", () => {
  it("parses oklch, hex, and rgb CSS color formats", () => {
    const oklchLight = parseCssColor("oklch(0.95 0.015 80)");
    expect(oklchLight).not.toBeNull();
    expect(oklchLight!.r).toBeGreaterThan(220);
    expect(oklchLight!.g).toBeGreaterThan(215);

    const oklchDark = parseCssColor("oklch(0.20 0.04 15)");
    expect(oklchDark).not.toBeNull();
    expect(oklchDark!.r).toBeLessThan(80);

    expect(parseCssColor("#ff8000")).toEqual({ r: 255, g: 128, b: 0 });
    expect(parseCssColor("#fff")).toEqual({ r: 255, g: 255, b: 255 });
    expect(parseCssColor("rgb(12, 34, 56)")).toEqual({ r: 12, g: 34, b: 56 });
  });

  it("derives light vs dark palette dynamically from CSS custom properties", () => {
    const root = document.documentElement;
    root.style.setProperty("--background", "oklch(0.95 0.015 80)");
    root.style.setProperty("--foreground", "oklch(0.25 0.02 50)");
    root.style.setProperty("--primary", "oklch(0.52 0.12 45)");
    root.style.setProperty("--muted-foreground", "oklch(0.48 0.02 50)");
    root.style.setProperty("--accent", "oklch(0.89 0.018 80)");
    const light = readThemePalette(root);
    expect(light.isDark).toBe(false);

    root.style.setProperty("--background", "oklch(0.20 0.04 15)");
    root.style.setProperty("--foreground", "oklch(0.92 0.02 15)");
    root.style.setProperty("--primary", "oklch(0.55 0.18 15)");
    root.style.setProperty("--muted-foreground", "oklch(0.72 0.025 15)");
    root.style.setProperty("--accent", "oklch(0.27 0.035 15)");
    const dark = readThemePalette(root);
    expect(dark.isDark).toBe(true);
    expect(dark.streams[0].r).toBeGreaterThan(dark.streams[0].b);
  });
});

describe("DataRain component", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      () => createMockCanvasContext() as unknown as CanvasRenderingContext2D,
    );
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders a fixed non-interactive background canvas behind content", () => {
    const { container } = render(<DataRain />);
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper).toBeTruthy();
    expect(wrapper.getAttribute("aria-hidden")).toBe("true");
    expect(wrapper.className).toContain("fixed");
    expect(wrapper.className).toContain("inset-0");
    expect(wrapper.className).toContain("pointer-events-none");
    expect(wrapper.className).toContain("-z-10");
    expect(wrapper.querySelector("canvas")).toBeTruthy();
  });

  it("respects prefers-reduced-motion by rendering statically without scheduling an animation loop", () => {
    const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });

    const { unmount } = render(<DataRain />);
    expect(rafSpy).not.toHaveBeenCalled();
    unmount();
  });

  it("respects vignette and grain toggles", () => {
    const { container } = render(<DataRain vignette={false} grain={false} />);
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.children).toHaveLength(1);
  });
});
