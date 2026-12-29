const COPY_RESET_DELAY_MS = 2000;

function setupCopyButtons() {
  const labels =
    document.documentElement.lang === "ja"
      ? {
          copy: "コピー",
          action: "コードをコピー",
          copied: "コピーしました",
          failed: "コピーできませんでした",
        }
      : {
          copy: "COPY",
          action: "Copy code",
          copied: "COPIED",
          failed: "COPY FAILED",
        };
  document.querySelectorAll(".prose pre").forEach((pre) => {
    const code = pre.querySelector("code");
    if (!code || pre.querySelector(".copy-btn")) return;
    const btn = document.createElement("button");
    const status = document.createElement("span");
    status.className = "sr-only";
    status.setAttribute("role", "status");
    btn.type = "button";
    btn.className = "copy-btn";
    btn.textContent = labels.copy;
    btn.setAttribute("aria-label", labels.action);
    let copying = false;
    let resetTimer = 0;
    const reset = () => {
      btn.textContent = labels.copy;
      btn.classList.remove("has-feedback");
      status.textContent = "";
    };
    btn.addEventListener("click", async () => {
      if (copying) return;
      copying = true;
      window.clearTimeout(resetTimer);
      reset();
      let message = labels.copied;
      try {
        await navigator.clipboard.writeText(code.innerText);
      } catch {
        message = labels.failed;
      }
      copying = false;
      btn.textContent = status.textContent = message;
      btn.classList.add("has-feedback");
      resetTimer = window.setTimeout(reset, COPY_RESET_DELAY_MS);
    });
    pre.append(btn, status);
  });
}

function setupSweeps() {
  document
    .querySelectorAll("[data-sweep]:not([data-sweep-ready])")
    .forEach((el) => {
      el.setAttribute("data-sweep-ready", "");
      const io = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return;
          io.disconnect();
          el.classList.add("is-swept");
        },
        { threshold: 1.0 },
      );
      io.observe(el);
    });
}

function setupSweepInv() {
  document
    .querySelectorAll(".hover-sweep-text-inv:not([data-sweep-inv-ready])")
    .forEach((el) => {
      el.setAttribute("data-sweep-inv-ready", "");
      const io = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return;
          io.disconnect();
          el.classList.add("is-swept");
        },
        { threshold: 0.5 },
      );
      io.observe(el);
    });
}

function setup() {
  setupCopyButtons();
  setupSweeps();
  setupSweepInv();

  for (const heading of document.querySelectorAll<HTMLElement>(
    ".prose h3[id], .prose h4[id], .prose h5[id]",
  )) {
    heading.tabIndex = -1;
    if (heading.querySelector("a")) continue;
    const link = document.createElement("a");
    link.className = "heading-anchor";
    link.href = `#${encodeURIComponent(heading.id)}`;
    link.append(...heading.childNodes);
    heading.append(link);
  }
}

setup();
document.addEventListener("astro:page-load", setup);
