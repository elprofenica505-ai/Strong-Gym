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
let lastAlertPlayedAt = 0;
const ALERT_COOLDOWN_MS = 2_500;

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

/** Reanuda el AudioContext tras un gesto del usuario para habilitar avisos. */
export function unlockAudio(): void {
  getCtx();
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

/**
 * Tique robótico: selección de producto / cambio en la vitrina.
 * Doble blip mecánico (onda cuadrada) tipo servo/mecanismo, más robotico
 * que el tique sinuoso anterior.
 */
export function playSelect(): void {
  if (soundMuted()) return;
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime;
  const blip = (freq: number, start: number, dur: number, gain: number) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = "square";
    o.frequency.setValueAtTime(freq, now + start);
    g.gain.setValueAtTime(0.0001, now + start);
    g.gain.exponentialRampToValueAtTime(gain, now + start + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
    o.connect(g).connect(c.destination);
    o.start(now + start);
    o.stop(now + start + dur + 0.02);
  };
  blip(720, 0, 0.055, 0.055);
  blip(480, 0.05, 0.075, 0.045);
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

/**
 * Alerta de venta online: tres blips agudos y repetidos (onda cuadrada),
 * para que el admin o la caja en turno atiendan de inmediato una nueva
 * orden pendiente. Si el usuario desactivó los sonidos, no reproduce.
 */
export function playAlert(): void {
  if (soundMuted()) return;
  const nowMs = Date.now();
  if (nowMs - lastAlertPlayedAt < ALERT_COOLDOWN_MS) return;
  const c = getCtx();
  if (!c) return;
  lastAlertPlayedAt = nowMs;
  const now = c.currentTime;
  const beep = (start: number) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = "square";
    o.frequency.setValueAtTime(1046, now + start);
    o.frequency.setValueAtTime(784, now + start + 0.12);
    g.gain.setValueAtTime(0.0001, now + start);
    g.gain.exponentialRampToValueAtTime(0.12, now + start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + start + 0.2);
    o.connect(g).connect(c.destination);
    o.start(now + start);
    o.stop(now + start + 0.22);
  };
  beep(0);
  beep(0.26);
  beep(0.52);
}
