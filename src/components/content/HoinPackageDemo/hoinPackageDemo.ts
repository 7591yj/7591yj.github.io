export type Layout = "grouped" | "flat";
export type Locale = "en" | "ja";

interface ClassPaths {
  en: string;
  ja?: string;
}

interface DemoClass {
  index: number;
  key: string;
  file: string;
  confidence: number;
  paths: Record<Layout, ClassPaths>;
}

const classes: DemoClass[] = [
  {
    index: 5,
    key: "azki",
    file: "image-04.png",
    confidence: 0.92,
    paths: {
      grouped: { en: "JP/00/AZKi", ja: "JP/00/AZKi" },
      flat: { en: "azki" },
    },
  },
  {
    index: 3,
    key: "amane_kanata",
    file: "image-01.png",
    confidence: 0.96,
    paths: {
      grouped: {
        en: "JP/04 - holoForce/Amane Kanata",
        ja: "JP/04 - holoForce/天音かなた",
      },
      flat: { en: "amane_kanata" },
    },
  },
  {
    index: 62,
    key: "yukihana_lamy",
    file: "image-03.png",
    confidence: 0.93,
    paths: {
      grouped: {
        en: "JP/05 - NePoLaBo/Yukihana Lamy",
        ja: "JP/05 - NePoLaBo/雪花ラミィ",
      },
      flat: { en: "yukihana_lamy" },
    },
  },
  {
    index: 25,
    key: "laplus_darknesss",
    file: "image-05.png",
    confidence: 0.84,
    paths: {
      grouped: {
        en: "JP/06 - holoX/La+ Darknesss",
        ja: "JP/06 - holoX/ラプラス・ダークネス",
      },
      flat: { en: "laplus_darknesss" },
    },
  },
];

const escape = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const prop = (name: string) => `<span class="hpd-prop">"${name}"</span>`;
const str = (value: string) =>
  `<span class="hpd-str">"${escape(value)}"</span>`;
const num = (value: number) => `<span class="hpd-num">${value}</span>`;

const line = (indent: number, html: string, state = "") =>
  `<span class="hpd-line${state ? ` is-${state}` : ""}">${"  ".repeat(indent)}${html}</span>`;

export function renderManifest(
  layout: Layout,
  locale: Locale,
  uiLocale: Locale = "en",
): string {
  const lines = [
    line(0, "{"),
    line(1, `${prop("name")}: ${str("holo-hoin")},`),
    line(1, `${prop("onnx")}: ${str("holo-hoin.onnx")},`),
    line(1, `${prop("classes")}: [`),
  ];

  classes.forEach(({ index, key, paths }) => {
    const { en, ja } = paths[layout];
    const enActive = locale === "en" || !ja;

    const close = ja ? "" : " } },";

    lines.push(
      line(
        2,
        `{ ${prop("index")}: ${num(index)}, ${prop("key")}: ${str(key)}, ${prop("path")}: {`,
      ),
      line(
        3,
        `${prop("en")}: ${str(en)}${ja ? "," : close}`,
        enActive ? "active" : "idle",
      ),
    );
    if (ja) {
      lines.push(
        line(3, `${prop("ja")}: ${str(ja)} } },`, enActive ? "idle" : "active"),
      );
    }
  });

  lines.push(
    line(
      2,
      `<span class="hpd-more">${uiLocale === "ja" ? "… ほか60クラス" : "… 60 more classes"}</span>`,
    ),
    line(1, "]"),
    line(0, "}"),
  );

  return lines.join("");
}

export function renderPlan(
  layout: Layout,
  locale: Locale,
  uiLocale: Locale = "en",
): string {
  return classes
    .map(({ file, confidence, paths }) => {
      const { en, ja } = paths[layout];
      const fellBack = locale === "ja" && !ja;
      const folder = locale === "ja" && ja ? ja : en;

      return `<li class="hpd-move">
  <span class="hpd-move__file">${file}<span class="hpd-move__score">${Math.round(confidence * 100)}%</span></span>
  <span class="hpd-move__dest">${escape(folder)}/</span>${
    fellBack
      ? `<span class="hpd-move__note">${uiLocale === "ja" ? "<code>ja</code> のパスがないため、<code>en</code> のパスを使用" : "No <code>ja</code> path, so the <code>en</code> one is used"}</span>`
      : ""
  }
</li>`;
    })
    .join("");
}

export function initHoinPackageDemos() {
  document
    .querySelectorAll<HTMLElement>("[data-hoin-package-demo]")
    .forEach((root) => {
      if (root.dataset.ready) return;
      root.dataset.ready = "true";

      const manifest = root.querySelector<HTMLElement>("[data-manifest]");
      const plan = root.querySelector<HTMLElement>("[data-plan]");
      const buttons = root.querySelectorAll<HTMLButtonElement>(
        "button[data-option]",
      );

      const update = () => {
        const layout = root.dataset.layout as Layout;
        const locale = root.dataset.locale as Locale;
        const uiLocale = (root.dataset.uiLocale ?? "en") as Locale;
        if (manifest)
          manifest.innerHTML = renderManifest(layout, locale, uiLocale);
        if (plan) plan.innerHTML = renderPlan(layout, locale, uiLocale);
        buttons.forEach((button) => {
          const { option, value } = button.dataset;
          button.setAttribute(
            "aria-pressed",
            String(root.dataset[option!] === value),
          );
        });
      };

      buttons.forEach((button) => {
        button.addEventListener("click", () => {
          const { option, value } = button.dataset;
          if (!option || !value) return;
          root.dataset[option] = value;
          update();
        });
      });
    });
}
