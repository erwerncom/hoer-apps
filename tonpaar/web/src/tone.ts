export const FREQ = 440;
export const DURATION = 1;
export const FADE = 0.05;

/** Setzt die Audio-Sitzung auf "playback", falls der Browser es kann. */
export function setPlaybackSession(nav: unknown = globalThis.navigator): boolean {
  const session = (nav as { audioSession?: { type: string } } | undefined)?.audioSession;
  if (!session) return false;
  try {
    session.type = "playback";
    return true;
  } catch {
    return false;
  }
}

/** Plant einen weich ein- und ausgeblendeten Sinuston. */
export function scheduleTone(ctx: AudioContext, start = ctx.currentTime): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = FREQ;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(0.4, start + FADE);
  gain.gain.setValueAtTime(0.4, start + DURATION - FADE);
  gain.gain.linearRampToValueAtTime(0, start + DURATION);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + DURATION);
}

export async function playTestTone(): Promise<void> {
  setPlaybackSession();
  const Ctx = globalThis.AudioContext ?? (globalThis as any).webkitAudioContext;
  const ctx: AudioContext = new Ctx();
  if (ctx.state === "suspended") await ctx.resume();
  scheduleTone(ctx);
  await new Promise<void>((r) => setTimeout(r, DURATION * 1000 + 100));
  await ctx.close();
}
