import { describe, it, expect, vi } from "vitest";
import { setPlaybackSession, scheduleTone, FREQ, DURATION } from "../src/tone";
import { pickStrings } from "../src/i18n";

describe("Audio-Sitzung", () => {
  it("setzt playback, wenn verfügbar", () => {
    const nav = { audioSession: { type: "auto" } };
    expect(setPlaybackSession(nav)).toBe(true);
    expect(nav.audioSession.type).toBe("playback");
  });
  it("tut nichts, wenn nicht verfügbar", () => {
    expect(setPlaybackSession({})).toBe(false);
  });
});

describe("Ton", () => {
  it("plant 440 Hz, 1 s, mit Ein- und Ausblendung", () => {
    const gainParam = {
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
    };
    const osc: any = { frequency: { value: 0 }, connect: (n: any) => n, start: vi.fn(), stop: vi.fn() };
    const gain: any = { gain: gainParam, connect: (n: any) => n };
    const ctx: any = {
      currentTime: 0,
      destination: {},
      createOscillator: () => osc,
      createGain: () => gain,
    };
    scheduleTone(ctx);
    expect(osc.type).toBe("sine");
    expect(osc.frequency.value).toBe(FREQ);
    expect(osc.stop).toHaveBeenCalledWith(DURATION);
    expect(gainParam.linearRampToValueAtTime).toHaveBeenCalledTimes(2);
    expect(gainParam.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, DURATION);
  });
});

describe("Sprache", () => {
  it("wählt Deutsch und Englisch", () => {
    expect(pickStrings("de-DE").testButton).toBe("Ton testen");
    expect(pickStrings("en-US").testButton).toBe("Test sound");
    expect(pickStrings("fr").testButton).toBe("Test sound");
  });
});
