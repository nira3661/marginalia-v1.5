import { describe, expect, it, vi, afterEach } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { ThemeCursor, buildThemeCursorVars } from "@/components/ThemeCursor";

describe("ThemeCursor", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.removeAttribute("style");
    document.documentElement.removeAttribute("data-theme");
  });

  it("builds valid SVG data URI cursors with tip hotspots", () => {
    const { defaultCursor, pointerCursor } = buildThemeCursorVars("#141c2b", "#f3f5f8", "#334155");
    expect(defaultCursor).toContain('url("data:image/svg+xml,');
    expect(defaultCursor).toContain('") 3 2, auto');
    expect(pointerCursor).toContain('url("data:image/svg+xml,');
    expect(pointerCursor).toContain('") 9 2, pointer');
    expect(decodeURIComponent(defaultCursor)).toContain("#141c2b");
    expect(decodeURIComponent(pointerCursor)).toContain("#334155");
  });

  it("sets CSS custom properties on documentElement and updates on theme change", async () => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("pointer: fine"),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });

    const root = document.documentElement;
    root.style.setProperty("--background", "oklch(0.95 0.015 80)");
    root.style.setProperty("--foreground", "oklch(0.25 0.02 50)");
    root.style.setProperty("--primary", "oklch(0.52 0.12 45)");

    const { unmount } = render(<ThemeCursor />);
    const lightCursor = root.style.getPropertyValue("--cursor-default");
    expect(lightCursor).toContain("data:image/svg+xml,");

    root.style.setProperty("--background", "oklch(0.20 0.04 15)");
    root.style.setProperty("--foreground", "oklch(0.92 0.02 15)");
    root.style.setProperty("--primary", "oklch(0.55 0.18 15)");
    root.setAttribute("data-theme", "dark-maroon");

    await waitFor(() => {
      const darkCursor = root.style.getPropertyValue("--cursor-default");
      expect(darkCursor).toContain("data:image/svg+xml,");
      expect(darkCursor).not.toEqual(lightCursor);
    });

    unmount();
    expect(root.style.getPropertyValue("--cursor-default")).toBe("");
    expect(root.style.getPropertyValue("--cursor-pointer")).toBe("");
  });

  it("does not install custom cursors on coarse/touch devices", () => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation(() => ({
        matches: false,
        media: "(pointer: fine) and (hover: hover)",
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });

    const root = document.documentElement;
    render(<ThemeCursor />);
    expect(root.style.getPropertyValue("--cursor-default")).toBe("");
    expect(root.style.getPropertyValue("--cursor-pointer")).toBe("");
  });
});
