import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  cancelRaiseAfterToggle,
  scheduleRaiseAfterToggle,
} from "../../ipc/overlay/raiseAfterToggle";

/** A panel that only comes back to the top once `worksFrom` is tried. */
function panel(label: string, worksFrom: "raise" | "resetRaise" | "never") {
  let topmost = false;
  const calls: string[] = [];
  const act = (name: "raise" | "resetRaise") => () => {
    calls.push(name);
    if (name === worksFrom) topmost = true;
  };
  return {
    calls,
    label,
    isVisible: () => true,
    isTopmost: () => topmost,
    raise: act("raise"),
    resetRaise: act("resetRaise"),
  };
}

describe("raising overlays after leaving interaction mode", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    cancelRaiseAfterToggle();
    vi.useRealTimers();
  });

  it("drops the band only for the panel that a plain raise did not bring back", () => {
    const left = panel("left", "resetRaise");
    const right = panel("right", "raise");

    scheduleRaiseAfterToggle(
      () => [left, right],
      () => true,
    );
    vi.advanceTimersByTime(1000);

    expect(right.calls).toEqual(["raise"]);
    expect(left.calls).toEqual(["raise", "resetRaise"]);
  });

  it("leaves a panel alone when the platform cannot say where it is", () => {
    const unknown = { ...panel("left", "never"), isTopmost: () => null };
    const spy = vi.spyOn(unknown, "raise");

    scheduleRaiseAfterToggle(
      () => [unknown],
      () => true,
    );
    vi.advanceTimersByTime(1000);

    expect(spy).not.toHaveBeenCalled();
  });

  it("touches nothing once the player has switched away", () => {
    const left = panel("left", "never");

    scheduleRaiseAfterToggle(
      () => [left],
      () => false,
    );
    vi.advanceTimersByTime(1000);

    expect(left.calls).toEqual([]);
  });

  it("drops the pending passes when interaction mode comes back", () => {
    const left = panel("left", "never");

    scheduleRaiseAfterToggle(
      () => [left],
      () => true,
    );
    cancelRaiseAfterToggle();
    vi.advanceTimersByTime(1000);

    expect(left.calls).toEqual([]);
  });
});
