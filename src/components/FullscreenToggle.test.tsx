import { describe, expect, it, vi, afterEach } from "vitest";
import { render, fireEvent, waitFor, act } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { FullscreenToggle } from "@/components/FullscreenToggle";

function renderWithTooltip() {
  return render(
    <TooltipProvider>
      <FullscreenToggle />
    </TooltipProvider>,
  );
}

function setFullscreenApi({
  enabled,
  element = null,
  requestFullscreen = vi.fn().mockResolvedValue(undefined),
  exitFullscreen = vi.fn().mockResolvedValue(undefined),
}: {
  enabled: boolean;
  element?: Element | null;
  requestFullscreen?: ReturnType<typeof vi.fn>;
  exitFullscreen?: ReturnType<typeof vi.fn>;
}) {
  Object.defineProperty(document, "fullscreenEnabled", {
    configurable: true,
    value: enabled,
  });
  Object.defineProperty(document, "fullscreenElement", {
    configurable: true,
    value: element,
  });
  Object.defineProperty(document.documentElement, "requestFullscreen", {
    configurable: true,
    value: requestFullscreen,
  });
  Object.defineProperty(document, "exitFullscreen", {
    configurable: true,
    value: exitFullscreen,
  });
}

describe("FullscreenToggle", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("hides cleanly when fullscreen is not supported", () => {
    setFullscreenApi({ enabled: false });
    const { container } = renderWithTooltip();
    expect(container.firstChild).toBeNull();
  });

  it("toggles fullscreen and stays synced with fullscreenchange events", async () => {
    const requestFullscreen = vi.fn().mockResolvedValue(undefined);
    const exitFullscreen = vi.fn().mockResolvedValue(undefined);
    setFullscreenApi({ enabled: true, element: null, requestFullscreen, exitFullscreen });

    const { getByRole } = renderWithTooltip();
    const btn = getByRole("button", { name: "Enter fullscreen" });
    expect(btn.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(btn);
    await waitFor(() => {
      expect(requestFullscreen).toHaveBeenCalledTimes(1);
    });

    // Simulate entering fullscreen
    act(() => {
      Object.defineProperty(document, "fullscreenElement", {
        configurable: true,
        value: document.documentElement,
      });
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(getByRole("button", { name: "Exit fullscreen" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(getByRole("button", { name: "Exit fullscreen" }));
    await waitFor(() => {
      expect(exitFullscreen).toHaveBeenCalledTimes(1);
    });
  });

  it("handles blocked fullscreen transitions gracefully", async () => {
    const requestFullscreen = vi.fn().mockRejectedValue(new Error("blocked"));
    setFullscreenApi({ enabled: true, element: null, requestFullscreen });

    const { getByRole } = renderWithTooltip();
    fireEvent.click(getByRole("button", { name: "Enter fullscreen" }));
    await waitFor(() => {
      expect(requestFullscreen).toHaveBeenCalledTimes(1);
    });
    expect(getByRole("button", { name: "Enter fullscreen" })).toBeTruthy();
  });
});
