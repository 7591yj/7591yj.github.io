import { abandon, navigate } from "./navigate";
import { prefetch } from "./prefetch";
import { onScreen } from "./motion/onScreen";
import { previewPosition } from "./motion/previewPosition";
import {
  cubicIn,
  cubicInOut,
  expoInOut,
  expoOut,
  quartIn,
  quartOut,
  quintInOut,
  timeline,
  type Timeline,
} from "./motion/timeline";
import { onPointerChange, usingMouse } from "./pointer";
import { aimWith, refreshCursor, type Aim } from "./cursor";
import { triggerHaptic } from "../haptics-instance";
import { TICK } from "../haptics";

type View = "field" | "list";

const CAM_KEY = "field-cam";
const VIEW_KEY = "field-view";

const TILT = 56;
const YAW = -38;
const OPEN = 3.2;
const DRAG_PER_LAYER = 90;
const ORBIT_RATIO = 1.5;
const DENSE_STEP = 24;
// Matches .stack-scene in Field.astro.
const PERSPECTIVE = 1800;
const CARD_TEXT = ".stack-card__title, .stack-card__summary";
const SCRAMBLE = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789/#*+<>";
const DEAL = {
  pace: 0.6,
  flatten: 0.44,
  at: 0.13,
  stagger: 0.022,
  fly: 0.46,
  land: 0.48,
};

const root = document.querySelector<HTMLElement>("[data-field]");
if (root) window.whenActive(() => initField(root));

