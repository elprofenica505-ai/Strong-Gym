/**
 * Sonidos sutiles generados con Web Audio API — sin archivos de audio.
 *
 * Los navegadores bloquean el audio hasta la primera interacción del
 * usuario; por eso el AudioContext se crea/resume a la primera llamada
 * (que siempre ocurre dentro de un gesto: click, arrastre, teclado).
 *
 * Se puede desactivar con `localStorage["sound-muted"] = "1"`.
 */

let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  try {
    if (typeof window === "undefined") return null;
    // Safari antiguo usa webkitAudioContext.
    const Ctor =
      (window as unknown as { AudioContext?: typeof AudioContext }).AudioContext ??
      (window as unknown as {
        webkitAudioContext?: typeof AudioContext;
      }).webkitAudioContext;
    if (!Ctor) return null;
    if (!ctx) ctx = new Ctor();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** True si el usuario desactivó los sonidos. */
export function soundMuted(): boolean {
  try {
    return localStorage.getItem("sound-muted") === "1";
  } catch {
    return false;
  }
}

export function setSoundMuted(muted: boolean): void {
  try {
    if (muted) localStorage.setItem("sound-muted", "1");
    else localStorage.removeItem("sound-muted");
  } catch {
    /* sin localStorage, se ignora */
  }
}

/** Tique breve: selección de producto / cambio en la vitrina. */
export function playSelect(): void {
  if (soundMuted()) return;
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(880, now);
  o.frequency.exponentialRampToValueAtTime(660, now + 0.08);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(0.12, now + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
  o.connect(g).connect(c.destination);
  o.start(now);
  o.stop(now + 0.13);
}

/** Ping suave: apertura del asistente. */
export function playOpen(): void {
  if (soundMuted()) return;
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = "triangle";
  o.frequency.setValueAtTime(660, now);
  o.frequency.exponentialRampToValueAtTime(990, now + 0.12);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(0.1, now + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
  o.connect(g).connect(c.destination);
  o.start(now);
  o.stop(now + 0.26);
}
