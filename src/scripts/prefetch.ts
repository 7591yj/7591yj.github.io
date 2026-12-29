import { NOT_PREFETCHED } from "../consts";

const speculates = "prerendering" in document;
const fetched = new Set<string>();
let speculated = "";
let rules: HTMLScriptElement | undefined;

export function prefetch(href: string) {
  const url = new URL(href);
  if (url.origin !== location.origin || url.pathname === location.pathname)
    return;
  url.hash = "";
  if (speculates) speculate(url.href);
  else if (!fetched.has(url.href)) {
    fetched.add(url.href);
    fetch(url, { priority: "low" })
      .then((response) => response.text())
      .catch(() => fetched.delete(url.href));
  }
}

function speculate(url: string) {
  if (url === speculated) return;
  speculated = url;
  rules?.remove();
  rules = document.createElement("script");
  rules.type = "speculationrules";
  const rule = [{ urls: [url] }];
  rules.textContent = JSON.stringify({ prefetch: rule, prerender: rule });
  document.head.append(rules);
}

let timer = 0;
const aim = (event: Event) => {
  const link = event.target instanceof Element && event.target.closest("a");
  window.clearTimeout(timer);
  if (!link || !link.href || link.matches(NOT_PREFETCHED)) return;
  const wait = event.type === "pointerdown" ? 0 : 80;
  timer = window.setTimeout(prefetch, wait, link.href);
};

document.addEventListener("focusin", aim);
if (!speculates) {
  for (const type of ["pointerover", "pointerdown"])
    document.addEventListener(type, aim, { passive: true });
  if (matchMedia("(hover: none)").matches)
    window.addEventListener("load", watchVisible, { once: true });
}

function watchVisible() {
  const observer = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting || !(target instanceof HTMLAnchorElement)) continue;
      observer.unobserve(target);
      prefetch(target.href);
    }
  });
  for (const link of document.links)
    if (!link.matches(NOT_PREFETCHED)) observer.observe(link);
}
