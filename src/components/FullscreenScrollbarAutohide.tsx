import { useEffect } from "react";

const EDGE_TRIGGER_PX = 24;
const IDLE_HIDE_DELAY_MS = 1000;

/**
 * Tracks fullscreen state (Fullscreen API and browser F11 display mode) and
 * toggles `data-fullscreen` and `data-scrollbar-active` on `<html>` so the
 * document scrollbar can auto-hide cleanly in fullscreen without layout shift.
 */
export function FullscreenScrollbarAutohide() {
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;

    const root = document.documentElement;
    const fullscreenQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(display-mode: fullscreen)")
        : null;

    let hideTimer: number | null = null;
    let isPointerNearEdge = false;
    let isFullscreen = false;

    const clearHideTimer = () => {
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
        hideTimer = null;
      }
    };

    const showScrollbar = () => {
      root.setAttribute("data-scrollbar-active", "true");
    };

    const hideScrollbar = () => {
      root.removeAttribute("data-scrollbar-active");
    };

    const scheduleHide = () => {
      clearHideTimer();
      if (isPointerNearEdge) return;
      hideTimer = window.setTimeout(() => {
        hideTimer = null;
        if (!isPointerNearEdge) {
          hideScrollbar();
        }
      }, IDLE_HIDE_DELAY_MS);
    };

    const handleScroll = () => {
      if (!isFullscreen) return;
      showScrollbar();
      scheduleHide();
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (!isFullscreen) return;
      const nearEdge = event.clientX >= window.innerWidth - EDGE_TRIGGER_PX;
      isPointerNearEdge = nearEdge;
      if (nearEdge) {
        clearHideTimer();
        showScrollbar();
      } else if (root.hasAttribute("data-scrollbar-active") && hideTimer === null) {
        scheduleHide();
      }
    };

    const handlePointerLeave = () => {
      if (!isPointerNearEdge) return;
      isPointerNearEdge = false;
      if (isFullscreen) {
        scheduleHide();
      }
    };

    const syncFullscreen = () => {
      const next = Boolean(document.fullscreenElement) || Boolean(fullscreenQuery?.matches);
      if (next === isFullscreen) return;
      isFullscreen = next;

      if (isFullscreen) {
        root.setAttribute("data-fullscreen", "true");
        hideScrollbar();
      } else {
        clearHideTimer();
        isPointerNearEdge = false;
        root.removeAttribute("data-fullscreen");
        hideScrollbar();
      }
    };

    syncFullscreen();

    document.addEventListener("fullscreenchange", syncFullscreen);
    fullscreenQuery?.addEventListener?.("change", syncFullscreen);
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    root.addEventListener("pointerleave", handlePointerLeave);

    return () => {
      clearHideTimer();
      document.removeEventListener("fullscreenchange", syncFullscreen);
      fullscreenQuery?.removeEventListener?.("change", syncFullscreen);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("pointermove", handlePointerMove);
      root.removeEventListener("pointerleave", handlePointerLeave);
      root.removeAttribute("data-fullscreen");
      root.removeAttribute("data-scrollbar-active");
    };
  }, []);

  return null;
}
