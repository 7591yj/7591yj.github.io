function setupTerminals() {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  if (motion.matches) return;

  for (const term of document.querySelectorAll<HTMLElement>(
    ".term:not([data-ready])",
  )) {
    const typed = term.querySelector<HTMLElement>(".term__typed");
    const command = term.querySelector(".term__full")?.textContent;
    if (!typed || !command) continue;
    term.dataset.ready = "true";
    term.classList.add("is-typing");

    let timer = 0;
    let index = 0;
    const finish = () => {
      clearTimeout(timer);
      observer.disconnect();
      motion.removeEventListener("change", finish);
      term.classList.remove("is-typing");
      typed.textContent = "";
    };
    const tick = () => {
      typed.textContent = command.slice(0, ++index);
      timer =
        index < command.length
          ? window.setTimeout(tick, 38 + Math.random() * 32)
          : window.setTimeout(finish, 280);
    };
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      timer = window.setTimeout(tick, 500);
    });

    observer.observe(term);
    motion.addEventListener("change", finish);
  }
}

setupTerminals();
document.addEventListener("astro:page-load", setupTerminals);
