import { afterEach, describe, expect, test, vi } from "vitest";
import { track } from "./analytics";

describe("analytics", () => {
  afterEach(() => vi.unstubAllGlobals());

  test("track is a silent no-op when GoatCounter isn't loaded", () => {
    vi.stubGlobal("window", {});
    expect(() => track("linkedin-profile-click")).not.toThrow();
  });

  test("track sends a named event, never inputs", () => {
    const count = vi.fn();
    vi.stubGlobal("window", { goatcounter: { count } });
    track("linkedin-profile-click");
    expect(count).toHaveBeenCalledWith({ path: "linkedin-profile-click", title: "linkedin-profile-click", event: true });
  });

  test("a failing analytics script can't break the app", () => {
    vi.stubGlobal("window", { goatcounter: { count: () => { throw new Error("blocked"); } } });
    expect(() => track("github-click")).not.toThrow();
  });
});