function initField(root: HTMLElement) {
  const stage = root.querySelector<HTMLElement>("[data-field-stage]")!;
  const stack = root.querySelector<HTMLElement>("[data-stack]")!;
  const layers = [...root.querySelectorAll<HTMLAnchorElement>("[data-layer]")];
  const rows = [...root.querySelectorAll<HTMLElement>("[data-layer-row]")];
  const cards = [...root.querySelectorAll<HTMLElement>("[data-card]")];
  const scrub = root.querySelector<HTMLElement>("[data-stack-scrub]")!;
  const segments = [...scrub.querySelectorAll<HTMLElement>("[data-scrub]")];
  const info = root.querySelector<HTMLElement>("[data-stack-info]")!;
  const leader = root.querySelector<HTMLElement>("[data-stack-leader]")!;
  const leaderArm = leader.querySelector<HTMLElement>("[data-leader-arm]")!;
  const leaderTail = leader.querySelector<HTMLElement>("[data-leader-tail]")!;
  const leaderDot = leader.querySelector<HTMLElement>("[data-leader-dot]")!;
  const handles = layers.map((layer) =>
    layer.querySelectorAll(".layer-handle"),
  );
  const index = root.querySelector<HTMLElement>("[data-field-index]")!;
  const preview = root.querySelector<HTMLElement>("[data-field-preview]")!;
  const openLabel = root.dataset.openLabel!;
  const dragLabel = root.dataset.dragLabel!;
  const coords = document.querySelector<HTMLElement>("[data-field-coords]");

  const n = layers.length;
  const last = n - 1;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const clamp = (v: number, lo: number, hi: number) =>
    Math.min(hi, Math.max(lo, v));
  const smooth = (a: number, b: number, x: number) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  const cam = {
    pos: 0,
    yaw: YAW,
    tilt: TILT,
    flat: 0,
    lift: 0,
    ox: 0,
    oy: 0,
    zoom: 1,
  };
  let tPos = 0;
  let tYaw = YAW;
  const tTilt = TILT;
  let parallaxX = 0;
  let parallaxY = 0;
  const scatter = layers.map(() => 0);
  let live = false;
  const early = new AbortController();
  let leaving = false;
  let lifted = 0;
  let turn = 0;
  let swap: ReturnType<typeof deal> | undefined;
  const away = layers.map(() => 0);
  let frame = 0;
  let dirty = false;
  let clock = 0;
  let leaderStale = false;
  let layerPosition: number | undefined;

  const saved = readCam();
  if (saved) {
    cam.pos = tPos = Math.round(clamp(saved.pos, 0, last));
    cam.yaw = tYaw = saved.yaw;
  }

  let size = 0;
  let gap = 0;
  let originX = 0;
  let originY = 0;
  let narrow = false;

  function measure() {
    size = window.fitField();
    narrow = stage.clientWidth < 900;
    const { left, top } = getComputedStyle(stack);
    originX = parseFloat(left);
    originY = parseFloat(top);
    gap = size * 0.16;
    invalidateLayers();
  }

  let active = -1;
  let lastReadout = "";

  const uprightness = () => (1 - cam.flat) * (1 - (swap?.flat ?? 0));
  const spunYaw = (still: number) => cam.yaw + (turn - cam.yaw) * (1 - still);

  function render() {
    const still = uprightness();
    placeStack(still);
    if (cam.pos !== layerPosition) {
      for (let i = 0; i < n; i++) placeLayer(i, still);
      layerPosition = cam.pos;
    }

    const next = Math.round(clamp(tPos, 0, last));
    if (next !== active) setActive(next);

    swap?.draw();
    invalidateLeader();

    if (coords) showReadout(coords, still);
  }

  function placeStack(still: number) {
    const tilt = cam.tilt * still + parallaxY * still;
    const yaw = spunYaw(still) + parallaxX * still;
    const recenter =
      narrow && last ? size * 0.33 * (cam.pos / last - 0.5) * 2 : 0;
    const [cx, cy] = narrow ? narrowOffset(yaw, tilt, still) : [0, 0];
    const ox = cam.ox + cx;
    const oy = cam.oy + recenter * still + cy;
    stack.style.transform =
      `translate(${ox.toFixed(1)}px, ${oy.toFixed(1)}px) ` +
      `rotateX(${tilt.toFixed(3)}deg) rotateZ(${yaw.toFixed(3)}deg)`;
  }

  function narrowOffset(yaw: number, tilt: number, still: number) {
    const s = size * 0.08 * still;
    const yr = (yaw * Math.PI) / 180;
    const tr = (tilt * Math.PI) / 180;
    const f = PERSPECTIVE / (PERSPECTIVE - s * Math.sin(yr) * Math.sin(tr));
    return [-s * Math.cos(yr) * f, -s * Math.sin(yr) * Math.cos(tr) * f];
  }

  function placeLayer(i: number, still: number) {
    const d = cam.pos - i;
    const above = smooth(0.15, 0.85, d);
    const near = Math.max(0, 1 - Math.abs(d));
    const z = layerZ(i, d, above);

    let opacity = 1 - 0.78 * above;
    opacity *= 1 - clamp((-d - 2.5) / 2, 0, 0.6);
    opacity *= 1 - clamp((d - 1.5) / 2, 0, 0.8);
    opacity *= 1 - scatter[i];

    const slide = near * size * 0.08 * still;
    let scale = 0.94 + near * 0.06;
    if (i === lifted) scale *= cam.zoom;

    const el = layers[i];
    el.style.transform =
      `translate3d(${slide.toFixed(1)}px, 0, ${z.toFixed(1)}px) ` +
      `scale(${scale.toFixed(4)})`;
    el.style.opacity = opacity.toFixed(3);
    const absent = tPos - i > 0.5 || scatter[i] > 0.5 || away[i] > 0.1;
    el.style.pointerEvents = absent ? "none" : "";
  }

  function layerZ(i: number, d: number, above: number) {
    let z = d * gap + gap * OPEN * above;
    z += scatter[i] * (d > 0 ? 1 : -1) * 900;
    if (i === lifted) z += cam.lift * size * 0.7;
    return z;
  }

  function showReadout(coords: HTMLElement, still: number) {
    const deg = Math.round(((spunYaw(still) % 360) + 360) % 360);
    const text = `L${pad(active + 1)}/${pad(n)} · ${String(deg).padStart(3, "0")}°`;
    if (text !== lastReadout) coords.textContent = lastReadout = text;
  }

  function setActive(next: number) {
    const prev = active;
    active = next;
    layers.forEach((el, i) => el.classList.toggle("is-active", i === next));
    rows.forEach((el, i) => el.classList.toggle("is-active", i === next));
    cards.forEach((el, i) => el.classList.toggle("is-active", i === next));
    segments.forEach((el, i) => el.classList.toggle("is-active", i === next));
    if (prev !== -1 && !reduced) {
      const title = cards[next].querySelector<HTMLElement>("[data-scramble]");
      if (title) scramble(title);
    }
  }

  function drawLeader() {
    const show = !narrow && !leaving && !swap && live && uprightness() > 0.95;
    leader.classList.toggle("is-visible", show);
    if (!show) return;
    const [sx, sy] = handlePoint();
    const card = cards[active].getBoundingClientRect();
    const ex = card.left - 16;
    const ey = card.top + 8;
    const knee = Math.min(ex - 8, Math.max(ex - 40, sx + 16));
    const dx = knee - sx;
    const dy = ey - sy;
    leaderArm.style.transform =
      `translate(${sx}px, ${sy - 0.5}px) rotate(${Math.atan2(dy, dx)}rad) ` +
      `scaleX(${Math.hypot(dx, dy)})`;
    leaderTail.style.transform = `translate(${knee}px, ${ey - 0.5}px) scaleX(${ex - knee})`;
    leaderDot.style.transform = `translate(${sx}px, ${sy}px)`;
  }

  function handlePoint() {
    let sx = -Infinity;
    let sy = 0;
    for (const h of handles[active]) {
      const r = h.getBoundingClientRect();
      if (r.left + r.width / 2 > sx) {
        sx = r.left + r.width / 2;
        sy = r.top + r.height / 2;
      }
    }
    return [sx, sy];
  }

  const scrambles = new WeakMap<HTMLElement, number>();
  function scramble(el: HTMLElement) {
    const text = el.dataset.scramble ?? "";
    cancelAnimationFrame(scrambles.get(el) ?? 0);
    const cells = [...text].map((char) => {
      if (char === " ") return char;
      const cell = document.createElement("span");
      cell.className = "stack-card__noise";
      cell.textContent = char;
      return cell;
    });
    let revealed = 0;
    const t0 = performance.now();
    const dur = 420;
    const step = (now: number) => {
      const fixed = Math.floor((Math.max(0, now - t0) / dur) * cells.length);
      if (fixed >= cells.length) {
        el.textContent = text;
        scrambles.delete(el);
        return;
      }
      for (let i = revealed; i < cells.length; i++) {
        const cell = cells[i];
        if (typeof cell === "string") continue;
        if (i < fixed) cell.className = "";
        else
          cell.dataset.glyph =
            SCRAMBLE[Math.floor(Math.random() * SCRAMBLE.length)];
      }
      revealed = fixed;
      scrambles.set(el, requestAnimationFrame(step));
    };
    step(t0);
    el.replaceChildren(...cells);
  }

  let dragging = false;
  let dragSlop = 10;
  let startX = 0;
  let startY = 0;
  let moved = false;
  let free = true;
  let axis: "x" | "y" | null = null;
  let lastX = 0;
  let lastY = 0;
  let vx = 0;
  let vy = 0;
  let suppressClick = false;

  const locked = () => leaving || root.dataset.view !== "field";

  function goTo(i: number) {
    tPos = clamp(i, 0, last);
    if (reduced) cam.pos = tPos;
    invalidate();
  }

  function orbit(deg: number) {
    tYaw += deg;
    if (reduced) cam.yaw = tYaw;
    invalidate();
  }

  stage.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || locked()) return;
    dragging = true;
    moved = false;
    startX = lastX = event.clientX;
    startY = lastY = event.clientY;
    free = event.pointerType === "mouse";
    dragSlop = free ? 10 : 16;
    axis = null;
    vx = vy = 0;
    root.classList.add("is-dragging");
    setHot(null);
    invalidate();
  });

  window.addEventListener("pointermove", (event) => {
    if (dragging) drag(event);
    else lean(event);
  });

  function lean(event: PointerEvent) {
    if (reduced || !usingMouse() || locked()) return;
    parallaxX = (event.clientX / innerWidth - 0.5) * 6;
    parallaxY = (event.clientY / innerHeight - 0.5) * -4;
    invalidate();
  }

  function drag(event: PointerEvent) {
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    if (!moved) detectDrag(event);
    if (!moved) return;
    vx = axis === "y" ? 0 : free ? dx : -dx;
    vy = axis === "x" ? 0 : dy;
    orbit(vx * 0.3);
    tPos = clamp(tPos - vy / DRAG_PER_LAYER, -0.35, last + 0.35);
  }

  function detectDrag(event: PointerEvent) {
    const ox = event.clientX - startX;
    const oy = event.clientY - startY;
    if (Math.hypot(ox, oy) <= dragSlop) return;
    moved = true;
    if (!free) axis = Math.abs(ox) > Math.abs(oy) * ORBIT_RATIO ? "x" : "y";
    refreshCursor();
  }

  const release = () => {
    if (!dragging) return;
    dragging = false;
    root.classList.remove("is-dragging");
    if (moved) suppressClick = true;
    if (!reduced) orbit(vx * 4);
    goTo(Math.round(tPos - (reduced ? 0 : vy / 18)));
    refreshCursor();
  };
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
  // A previous drag must not swallow the next tap.
  window.addEventListener("pointerdown", () => (suppressClick = false), true);

  stage.addEventListener(
    "click",
    (event) => {
      if ((suppressClick && event.detail > 0) || locked()) {
        suppressClick = false;
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const target = event.target as Element;
      const row = target.closest<HTMLElement>("[data-layer-row]");
      if (row) {
        return goTo(Number(row.dataset.layerRow));
      }
      const card = target.closest("[data-card]");
      if (card && slid) {
        slid = false;
        event.preventDefault();
        return;
      }
      const layer = target.closest<HTMLAnchorElement>("[data-layer]");
      if (!layer && !card) return;
      if (card && Number(getComputedStyle(info).opacity) < 0.5) return;
      if (layer && modified(event)) return;
      event.preventDefault();
      const pointed = layer && event.detail > 0 && usingMouse();
      const i = pointed ? Number(layer.dataset.layer) : active;
      if (i === active) dive(i);
      else goTo(i);
    },
    true,
  );
  stage.addEventListener("dragstart", (event) => event.preventDefault());

  const dense = scrub.classList.contains("is-dense");
  let scrubId = -1;
  let scrubY = 0;
  let scrubFrom = 0;
  let scrubbed = false;
  function jump(i: number) {
    i = clamp(i, 0, last);
    if (i === Math.round(tPos)) return;
    goTo(i);
    triggerHaptic(TICK);
  }
  function scrubTo(y: number) {
    const box = scrub.getBoundingClientRect();
    jump(Math.floor(((y - box.top) / box.height) * n));
  }
  scrub.addEventListener("pointerdown", (event) => {
    event.stopPropagation();
    if (event.button !== 0 || locked() || scrubId !== -1) return;
    scrubId = event.pointerId;
    scrubY = event.clientY;
    scrubFrom = Math.round(tPos);
    scrubbed = false;
    scrub.setPointerCapture(scrubId);
    scrub.classList.add("is-scrubbing");
    if (!dense) scrubTo(event.clientY);
  });
  scrub.addEventListener("pointermove", (event) => {
    if (event.pointerId !== scrubId || locked()) return;
    if (!dense) return scrubTo(event.clientY);
    const dy = event.clientY - scrubY;
    if (!scrubbed && Math.abs(dy) <= 8) return;
    scrubbed = true;
    jump(scrubFrom + Math.round(dy / DENSE_STEP));
  });
  const endScrub = (event: PointerEvent) => {
    if (event.pointerId !== scrubId) return;
    if (dense && !scrubbed && event.type === "pointerup" && !locked())
      scrubTo(event.clientY);
    scrubId = -1;
    scrub.classList.remove("is-scrubbing");
  };
  scrub.addEventListener("pointerup", endScrub);
  scrub.addEventListener("pointercancel", endScrub);
  scrub.addEventListener("lostpointercapture", endScrub);

  let slideId = -1;
  let slideX = 0;
  let slideY = 0;
  let slideFrom = 0;
  let slideAxis: "x" | "y" | null = null;
  let slid = false;
  info.addEventListener("pointerdown", (event) => {
    event.stopPropagation();
    if (event.button !== 0 || locked() || slideId !== -1) return;
    slideId = event.pointerId;
    slideX = event.clientX;
    slideY = event.clientY;
    slideFrom = Math.round(tPos);
    slideAxis = null;
    slid = false;
  });
  info.addEventListener("pointermove", (event) => {
    if (event.pointerId !== slideId || locked()) return;
    const ox = event.clientX - slideX;
    const oy = event.clientY - slideY;
    if (!slideAxis) {
      if (Math.hypot(ox, oy) <= 16) return;
      slideAxis = Math.abs(ox) > Math.abs(oy) ? "x" : "y";
      slid = true;
      if (slideAxis === "x") {
        info.setPointerCapture(slideId);
        scrub.classList.add("is-scrubbing");
      }
    }
    if (slideAxis !== "x") return;
    const step = Math.max(info.getBoundingClientRect().width / n, 24);
    jump(slideFrom + Math.round(ox / step));
  });
  const endSlide = (event: PointerEvent) => {
    if (event.pointerId !== slideId) return;
    slideId = -1;
    scrub.classList.remove("is-scrubbing");
  };
  info.addEventListener("pointerup", endSlide);
  info.addEventListener("pointercancel", endSlide);
  info.addEventListener("lostpointercapture", endSlide);

  let wheelAcc = 0;
  let wheelTimer = 0;
  stage.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      if (locked()) return;
      const scale = event.deltaMode === 1 ? 32 : 1;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        orbit(-event.deltaX * scale * 0.2);
        return;
      }
      wheelAcc += event.deltaY * scale;
      clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(() => (wheelAcc = 0), 160);
      if (Math.abs(wheelAcc) >= 60) {
        goTo(Math.round(tPos) + Math.sign(wheelAcc));
        wheelAcc = 0;
      }
    },
    { passive: false },
  );

  window.addEventListener("keydown", (event) => {
    if (locked() || event.defaultPrevented || modified(event)) return;
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest(
        "input, textarea, select, [contenteditable], [data-lang-switch]",
      )
    )
      return;
    if (event.key === "Enter" && !event.repeat && target === document.body)
      return dive(active);
    const move = {
      ArrowUp: () => goTo(Math.round(tPos) - 1),
      ArrowDown: () => goTo(Math.round(tPos) + 1),
      ArrowLeft: () => orbit(-30),
      ArrowRight: () => orbit(30),
    }[event.key];
    if (!move) return;
    event.preventDefault();
    land();
    move();
  });

  let hot: HTMLElement | null = null;
  function setHot(next: HTMLElement | null) {
    if (next === hot) return;
    hot?.classList.remove("is-hot");
    hot = next;
    hot?.classList.add("is-hot");
  }

  stage.addEventListener("pointerover", (event) => {
    if (dragging || locked() || event.pointerType !== "mouse") return;
    const layer = (event.target as Element).closest<HTMLElement>(
      "[data-layer]",
    );
    setHot(layer && !layer.classList.contains("is-active") ? layer : null);
  });
  stage.addEventListener("pointerleave", () => {
    setHot(null);
    parallaxX = parallaxY = 0;
    invalidate();
  });

  const opened: Aim = { state: "open", label: openLabel };

  // cursor.ts asks the field for its cursor state first.
  aimWith((el) => {
    if (dragging && moved) return { state: "drag", label: dragLabel };
    if (leaving) return { state: "idle" };
    return el ? elementAim(el) : null;
  });

  function elementAim(el: Element): Aim | null {
    if (el.closest("[data-field-index] li a")) return opened;
    if (!el.closest("[data-field-stage]")) return null;
    return stageAim(el);
  }

  function stageAim(el: Element): Aim {
    if (el.closest("[data-card].is-active")) return opened;
    if (el.closest("[data-stack-scrub]")) return { state: "target" };
    const layer = el.closest<HTMLElement>("[data-layer]");
    return layer ? layerAim(layer) : { state: "idle" };
  }

  function layerAim(layer: HTMLElement): Aim {
    if (layer.classList.contains("is-active")) return opened;
    const tag = layer.querySelector(".layer-tag")?.textContent ?? "";
    return { state: "peek", label: tag.replace(/\s+/g, " ").trim() };
  }

  function dive(i: number) {
    const layer = layers[i];
    if (!layer || locked()) return;
    abandon();
    land();
    returnFlight?.kill();
    returnFlight = undefined;
    leaving = true;
    lifted = i;
    diveStarted = performance.now();
    index.inert = true;
    tPos = i;
    invalidateLeader();
    setHot(null);
    refreshCursor();
    aimTurn();
    writeCam(i, tYaw);
    window.addEventListener("pointerdown", cancelProject, true);
    window.addEventListener("click", cancelProject, true);
    window.addEventListener("keydown", cancelProject, true);
    const hero = reduced ? null : mountHero(i);
    if (!hero) return openProject(layer.href);
    diveFrame = hero.frame;
    prefetch(layer.href);

    root.classList.add("is-leaving");
    document.documentElement.classList.add("field-leaving");
    const plate = hero.plate.getBoundingClientRect();
    const goal = {
      ox: plate.x + plate.width / 2 - originX,
      oy: plate.y + plate.height / 2 - originY,
      zoom: plate.width / (size * 0.62),
    };
    const photo = layer.querySelector<HTMLElement>(".tile-plate img");

    const tl = timeline(drawLayers, () => {
      diveFlight = undefined;
      const tile = layer.querySelector<HTMLElement>(".tile-plate")!;
      const landed = tile.getBoundingClientRect();
      const target = hero.plate.getBoundingClientRect();
      const ready =
        document.fonts.status === "loaded" &&
        Math.abs(landed.x - target.x) < 1 &&
        Math.abs(landed.y - target.y) < 1 &&
        Math.abs(landed.width - target.width) < 1;
      if (!ready) tile.style.viewTransitionName = "hero-plate";
      saveSession("arrive", ready ? "exact" : "dive");
      openProject(layer.href);
    });
    diveFlight = tl;
    tl.to(cam, { pos: i }, { duration: 0.3 });
    scatter.forEach((from, j) => {
      const to = +(j !== i);
      tl.add((p) => (scatter[j] = from + (to - from) * p), {
        at: Math.abs(j - i) * 0.03,
        duration: 0.52,
        ease: quartIn,
      });
    });
    tl.to(cam, { lift: 1 }, { duration: 0.33, ease: quartOut })
      .to(cam, { flat: 1 }, { duration: 0.76, ease: cubicInOut })
      .to(cam, { lift: 0 }, { at: 0.18, duration: 0.68, ease: quintInOut })
      .to(cam, goal, { at: 0.18, duration: 0.68, ease: quintInOut });
    if (photo) {
      const radius = parseFloat(getComputedStyle(photo).borderTopLeftRadius);
      tl.add(
        (p) =>
          (photo.style.borderRadius = `${radius + (6 / goal.zoom - radius) * p}px`),
        { at: 0.18, duration: 0.68, ease: expoOut },
      );
    }
    for (const el of cards[i].querySelectorAll<HTMLElement>(CARD_TEXT)) {
      const from = Number(getComputedStyle(el).opacity);
      tl.add((p) => pose(el, from * (1 - p), -24 * (1 - from * (1 - p)), 0), {
        duration: 0.26,
        ease: cubicIn,
      });
    }
    hero.text.forEach((el, k) => {
      pose(el, 0, 0, 16);
      tl.add((p) => pose(el, p, 0, 16 * (1 - p)), {
        at: 0.5 + k * 0.04,
        duration: 0.32,
        ease: quartOut,
      });
    });
  }

  let diveFlight: Timeline | undefined;
  let returnFlight: Timeline | undefined;
  let diveFrame: HTMLElement | undefined;
  let diveStarted = 0;

  function cancelProject(event: MouseEvent | KeyboardEvent) {
    if (event instanceof KeyboardEvent) {
      if (event.key !== "Escape" || event.repeat) return;
      event.preventDefault();
    } else {
      if (event.button !== 0) return;
      const target = event.target instanceof Element ? event.target : null;
      const inside = stage.contains(target);
      if (event.type === "click" && (inside || !target?.closest("a, button")))
        return;
      if (inside) {
        if (performance.now() - diveStarted < 500) return;
        event.stopPropagation();
        suppressClick = true;
      }
    }
    abandon();
    restoreField();
  }

  function openProject(href: string) {
    navigate(href, restoreField);
  }

  function clearDive() {
    window.removeEventListener("pointerdown", cancelProject, true);
    window.removeEventListener("click", cancelProject, true);
    window.removeEventListener("keydown", cancelProject, true);
    diveFlight?.kill();
    diveFlight = undefined;
    diveFrame?.remove();
    diveFrame = undefined;
  }

  function restoreField() {
    if (!leaving) return;
    clearDive();
    leaving = false;
    index.inert = false;
    if (stage.contains(document.activeElement))
      (document.activeElement as HTMLElement).blur();
    root.classList.remove("is-leaving");
    document.documentElement.classList.remove("field-leaving");
    for (const el of root.querySelectorAll<HTMLElement>(".tile-plate"))
      el.style.viewTransitionName = "";
    for (const el of root.querySelectorAll<HTMLElement>(".tile-plate img"))
      el.style.borderRadius = "";
    saveSession("arrive", null);
    if (cam.flat === 1) turn = 0;
    invalidateLayers();
    refreshCursor();
    unpose(root.querySelectorAll<HTMLElement>(CARD_TEXT));
    if (reduced) return;
    const from = [...scatter];
    const back = { duration: 0.9, ease: expoOut };
    returnFlight = timeline(drawLayers, () => (returnFlight = undefined))
      .add((p) => from.forEach((v, j) => (scatter[j] = v * (1 - p))), back)
      .to(cam, { flat: 0, lift: 0, ox: 0, oy: 0, zoom: 1 }, back);
  }

  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    if (root.dataset.view === "field") measure();
    restoreField();
  });

  window.addEventListener("pagehide", () => {
    if (swap) settle();
    stop();
    clearDive();
    if (!leaving) writeCam(tPos, tYaw);
  });

  function schedule() {
    if (!frame && (swap || root.dataset.view === "field"))
      frame = requestAnimationFrame(tick);
  }

  function invalidate() {
    dirty = true;
    schedule();
  }

  function invalidateLayers() {
    layerPosition = undefined;
    invalidate();
  }

  function invalidateLeader() {
    leaderStale = true;
    schedule();
  }

  function approach(
    value: number,
    target: number,
    ease: number,
    threshold: number,
    elapsed: number,
  ) {
    const delta = target - value;
    return reduced || Math.abs(delta) <= threshold
      ? target
      : target - delta * (1 - ease) ** (elapsed * 60);
  }

  function tick() {
    frame = 0;
    if (leaderStale) {
      leaderStale = false;
      drawLeader();
    }
    if (!dirty) return;
    dirty = false;
    const now = performance.now();
    const gone = clock ? (now - clock) / 1000 : 1 / 60;
    const elapsed = gone > 0.5 ? 0.033 : gone;

    if (!leaving) {
      const tiltGoal = dragging && !reduced ? tTilt - 6 : tTilt;
      cam.pos = approach(cam.pos, tPos, 0.1, 0.0005, elapsed);
      cam.yaw = approach(cam.yaw, tYaw, 0.1, 0.01, elapsed);
      cam.tilt = approach(cam.tilt, tiltGoal, 0.08, 0.01, elapsed);
      dirty = cam.pos !== tPos || cam.yaw !== tYaw || cam.tilt !== tiltGoal;
    }
    if (swap?.advance(elapsed)) dirty = true;
    else if (swap) settle();

    render();
    clock = dirty ? now : 0;
    if (dirty) schedule();
  }

  function drawLayers() {
    cancelAnimationFrame(frame);
    layerPosition = undefined;
    dirty = true;
    tick();
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = clock = 0;
    dirty = leaderStale = false;
  }

  info.addEventListener("transitionend", (event) => {
    if (event.propertyName === "transform") invalidateLeader();
  });

  // The entrance is CSS; input on the field cuts it short.
  function intro() {
    const opts = { capture: true, signal: early.signal };
    root.addEventListener("pointerdown", land, opts);
    root.addEventListener("wheel", land, opts);
    void onScreen()
      .then(() =>
        Promise.allSettled(
          [stack, ...layers]
            .flatMap((el) => el.getAnimations())
            .map((animation) => animation.finished),
        ),
      )
      .then(land);
  }

  function land() {
    if (live) return;
    live = true;
    early.abort();
    root.classList.add("is-live");
    render();
  }

  function setView(view: View, persist = true) {
    root.dataset.view = view;
    stage.inert = view === "list";
    document.documentElement.classList.toggle("shell-fixed", view === "field");
    pressView(view);
    if (persist) saveSession(VIEW_KEY, view);
    if (view === "field") {
      measure();
    } else {
      setHot(null);
      if (!root.classList.contains("is-swapping")) {
        stop();
        if (live || !index.contains(document.activeElement))
          window.scrollTo(0, 0);
      }
    }
    refreshCursor();
  }

  document.addEventListener("click", (event) => {
    const btn = (event.target as Element).closest<HTMLElement>(
      "[data-view-btn]",
    );
    if (btn) switchView(btn.dataset.viewBtn as View);
  });

  index.addEventListener("focusin", (event) => {
    const link = event.target;
    if (!(link instanceof HTMLAnchorElement) || leaving) return;
    if (root.dataset.view !== "list") {
      abandon();
      land();
      setView("list", false);
    }
    if (!link.matches(":focus-visible")) return;
    if (swap) settle();
    const box = link.getBoundingClientRect();
    const top =
      document.querySelector(".shell-top")?.getBoundingClientRect().bottom ?? 0;
    const bottom =
      document.querySelector(".shell-dock")?.getBoundingClientRect().top ??
      innerHeight;
    if (box.top < top || box.bottom > bottom)
      link.scrollIntoView({ block: "center", behavior: "instant" });
  });

  function pressView(view: View) {
    for (const btn of document.querySelectorAll<HTMLElement>("[data-view-btn]"))
      btn.setAttribute("aria-pressed", String(btn.dataset.viewBtn === view));
  }

  const wrap = (deg: number) => (((deg % 360) + 540) % 360) - 180;

  function aimTurn() {
    if (uprightness() < 1) return;
    const yaw = wrap(cam.yaw);
    tYaw += yaw - cam.yaw;
    cam.yaw = yaw;
    turn = fullTurn(yaw);
  }

  function switchView(view: View) {
    if (view === root.dataset.view) return;
    abandon();
    land();
    restoreField();
    dragging = false;
    root.classList.remove("is-dragging");
    scrubId = slideId = -1;
    scrub.classList.remove("is-scrubbing");
    wheelAcc = 0;
    preview.classList.remove("is-visible");
    tPos = Math.round(clamp(tPos, 0, last));
    if (reduced) return setView(view);
    aimTurn();
    root.classList.add("is-swapping");
    index.inert = view === "field";
    setView(view);
    swap ??= deal(view === "field");
    swap.measure();
    drawLayers();
  }

  function settle() {
    swap?.clear();
    swap = undefined;
    away.fill(0);
    root.classList.remove("is-swapping");
    index.inert = leaving;
    if (root.dataset.view === "list") {
      returnFlight?.finish();
      stop();
    } else {
      window.scrollTo(0, 0);
      invalidateLayers();
    }
    refreshCursor();
  }

  function deal(dealt: boolean) {
    const chrome = [
      ...index.querySelectorAll<HTMLElement>(
        ".field-index__count, .field-index__year h2",
      ),
    ];
    const end = DEAL.at + DEAL.stagger * last + DEAL.land;
    let time = dealt ? end : 0;
    let rate = 0;
    const span = (at: number, duration: number) =>
      clamp((time - at) / duration, 0, 1);

    const tiles = [...index.querySelectorAll<HTMLElement>("li[data-row]")].map(
      (row, k) => {
        const i = Number(row.dataset.row);
        const link = row.querySelector<HTMLElement>("a")!;
        const ghost = document.createElement("div");
        ghost.className = "field-ghost";
        const rim = document.createElement("div");
        rim.className = "field-ghost__rim";
        const surface = document.createElement("div");
        surface.className = "field-ghost__surface";
        const face = layers[i]
          .querySelector<HTMLElement>(".layer-face")!
          .cloneNode(true) as HTMLElement;
        ghost.append(rim, surface, face);
        settleLoading(ghost);
        const box = { x: 0, y: 0, width: 0, height: 0 };

        const measure = () => {
          const { left, top, width, height } = row.getBoundingClientRect();
          box.x = left + width / 2;
          box.y = top + height / 2 + scrollY;
          box.width = width;
          box.height = height;
          ghost.style.width = ghost.style.height = `${size}px`;
          ghost.style.margin = `${size / -2}px`;
        };

        const draw = () => {
          const at = DEAL.at + k * DEAL.stagger;
          const flown = span(at, DEAL.fly);
          const across = expoInOut(flown);
          const down = quintInOut(flown);
          const sway = Math.sin(Math.PI * flown) ** 2;
          const shown = span(at + 0.28, 0.18);
          const width = mix(size, box.width, across);
          const height = mix(size, box.height, down);
          const paint = (node: HTMLElement, inset: number) => {
            const sx = Math.max(0, width - 2 * inset) / size;
            const sy = Math.max(0, height - 2 * inset) / size;
            const r = mix(8, 2, across) - inset;
            node.style.transform = `scale(${sx}, ${sy})`;
            if (sx && sy) node.style.borderRadius = `${r / sx}px / ${r / sy}px`;
          };
          away[i] = across;
          ghost.classList.toggle("is-active", i === active);
          ghost.style.transform =
            `${flightMatrix(layers[i], box.x, box.y - scrollY, across, down)} ` +
            `rotate(${(k % 2 ? 1 : -1) * (5 + (i % 3) * 2) * sway}deg)`;
          ghost.style.opacity = String(
            mix(Number(layers[i].style.opacity), 1, span(at, 0.15)) *
              (1 - span(at + 0.32, 0.16)),
          );
          paint(rim, 0);
          paint(surface, i === active ? 1.5 : 1);
          face.style.transform = `scale(${Math.min(width, height) / size})`;
          face.style.opacity = String(1 - span(at, 0.25));
          pose(link, shown, -16 * (1 - shown), 0);
          link.style.pointerEvents = shown < 0.5 ? "none" : "";
        };

        return { i, link, ghost, measure, draw };
      },
    );
    for (const { ghost } of [...tiles].sort((a, b) => b.i - a.i))
      root.append(ghost);

    return {
      get flat() {
        return cubicInOut(span(0, DEAL.flatten));
      },
      advance(elapsed: number) {
        const goal =
          (root.dataset.view === "list" ? 1 : -1) * (leaving ? 3 : 1);
        rate += clamp(goal - rate, -20 * elapsed, 20 * elapsed);
        time = clamp(time + rate * elapsed * DEAL.pace, 0, end);
        layerPosition = undefined;
        return time !== (goal > 0 ? end : 0);
      },
      measure: () => tiles.forEach((tile) => tile.measure()),
      draw() {
        index.classList.toggle(
          "is-dealing",
          root.dataset.view === "field" || time < 0.2,
        );
        chrome.forEach(
          (el, k) => (el.style.opacity = String(span(0.32 + k * 0.03, 0.2))),
        );
        for (const tile of tiles) tile.draw();
      },
      clear() {
        index.classList.remove("is-dealing");
        const links = tiles.map(({ link }) => link);
        for (const link of links) link.style.pointerEvents = "";
        unpose([...links, ...chrome]);
        for (const { ghost } of tiles) ghost.remove();
      },
    };
  }

  function flightMatrix(
    layer: HTMLElement,
    x: number,
    y: number,
    across: number,
    down: number,
  ) {
    const m = new DOMMatrix(
      `translate(${originX}px, ${originY}px) perspective(${PERSPECTIVE}px) ` +
        `${stack.style.transform} ${layer.style.transform}`,
    );
    const from = (value: number) => value / m.m44;
    return `matrix3d(${[
      mix(from(m.m11), 1, across),
      mix(from(m.m12), 0, down),
      0,
      mix(from(m.m14), 0, across),
      mix(from(m.m21), 0, across),
      mix(from(m.m22), 1, down),
      0,
      mix(from(m.m24), 0, across),
      0,
      0,
      1,
      0,
      mix(from(m.m41), x, across),
      mix(from(m.m42), y, down),
      0,
      1,
    ].join(", ")})`;
  }

  onPointerChange((mouse) => {
    if (mouse) return;
    setHot(null);
    preview.classList.remove("is-visible");
    parallaxX = parallaxY = 0;
    invalidate();
  });

  const previews = new Map<HTMLElement, Node>();
  const place = previewPosition(preview, 96, 100);
  const movePreview = (event: PointerEvent) => {
    const { x, y } = place(event.clientX, event.clientY);
    preview.style.translate = `${x}px ${y}px`;
  };
  index.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "mouse" || root.dataset.view !== "list") return;
    const row = (event.target as Element)
      .closest("a")
      ?.closest<HTMLElement>("li[data-row]");
    if (!row) return;
    let copy = previews.get(row);
    if (!copy) {
      const plate =
        layers[Number(row.dataset.row)]?.querySelector(".tile-plate");
      if (!plate) return;
      copy = plate.cloneNode(true);
      previews.set(row, copy);
    }
    if (preview.firstChild !== copy) {
      preview.replaceChildren(copy);
      settleLoading(preview);
    }
    if (getComputedStyle(preview).opacity === "0") {
      preview.style.transitionProperty = "opacity, scale";
      movePreview(event);
      void preview.offsetWidth;
      preview.style.transitionProperty = "";
    }
    preview.classList.add("is-visible");
  });
  index.addEventListener("pointerout", (event) => {
    const next = event.relatedTarget as Element | null;
    if (!next?.closest?.("li[data-row]"))
      preview.classList.remove("is-visible");
  });
  index.addEventListener("pointermove", (event) => {
    if (
      event.pointerType !== "mouse" ||
      !preview.classList.contains("is-visible")
    )
      return;
    movePreview(event);
  });

  window.addEventListener("resize", () => {
    if (!swap && root.dataset.view !== "field") return;
    measure();
    swap?.measure();
  });

  new ResizeObserver(() => {
    if (root.dataset.view !== "field") return;
    if (narrow) measure();
    else invalidateLeader();
  }).observe(info);

  const savedView = root.dataset.view;
  setView(savedView === "list" ? "list" : "field", false);
  if (root.dataset.view === "field") intro();
  else land();
  requestAnimationFrame(() => root.classList.add("is-ready"));
}

