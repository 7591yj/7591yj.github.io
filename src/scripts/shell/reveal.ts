export function reveal() {
  const observer = new IntersectionObserver(
    (entries) => {
      let order = 0;
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting || !(target instanceof HTMLElement)) continue;
        observer.unobserve(target);
        target.style.setProperty("--order", String(order++));
        target.dataset.reveal = "scrolled";
      }
    },
    { rootMargin: `0px 0px -${window.innerHeight * 0.08}px` },
  );

  const below: HTMLElement[] = [];
  for (const el of document.querySelectorAll<HTMLElement>("[data-reveal]")) {
    const settle = () => {
      observer.unobserve(el);
      el.removeAttribute("data-reveal");
    };
    if (el.matches(":focus-within")) {
      settle();
      continue;
    }
    el.addEventListener("focusin", settle, { once: true });
    if (el.getBoundingClientRect().top >= window.innerHeight) below.push(el);
  }
  for (const el of below) {
    el.dataset.reveal = "pending";
    observer.observe(el);
  }
}
