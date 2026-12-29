import { onPointerChange, usingMouse } from "./pointer";

// field.ts can override the shared cursor through aimWith().

export type CursorState =
  "hidden" | "idle" | "text" | "target" | "disabled" | "open" | "drag" | "peek";

export interface Aim {
  state: CursorState;
  label?: string;
  // The control already has a native .shell-target highlight.
  framed?: boolean;
}

type Resolver = (el: Element | null) => Aim | null | undefined;

const POS_KEY = "cursor-pos";
const POS_MAX_AGE_MS = 10_000;
const TRAIL_LERP = 0.36;
const HEADING = ".prose :is(h3, h4, h5)[id], .prose a.heading-anchor";
const BUTTON_TYPES =
  "[type='button'], [type='submit'], [type='reset'], [type='checkbox'], [type='radio'], [type='range'], [type='color'], [type='file']";
const NON_TEXT_INPUT = `input:is(${BUTTON_TYPES})`;
const CONTROL = `a[href], button, [role='button'], [role='tab'], [role='slider'], summary, label[for], select, ${NON_TEXT_INPUT}, ${HEADING}`;
const DISABLED = ":disabled, [aria-disabled='true'], [aria-disabled='']";
const NATIVE_CURSOR = `input:not(${BUTTON_TYPES}), textarea, [contenteditable]:not([contenteditable='false']), iframe`;
const PROSE_TEXT =
  ".prose :is(p, li, blockquote, pre, code, dd, dt, figcaption, h1, h2), .display, .entry-sub, .ledger-title, .w-title, .profile-lead, .profile-bio";
const FRAMED = ".shell-top, .shell-dock";

const resolvers: Resolver[] = [];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let el: HTMLElement | null = null;
let trail: HTMLElement | null = null;
let hud: HTMLElement | null = null;
let label: HTMLElement | null = null;
let x = -1;
let y = -1;
let tx = -1;
let ty = -1;
let trailRaf = 0;
let vw = innerWidth;
let vh = innerHeight;
let inViewport = false;
let leftViewport = false;
let savedForSwap = false;
let labelWidth = 0;
let labelHeight = 28;

export function aimWith(fn: Resolver) {
  resolvers.push(fn);
  refreshCursor();
}

export function refreshCursor() {
  if (!el || !usingMouse() || !inViewport || x < 0) return;
  aim(document.elementFromPoint(x, y));
}

function syncNativeCursor() {
  const active =
    usingMouse() && inViewport && x >= 0 && !document.fullscreenElement;
  document.documentElement.classList.toggle("has-cursor", active);
}

function set({ state, label: text, framed = false }: Aim) {
  if (!el || !label) return;
  if (state !== "hidden" && (!usingMouse() || !inViewport)) return;
  if (el.dataset.state !== state) {
    el.dataset.state = state;
    if (trail) trail.dataset.state = state;
    if (hud) hud.dataset.state = state;
  }
  el.classList.toggle("is-framed", framed);
  trail?.classList.toggle("is-framed", framed);

  if (text === undefined || label.textContent === text) return;
  label.textContent = text;
  label.hidden = !text;
  labelWidth = text ? label.offsetWidth : 0;
  if (text) labelHeight = label.offsetHeight || 28;
  flip();
}

function flip() {
  hud?.classList.toggle("is-flip-x", x + labelWidth + 28 > vw);
  hud?.classList.toggle("is-flip-y", y + labelHeight + 30 > vh);
}

function nameOf(control: Element) {
  if (control.matches(HEADING)) return "#";
  const hint =
    (control as HTMLElement).dataset.cursorLabel ??
    control.getAttribute("title");
  if (hint) return hint;
  if (control.matches("a[href]")) return null;
  if (control.matches(`${NON_TEXT_INPUT}, [role='slider']`)) return "";
  const text = control.textContent?.replace(/\s+/g, " ").trim() ?? "";
  return control.getAttribute("aria-label") ?? (text.length <= 24 ? text : "");
}

function aim(target: Element | null) {
  set(claim(target) ?? pageAim(target));
}

function claim(target: Element | null) {
  for (const fn of resolvers) {
    const claimed = fn(target);
    if (claimed) return claimed;
  }
  return null;
}

function pageAim(target: Element | null): Aim {
  if (!target) return { state: "idle" };
  if (target.closest(NATIVE_CURSOR)) return { state: "hidden" };
  const control = target.closest(CONTROL);
  if (target.closest(FRAMED)) {
    if (target.closest(DISABLED)) return { state: "disabled", label: "" };
    if (!control) return { state: "idle" };
    return { state: "target", framed: !control.matches(".shell-logo") };
  }
  if (control) return controlAim(control);
  if (target.closest(PROSE_TEXT) && !target.closest("[data-field-stage]"))
    return { state: "text" };
  return { state: "idle" };
}

function controlAim(control: Element): Aim {
  const name = nameOf(control);
  if (control.matches(DISABLED))
    return { state: "disabled", label: name ?? "" };
  return namedAim(name);
}

function namedAim(name: string | null): Aim {
  if (name === null) return { state: "open", label: el!.dataset.openLabel };
  return name ? { state: "peek", label: name } : { state: "target" };
}

function stopTrail() {
  cancelAnimationFrame(trailRaf);
  trailRaf = 0;
}

function moveTrail() {
  trail!.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
}

function stepTrail() {
  trailRaf = 0;
  if (!trail || !inViewport || x < 0) return;
  const dx = x - tx;
  const dy = y - ty;
  const settled = Math.hypot(dx, dy) < 0.15;
  tx = settled ? x : tx + dx * TRAIL_LERP;
  ty = settled ? y : ty + dy * TRAIL_LERP;
  moveTrail();
  if (!settled) trailRaf = requestAnimationFrame(stepTrail);
}

