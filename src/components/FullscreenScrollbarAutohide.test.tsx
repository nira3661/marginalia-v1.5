import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
import { render, act } from "@testing-library/react";
import { FullscreenScrollbarAutohide } from "@/components/FullscreenScrollbarAutohide";

function setFullscreenElement(element: Element | null) {
  Object.defineProperty(document, "fullscreenElement", {
    configurable: true,
    value: element,
  });
}

describe("FullscreenScrollbarAutohide", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setFullscreenElement(null);
    document.documentElement.removeAttribute("data-fullscreen");
    document.documentElement.removeAttribute("data-scrollbar-active");
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1200 });
  });

  afterEach(() => {
    vi.useRealTimers();
    setFullscreenElement(null);
    document.documentElement.removeAttribute("data-fullscreen");
    document.documentElement.removeAttribute("data-scrollbar-active");
    vi.restoreAllMocks();
  });

  it("toggles data-fullscreen and clears active state on exit", () => {
    render(<FullscreenScrollbarAutohide />);
    expect(document.documentElement.hasAttribute("data-fullscreen")).toBe(false);

    act(() => {
      setFullscreenElement(document.documentElement);
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(document.documentElement.getAttribute("data-fullscreen")).toBe("true");
    expect(document.documentElement.hasAttribute("data-scrollbar-active")).toBe(false);

    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    expect(document.documentElement.getAttribute("data-scrollbar-active")).toBe("true");

    act(() => {
      setFullscreenElement(null);
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(document.documentElement.hasAttribute("data-fullscreen")).toBe(false);
    expect(document.documentElement.hasAttribute("data-scrollbar-active")).toBe(false);
  });

  it("shows scrollbar while scrolling in fullscreen and hides after idle delay", () => {
    setFullscreenElement(document.documentElement);
    render(<FullscreenScrollbarAutohide />);

    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    expect(document.documentElement.getAttribute("data-scrollbar-active")).toBe("true");

    act(() => {
      vi.advanceTimersByTime(999);
    });
    expect(document.documentElement.getAttribute("data-scrollbar-active")).toBe("true");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(document.documentElement.hasAttribute("data-scrollbar-active")).toBe(false);
  });

  it("keeps scrollbar visible while pointer hovers near the right edge", () => {
    setFullscreenElement(document.documentElement);
    render(<FullscreenScrollbarAutohide />);

    act(() => {
      const moveNearEdge = new Event("pointermove") as PointerEvent;
      Object.defineProperty(moveNearEdge, "clientX", { value: 1190 });
      window.dispatchEvent(moveNearEdge);
    });
    expect(document.documentElement.getAttribute("data-scrollbar-active")).toBe("true");

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(document.documentElement.getAttribute("data-scrollbar-active")).toBe("true");

    act(() => {
      const moveAway = new Event("pointermove") as PointerEvent;
      Object.defineProperty(moveAway, "clientX", { value: 600 });
      window.dispatchEvent(moveAway);
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(document.documentElement.hasAttribute("data-scrollbar-active")).toBe(false);
  });

  it("ignores scroll and pointer events when not in fullscreen", () => {
    render(<FullscreenScrollbarAutohide />);

    act(() => {
      window.dispatchEvent(new Event("scroll"));
      const moveNearEdge = new Event("pointermove") as PointerEvent;
      Object.defineProperty(moveNearEdge, "clientX", { value: 1195 });
      window.dispatchEvent(moveNearEdge);
    });
    expect(document.documentElement.hasAttribute("data-scrollbar-active")).toBe(false);
  });
});
