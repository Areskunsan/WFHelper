import { withScope } from "../../services/logger";

const log = withScope("overlayZOrder");

// Leaving interaction mode happens while the game does not have focus yet, so the
// normal raise is skipped. Afterwards a panel can stay behind the game: asking for
// the topmost band again is then taken for a no-op, and only dropping the band
// first brings it back. A plain raise is tried first because it is enough for
// some panels; the log says which pass worked.
const RAISE_PASSES = [
  { delayMs: 150, step: "raise" },
  { delayMs: 500, step: "reset" },
] as const;

interface RaisablePanel {
  label: string;
  isVisible: () => boolean;
  /** Null when the platform cannot say. */
  isTopmost: () => boolean | null;
  raise: () => void;
  /** Drops the topmost band first, so the raise is not taken for a no-op. */
  resetRaise: () => void;
}

let timers: ReturnType<typeof setTimeout>[] = [];

export function cancelRaiseAfterToggle(): void {
  for (const timer of timers) clearTimeout(timer);
  timers = [];
}

export function scheduleRaiseAfterToggle(
  panels: () => RaisablePanel[],
  canRaise: () => boolean,
): void {
  cancelRaiseAfterToggle();
  timers = RAISE_PASSES.map(({ delayMs, step }) =>
    setTimeout(() => {
      // The player may have switched away; raising then would cover another window.
      if (!canRaise()) return;
      for (const panel of panels()) {
        if (!panel.isVisible() || panel.isTopmost() !== false) continue;
        if (step === "raise") panel.raise();
        else panel.resetRaise();
        log.info(
          `[ZOrder] ${panel.label} was behind after the toggle: ${step} -> topmost=${panel.isTopmost()}`,
        );
      }
    }, delayMs),
  );
}