function place(snap = false) {
  const transform = `translate3d(${x}px, ${y}px, 0)`;
  el!.style.transform = transform;
  if (hud) hud.style.transform = transform;
  if (trail && (snap || tx < 0 || reducedMotion.matches)) {
    stopTrail();
    tx = x;
    ty = y;
    if (x >= 0) moveTrail();
  } else if (trail && !trailRaf) {
    trailRaf = requestAnimationFrame(stepTrail);
  }
  flip();
}

function setDown(down: boolean) {
  el?.classList.toggle("is-down", down);
  trail?.classList.toggle("is-down", down);
}

function hide() {
  inViewport = false;
  stopTrail();
  tx = -1;
  ty = -1;
  setDown(false);
  set({ state: "hidden" });
  syncNativeCursor();
}

function init() {
  el = document.querySelector<HTMLElement>("[data-shell-cursor]");
  trail = document.querySelector<HTMLElement>("[data-shell-cursor-trail]");
  hud = document.querySelector<HTMLElement>("[data-shell-cursor-hud]");
  label = document.querySelector<HTMLElement>("[data-shell-cursor-label]");
  // Ignore field.ts detail probes.
  if (!el || window !== window.top) return;
  listen();
  restore();
}

function listen() {
  const capture = { capture: true, passive: true } as const;

  const follow = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    const entering = !inViewport;
    const moved = event.clientX !== x || event.clientY !== y;
    x = event.clientX;
    y = event.clientY;
    inViewport = true;
    leftViewport = false;
    savedForSwap = false;
    syncNativeCursor();
    if (entering || moved) place(entering);
    aim(
      event.target instanceof Element
        ? event.target
        : document.elementFromPoint(x, y),
    );
  };
  window.addEventListener("pointermove", follow, capture);

  // Re-aim after other pointer handlers update their state.
  const press = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    if (event.type !== "pointerdown") setDown(false);
    else if (event.button === 0) setDown(true);
    if (event.type !== "pointercancel") follow(event);
    requestAnimationFrame(refreshCursor);
  };
  for (const type of ["pointerdown", "pointerup", "pointercancel"] as const)
    window.addEventListener(type, press, capture);

  window.addEventListener("scroll", refreshCursor, { passive: true });
  window.addEventListener(
    "resize",
    () => {
      vw = innerWidth;
      vh = innerHeight;
      flip();
      refreshCursor();
    },
    { passive: true },
  );

  // Root mouseleave/pointerleave, not window pointerout, which fires
  // spuriously when elements are removed or pointer capture is released.
  const leave = (event: MouseEvent) => {
    if (event.buttons !== 0) return;
    const mouse =
      event instanceof PointerEvent
        ? event.pointerType === "mouse"
        : usingMouse();
    if (!mouse) return;
    leftViewport = true;
    hide();
  };
  document.addEventListener("mouseleave", leave);
  document.documentElement.addEventListener("pointerleave", leave);
  // Blur keeps the saved position: it also fires while the page tears down.
  window.addEventListener("blur", hide);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) hide();
  });
  document.addEventListener("fullscreenchange", () => {
    if (document.fullscreenElement) {
      set({ state: "hidden" });
      syncNativeCursor();
    } else {
      syncNativeCursor();
      refreshCursor();
    }
  });

  window.addEventListener("dragstart", (event) => {
    // A canceled dragstart (the field) fires no dragend to restore the cursor.
    if (event.defaultPrevented) return;
    setDown(false);
    set({ state: "hidden" });
  });
  window.addEventListener("dragend", () => {
    setDown(false);
    refreshCursor();
  });

  onPointerChange((mouse) => (mouse ? syncNativeCursor() : hide()));

  // A release outside the window reports off-screen coordinates.
  const onScreen = () => x >= 0 && y >= 0 && x <= vw && y <= vh;

  // pageswap saves first; the later pagehide must not overwrite it.
  const save = (fromSwap: boolean) => {
    if (savedForSwap && !fromSwap) return;
    savedForSwap ||= fromSwap;
    try {
      if (usingMouse() && !leftViewport && onScreen())
        sessionStorage.setItem(
          POS_KEY,
          JSON.stringify({ x, y, ts: Date.now() }),
        );
      else sessionStorage.removeItem(POS_KEY);
    } catch {
      return;
    }
  };
  window.addEventListener("pageswap", () => save(true));
  window.addEventListener("pagehide", () => save(false));

  window.addEventListener("pageshow", (event) => {
    savedForSwap = false;
    leftViewport = false;
    if (!event.persisted) return;
    hide();
    restore();
  });
}

function restore() {
  const pos = savedPos();
  const restoring = pos !== null && usingMouse();
  if (restoring) {
    x = pos.x;
    y = pos.y;
    inViewport = true;
  }
  syncNativeCursor();
  if (!restoring) return;
  place(true);
  aim(document.elementFromPoint(x, y));
}

function savedPos() {
  try {
    const raw = sessionStorage.getItem(POS_KEY);
    sessionStorage.removeItem(POS_KEY);
    const pos: Partial<Record<"x" | "y" | "ts", unknown>> | null = JSON.parse(
      raw ?? "null",
    );
    if (typeof pos?.x !== "number" || typeof pos.y !== "number") return null;
    if (typeof pos.ts === "number" && Date.now() - pos.ts > POS_MAX_AGE_MS)
      return null;
    return { x: pos.x, y: pos.y };
  } catch {
    return null;
  }
}

window.whenActive(init);