declare global {
  interface Window {
    fitField: () => number;
  }
}

function mountHero(index: number) {
  const template = document.querySelector<HTMLTemplateElement>(
    `template[data-project-hero="${index}"]`,
  );
  if (!template) return null;
  const frame = document.createElement("div");
  frame.inert = true;
  frame.style.cssText =
    "position:fixed;inset:0;visibility:hidden;overflow:hidden scroll;pointer-events:none";
  frame.append(template.content.cloneNode(true));
  const plate = frame.querySelector<HTMLElement>(".entry-plate");
  const text = frame.querySelectorAll<HTMLElement>(".entry-title, .entry-sub");
  if (!plate || !text.length) return null;
  for (const el of frame.querySelectorAll("[data-reveal]"))
    el.removeAttribute("data-reveal");
  for (const el of text) el.style.visibility = "visible";
  plate.style.viewTransitionName = "none";
  document.body.append(frame);
  return { frame, plate, text };
}

function saveSession(key: string, value: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    return;
  }
}

function parseStored(read: () => string | null) {
  try {
    return JSON.parse(read() ?? "null");
  } catch {
    return null;
  }
}

function pose(el: HTMLElement, opacity: number, x: number, y: number) {
  el.style.opacity = String(opacity);
  el.style.transform = x || y ? `translate3d(${x}px, ${y}px, 0)` : "";
}

function unpose(els: Iterable<HTMLElement>) {
  for (const el of els) el.style.opacity = el.style.transform = "";
}

function mix(from: number, to: number, p: number) {
  return from + (to - from) * p;
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function readCam(): { pos: number; yaw: number } | null {
  const cam = parseStored(() => sessionStorage.getItem(CAM_KEY));
  return typeof cam?.pos === "number" && typeof cam.yaw === "number"
    ? cam
    : null;
}

function writeCam(pos: number, yaw: number) {
  saveSession(CAM_KEY, JSON.stringify({ pos, yaw }));
}

// Copies of a plate don't get the inline script's cleanup.
function settleLoading(scope: Element) {
  for (const plate of scope.querySelectorAll(".tile-plate.is-loading")) {
    const done = () => plate.classList.remove("is-loading");
    plate.querySelector("img")?.decode().then(done, done);
  }
}

function fullTurn(deg: number) {
  return deg >= 0 ? 360 : -360;
}

function modified(event: MouseEvent | KeyboardEvent) {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
}
