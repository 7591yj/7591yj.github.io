function documentTop(heading: HTMLElement) {
  let top = 0;
  let element: Element | null = heading;
  while (element instanceof HTMLElement) {
    top += element.offsetTop;
    element = element.offsetParent;
  }
  return top;
}

export function initToc() {
  const toc = document.querySelector<HTMLElement>(".toc");
  const entry = document.querySelector<HTMLElement>(".entry");
  if (!toc || !entry || toc.dataset.ready) return;

  const sections = [
    ...toc.querySelectorAll<HTMLAnchorElement>(".toc__link"),
  ].flatMap((link) => {
    const heading = document.getElementById(link.dataset.slug ?? "");
    return heading ? [{ link, heading, start: 0 }] : [];
  });
  if (!sections.length) return;
  toc.dataset.ready = "true";

  let active: HTMLAnchorElement | undefined;
  let bottom = Infinity;

  const keepVisible = (link: HTMLAnchorElement) => {
    const top = link.offsetTop;
    const end = top + link.offsetHeight - toc.clientHeight;
    if (top < toc.scrollTop) toc.scrollTop = top;
    else if (end > toc.scrollTop) toc.scrollTop = end;
  };

  const currentSection = () => {
    const y = window.scrollY + 2;
    if (y < bottom) return sections.findLast(({ start }) => start <= y);
    const target = sections.find(
      ({ heading, start }) => start >= bottom - 1 && heading.matches(":target"),
    );
    return target ?? (bottom > 0 ? sections.at(-1) : sections[0]);
  };

  const update = () => {
    const next = (currentSection() ?? sections[0]).link;
    if (next === active) return;
    keepVisible(next);
    active?.classList.remove("active");
    active?.removeAttribute("aria-current");
    next.classList.add("active");
    next.setAttribute("aria-current", "location");
    active = next;
  };

  const measure = () => {
    if (!toc.offsetWidth) {
      window.removeEventListener("scroll", update);
      window.removeEventListener("hashchange", update);
      return;
    }
    for (const section of sections) {
      const margin = getComputedStyle(section.heading).scrollMarginTop;
      section.start = documentTop(section.heading) - parseFloat(margin);
    }
    bottom = document.documentElement.scrollHeight - window.innerHeight;
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("hashchange", update);
    const previous = active;
    update();
    if (active && active === previous) keepVisible(active);
  };

  const observer = new ResizeObserver(measure);
  observer.observe(toc);
  observer.observe(entry);
  window.addEventListener("resize", measure);
  window.addEventListener("pageshow", measure);
}
