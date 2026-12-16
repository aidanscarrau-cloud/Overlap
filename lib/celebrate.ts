"use client";

/* Small moments of delight, with no extra downloads: a burst of club-coloured sparks from a button, full-screen
 * confetti, and a tiny buzz on phones that support it. Everything is skipped for people who've asked their
 * phone for less motion. */
const calm = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The club's colours, read from the page (set from the club's settings). */
export function clubColours(): string[] {
  if (typeof document === "undefined") return ["#2d5bff", "#f29130"];
  const root = document.querySelector(".look-root") ?? document.documentElement;
  const cs = getComputedStyle(root);
  const pick = (v: string) => cs.getPropertyValue(v).trim();
  return [pick("--brand"), pick("--accent"), "#ffffff", pick("--accent-on-brand")].filter((c) => c && c !== "transparent");
}

/** Bright colours for sparks and confetti: the club's lighter colours plus gold and white (a dark club colour
 * disappears against buttons and dark screens). */
export function brightColours(): string[] {
  const lum = (c: string) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
    if (!m) return 1;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  // Vivid colours show on both white cards and dark tickets (white and pale ones vanish on a white card).
  return [...clubColours().filter((c) => lum(c) > 0.15 && lum(c) < 0.85), "#ffb400", "#22c55e", "#ff4d8d", "#3b82f6"];
}

export function buzz(ms = 12) {
  try {
    navigator.vibrate?.(ms);
  } catch {}
}

/** A quick ring of sparks from the centre of an element (a tapped button). */
export function burst(el: Element | null, colours = brightColours()) {
  if (!el || calm()) return;
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const n = 22;
  for (let i = 0; i < n; i++) {
    const s = document.createElement("span");
    s.className = "spark";
    const size = 8 + Math.random() * 6;
    Object.assign(s.style, { left: `${cx}px`, top: `${cy}px`, width: `${size}px`, height: `${size}px`, background: colours[i % colours.length] });
    document.body.appendChild(s);
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
    const d = 46 + Math.random() * 44;
    s.animate(
      [
        { transform: "translate(-50%,-50%) scale(1)", opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * d * 0.7}px), calc(-50% + ${Math.sin(a) * d * 0.7}px)) scale(1)`, opacity: 1, offset: 0.55 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) scale(.3)`, opacity: 0 },
      ],
      { duration: 700 + Math.random() * 250, easing: "cubic-bezier(.2,.7,.3,1)" },
    ).onfinish = () => s.remove();
  }
}

/** Full-screen confetti for big moments (a goal). Draws on a canvas for about 2.5 seconds, then tidies up. */
export function confetti(colours = [...clubColours(), ...brightColours(), "#ffffff"], ms = 2600) {
  if (typeof document === "undefined" || calm()) return;
  const c = document.createElement("canvas");
  c.className = "confetti";
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  c.width = innerWidth * dpr;
  c.height = innerHeight * dpr;
  document.body.appendChild(c);
  const g = c.getContext("2d")!;
  g.scale(dpr, dpr);
  const bits = Array.from({ length: Math.min(180, Math.round(innerWidth / 3)) }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * innerWidth * 0.3,
    y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 16,
    vy: -6 - Math.random() * 12,
    w: 6 + Math.random() * 7,
    h: 4 + Math.random() * 6,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.4,
    col: colours[Math.floor(Math.random() * colours.length)],
  }));
  const t0 = performance.now();
  const frame = (t: number) => {
    const age = t - t0;
    g.clearRect(0, 0, innerWidth, innerHeight);
    g.globalAlpha = Math.max(0, 1 - Math.max(0, age - ms * 0.6) / (ms * 0.4));
    for (const b of bits) {
      b.vy += 0.35;
      b.vx *= 0.99;
      b.x += b.vx;
      b.y += b.vy;
      b.r += b.vr;
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.r);
      g.fillStyle = b.col;
      g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
      g.restore();
    }
    if (age < ms) requestAnimationFrame(frame);
    else c.remove();
  };
  requestAnimationFrame(frame);
}

/* One stage for the big goal celebration, for the whole app. Any live score on the page can ask for it, even if
 * that score card is replaced a moment later; a request made before the stage is ready waits for it. */
type GoalAsk = { matchId: string; evId: string; payload: unknown };
const goalListeners = new Set<(g: GoalAsk) => void>();
const goalWaiting: GoalAsk[] = [];
export function askGoalCelebration(g: GoalAsk) {
  if (goalListeners.size) goalListeners.forEach((l) => l(g));
  else goalWaiting.push(g);
}
export function onGoalCelebration(fn: (g: GoalAsk) => void) {
  goalListeners.add(fn);
  goalWaiting.splice(0).forEach(fn);
  return () => {
    goalListeners.delete(fn);
  };
}
