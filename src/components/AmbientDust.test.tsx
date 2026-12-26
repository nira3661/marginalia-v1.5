import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render } from "@testing-library/react";
import { AmbientDust } from "@/components/AmbientDust";

function createMockCanvasContext() {
  return {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    createRadialGradient: vi.fn(() => ({
      addColorStop: vi.fn(),
    })),
    fillStyle: "",
  };
}

describe("AmbientDust", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      () => createMockCanvasContext() as unknown as CanvasRenderingContext2D,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders a fixed non-interactive background canvas behind content", () => {
    const { container } = render(<AmbientDust />);
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper).toBeTruthy();
    expect(wrapper.getAttribute("aria-hidden")).toBe("true");
    expect(wrapper.className).toContain("fixed");
    expect(wrapper.className).toContain("inset-0");
    expect(wrapper.className).toContain("pointer-events-none");
    expect(wrapper.className).toContain("-z-10");
    expect(wrapper.querySelector("canvas")).toBeTruthy();
  });

  it("respects prefers-reduced-motion by rendering statically without starting an animation loop", () => {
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

    const { unmount } = render(<AmbientDust />);
    expect(rafSpy).not.toHaveBeenCalled();
    unmount();
  });
});
