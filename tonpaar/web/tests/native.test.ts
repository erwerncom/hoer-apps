import { describe, it, expect } from "vitest";
import { ladeSpeicher } from "../src/native";

function prefs(init: Record<string, string> = {}) {
  const m = { ...init };
  return {
    m,
    get: async ({ key }: { key: string }) => ({ value: key in m ? m[key] : null }),
    set: async ({ key, value }: { key: string; value: string }) => { m[key] = value; },
  };
}

describe("Speicher-Umzug", () => {
  it("übernimmt alte localStorage-Werte nach Preferences", async () => {
    const p = prefs();
    const ls = { getItem: (k: string) => (k === "tonpaar.days" ? '{"2026-12-01":{"done":true}}' : null) };
    const r = await ladeSpeicher(p, ls);
    expect(r.days).toBe('{"2026-12-01":{"done":true}}');
    expect(p.m["tonpaar.days"]).toBe(r.days);
    expect(r.lang).toBeUndefined();
  });
  it("Preferences haben Vorrang vor localStorage", async () => {
    const p = prefs({ "tonpaar.lang": '"en"' });
    const r = await ladeSpeicher(p, { getItem: () => '"de"' });
    expect(r.lang).toBe('"en"');
  });
  it("übersteht gesperrten localStorage und fehlerhafte Preferences", async () => {
    const bad = { get: async () => { throw new Error("x"); }, set: async () => {} };
    const ls = { getItem: () => { throw new Error("gesperrt"); } };
    expect(await ladeSpeicher(bad, ls)).toEqual({});
  });
});

