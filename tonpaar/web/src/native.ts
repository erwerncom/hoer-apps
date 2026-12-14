import { Preferences } from "@capacitor/preferences";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { Share } from "@capacitor/share";
import { Capacitor } from "@capacitor/core";

export const KEYS = ["lang", "days", "intro", "haptik"] as const;

export interface PrefsLike {
  get(o: { key: string }): Promise<{ value: string | null }>;
  set(o: { key: string; value: string }): Promise<void>;
}
export interface StoreLike {
  getItem(k: string): string | null;
}

/** Lädt die Werte aus Preferences. Fehlt einer, wird der alte localStorage-Wert
 *  übernommen (Update ohne Datenverlust) und nach Preferences geschrieben. */
export async function ladeSpeicher(
  prefs: PrefsLike,
  ls: StoreLike | null,
  keys: readonly string[] = KEYS,
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const k of keys) {
    const full = "tonpaar." + k;
    let v: string | null = null;
    try { v = (await prefs.get({ key: full })).value; } catch { /* weiter mit Rückfall */ }
    if (v == null && ls) {
      try {
        v = ls.getItem(full);
        if (v != null) await prefs.set({ key: full, value: v });
      } catch { /* localStorage gesperrt */ }
    }
    if (v != null) out[k] = v;
  }
  return out;
}

export type Teilen = (text: string) => Promise<"geteilt" | "abgebrochen" | "fehler">;

export function teilenMit(share: { share(o: { text: string }): Promise<unknown> }): Teilen {
  return async (text) => {
    try {
      await share.share({ text });
      return "geteilt";
    } catch (e) {
      return /cancel/i.test(String((e as Error)?.message ?? e)) ? "abgebrochen" : "fehler";
    }
  };
}

const STILE: Record<string, ImpactStyle> = {
  LIGHT: ImpactStyle.Light, MEDIUM: ImpactStyle.Medium, HEAVY: ImpactStyle.Heavy,
};

/** Schriftgröße des Systems (Dynamic Type) als Faktor zu 17 pt. */
export function textFaktor(doc: Document = document): number {
  try {
    if (!(globalThis as any).CSS?.supports?.("font", "-apple-system-body")) return 1;
    const el = doc.createElement("div");
    el.style.cssText = "font:-apple-system-body;position:absolute;visibility:hidden";
    doc.body.appendChild(el);
    const px = parseFloat(getComputedStyle(el).fontSize);
    el.remove();
    return px > 0 ? Math.min(Math.max(px / 17, 0.8), 3) : 1;
  } catch { return 1; }
}

export const Native = {
  app: Capacitor.isNativePlatform(),
  async laden() {
    let ls: Storage | null = null;
    try { ls = localStorage; } catch { /* gesperrt */ }
    return ladeSpeicher(Preferences, ls);
  },
  speichern(k: string, json: string) {
    Preferences.set({ key: "tonpaar." + k, value: json }).catch(() => {});
  },
  haptik(stil: string) {
    if (!this.app) return;
    Haptics.impact({ style: STILE[stil] ?? ImpactStyle.Light }).catch(() => {});
  },
  teilen: teilenMit(Share),
  textFaktor,
};

