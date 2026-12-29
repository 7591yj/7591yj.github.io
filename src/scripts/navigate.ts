let current: (() => void) | undefined;

export function navigate(href: string, recover: () => void, delay = 0) {
  abandon();
  const live = new AbortController();
  const { signal } = live;
  let started = false;
  let timer = 0;
  const end = () => {
    window.clearTimeout(timer);
    live.abort();
    if (current === cancel) current = undefined;
  };
  const fail = () => {
    end();
    recover();
  };
  const cancel = () => {
    end();
    if (started) {
      window.stop();
      window.setTimeout(reviveImages, 200);
    }
    recover();
  };
  const start = () => {
    started = true;
    window.navigation?.addEventListener("navigateerror", fail, { signal });
    window.location.href = href;
  };
  current = cancel;
  window.addEventListener("pagehide", end, { signal });
  if (!delay) return start();
  timer = window.setTimeout(start, delay);
  window.navigation?.addEventListener("navigate", () => started || cancel(), {
    signal,
  });
}

export function abandon() {
  current?.();
}

function reviveImages() {
  for (const image of document.images) {
    const src = image.getAttribute("src");
    if (!src || !image.complete || image.naturalWidth) continue;
    image.removeAttribute("src");
    image.setAttribute("src", src);
  }
}
