import { previewPosition } from "./motion/previewPosition";
import { onPointerChange } from "./pointer";

const list = document.querySelector<HTMLElement>("[data-writing-list]");
const preview = document.querySelector<HTMLElement>("[data-writing-preview]");

if (list && preview) {
  const plates = new Map<string, HTMLTemplateElement>();
  for (const tpl of document.querySelectorAll<HTMLTemplateElement>(
    "template[data-plate-tpl]",
  ))
    plates.set(tpl.dataset.plateTpl!, tpl);

  const place = previewPosition(preview, 96, 32);
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let upright = 0;
  const position = (event: PointerEvent, lean = 0) => {
    const { x, y } = place(event.clientX, event.clientY);
    const move = (angle: number) => {
      const pose = still ? "" : `rotate(${angle}deg)`;
      preview.style.transform = `translate(${x}px, ${y}px) ${pose}`;
    };
    window.clearTimeout(upright);
    move(lean);
    if (lean) upright = window.setTimeout(move, 90, 0);
  };

  let lastX = 0;
  let current = "";

  list.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "mouse") return;
    const link = (event.target as Element).closest<HTMLElement>(
      "a[data-plate]",
    );
    if (!link) return;
    const id = link.dataset.plate!;
    if (id !== current) {
      current = id;
      preview.replaceChildren(plates.get(id)!.content.cloneNode(true));
    }
    if (!preview.classList.contains("is-visible")) {
      lastX = event.clientX;
      preview.style.setProperty("--follow", "0ms");
      position(event);
      void preview.offsetWidth;
      preview.style.removeProperty("--follow");
    }
    preview.classList.add("is-visible");
  });

  list.addEventListener("pointerout", (event) => {
    const next = event.relatedTarget as Element | null;
    if (!next?.closest?.("a[data-plate]"))
      preview.classList.remove("is-visible");
  });

  list.addEventListener("pointermove", (event) => {
    if (
      event.pointerType !== "mouse" ||
      !preview.classList.contains("is-visible")
    )
      return;
    const lean = (event.clientX - lastX) * 0.6;
    position(event, Math.max(-12, Math.min(lean, 12)));
    lastX = event.clientX;
  });

  onPointerChange((mouse) => {
    if (!mouse) preview.classList.remove("is-visible");
  });

  list.addEventListener("click", (event) => {
    const link = (event.target as Element).closest<HTMLElement>(
      "a[data-plate]",
    );
    if (!link) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    clearTitles();
    link.querySelector<HTMLElement>(".w-title")!.style.viewTransitionName =
      "hero-title";
  });

  window.addEventListener("pageshow", (event) => {
    if (event.persisted) clearTitles();
  });

  function clearTitles() {
    for (const title of list!.querySelectorAll<HTMLElement>(".w-title"))
      title.style.viewTransitionName = "";
  }
}
