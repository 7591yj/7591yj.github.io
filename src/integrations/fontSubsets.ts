import { hash } from "node:crypto";
import { existsSync } from "node:fs";
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import { selectAll } from "css-select";
import { DomUtils, parseDocument } from "htmlparser2";
import subsetFont from "subset-font";

const FONT_STYLE =
  /<style>((?:@font-face\{[^}]+\})+)(:root\{(--[\w-]+):[^}]+\})<\/style>/g;
const FONT_FILE = /[\w-]+\.(?:woff2|ttf)(?="\))/;
const FONT_PRELOAD =
  /(<link rel="preload" href="[^"]*\/)([^"/]+)(" as="font" type="font\/)\w+/g;
const ASCII = String.fromCharCode(...Array(127).keys()).slice(32);
const JAPANESE = /[\u3000-\u30ff\u4e00-\u9fff\uff00-\uffef]/;
const JAPANESE_RANGE = "U+3000-30FF,U+4E00-9FFF,U+FF00-FFEF";
const SUBSET = {
  targetFormat: "woff2",
  glyphNames: true,
  keepFeatures: [
    "calt",
    "ccmp",
    "chws",
    "clig",
    "halt",
    "kern",
    "liga",
    "locl",
    "mark",
    "mkmk",
    "rlig",
    "tnum",
  ],
} as const;

const isWide = (char: string) => char > "\u00ff";
const pick = (text: string, test: (char: string) => boolean) =>
  [...new Set(text)].filter(test).sort().join("");

function inRange(char: string, range: string) {
  const point = char.codePointAt(0)!;
  return range.split(",").some((part) => {
    const [start, end = start] = part.trim().slice(2).split("-");
    return parseInt(start, 16) <= point && point <= parseInt(end, 16);
  });
}

function toRange(text: string) {
  return Array.from(
    text,
    (char) => `U+${char.codePointAt(0)!.toString(16)}`,
  ).join();
}

function fontSelectors(css: string, property: string) {
  const names = new Set([property]);
  const usesFont = (value: string) =>
    Array.from(value.matchAll(/var\((--[\w-]+)/g)).some(([, name]) =>
      names.has(name),
    );
  const properties = [...css.matchAll(/(--[\w-]+):([^;{}]+)/g)];
  for (let size = 0; size < names.size;) {
    size = names.size;
    for (const [, name, value] of properties)
      if (usesFont(value)) names.add(name);
  }
  const selectors = Array.from(css.matchAll(/([^{};]+)\{([^{}]+)\}/g))
    .filter(([, , body]) =>
      Array.from(body.matchAll(/(?:^|;)font(?:-family)?:([^;]+)/g)).some(
        ([, value]) => usesFont(value),
      ),
    )
    .flatMap(([, selector]) => selector.split(/,(?![^(]*\))/));
  return [...new Set(selectors)];
}

function selectText(
  document: ReturnType<typeof parseDocument>,
  selector: string,
) {
  try {
    return DomUtils.textContent(selectAll(selector, document));
  } catch {
    return "";
  }
}

export function fontSubsets() {
  let assets = "_astro";
  let cache = "";
  let locales = 1;

  return {
    name: "font-subsets",
    hooks: {
      "astro:config:done": ({ config }) => {
        assets = config.build.assets;
        cache = fileURLToPath(new URL("fonts/subsets", config.cacheDir));
        locales = config.i18n?.locales.length ?? 1;
      },
      "astro:build:done": async ({ dir }) => {
        const root = fileURLToPath(dir);
        const fonts = join(root, assets, "fonts");
        const originals = await readdir(fonts);
        const files = await Promise.all(
          (await readdir(root, { recursive: true }))
            .filter((file) => /\.(?:html|css|js|vtt)$/.test(file))
            .map(async (file) => {
              const path = join(root, file);
              return { path, text: await readFile(path, "utf8") };
            }),
        );
        const read = (type: string) =>
          files
            .filter(({ path }) => path.endsWith(type))
            .map(({ text }) => text)
            .join("");
        const css = read(".css");
        const html = read(".html");
        const siteScripts = Array.from(
          Map.groupBy(
            html.match(/<script type="module">[\s\S]*?<\/script>/g) ?? [],
            (script) => script,
          ),
        ).flatMap(([script, uses]) => (uses.length > locales ? script : []));
        const generated = pick(read(".js") + siteScripts.join(""), isWide);
        const site = pick(ASCII + read(""), (char) => char >= " ");
        const japanese = pick(site, (char) => JAPANESE.test(char));

        await mkdir(cache, { recursive: true });
        const names = new Map<string, string>();
        const used = new Set<string>();
        const subset = async (face: string, text: string, range?: string) => {
          if (!text) return "";
          const [file] = FONT_FILE.exec(face)!;
          const id = hash("sha256", JSON.stringify([file, text, SUBSET]));
          const name = `${id.slice(0, 16)}.woff2`;
          const cached = join(cache, name);
          used.add(name);
          if (!existsSync(cached)) {
            const font = await readFile(join(fonts, file));
            await writeFile(cached, await subsetFont(font, text, SUBSET));
          }
          await copyFile(cached, join(fonts, name));
          if (!range) names.set(file, name);
          const rule = face
            .replace(FONT_FILE, name)
            .replace('format("truetype")', 'format("woff2")');
          return range
            ? rule.replace(/;?\}/, `;unicode-range:${range}}`)
            : rule;
        };

        const pages = files
          .filter(({ path }) => path.endsWith(".html"))
          .map((page) => ({ ...page, document: parseDocument(page.text) }));
        const styles =
          css + [...new Set(html.match(/<style[\s\S]*?<\/style>/g))].join("");
        const styled = pick(styles, isWide);
        const blocks = new Map(
          Array.from(html.matchAll(FONT_STYLE), (block) => [block[0], block]),
        );
        for (const [style, faces, variable, property] of blocks.values()) {
          const selectors = fontSelectors(styles, property);
          const whole = [];
          const rules = [];
          for (const face of faces.match(/@font-face\{[^}]+\}/g)!) {
            const range = /unicode-range:([^;}]+)/.exec(face)?.[1];
            if (range) {
              const text = pick(site, (char) => inRange(char, range));
              rules.push(await subset(face, text));
            } else {
              whole.push(face);
              rules.push(
                await subset(face, japanese, JAPANESE_RANGE),
                await subset(face, generated, toRange(generated)),
              );
            }
          }
          for (const page of pages) {
            const text = selectors
              .map((selector) => selectText(page.document, selector))
              .join("");
            const own = pick(styled + text, isWide);
            const ownRules = [];
            for (const face of whole)
              ownRules.push(await subset(face, own, toRange(own)));
            page.text = page.text
              .replace(
                style,
                `<style>${[...rules, ...ownRules].join("")}${variable}</style>`,
              )
              .replace(FONT_PRELOAD, (link, start, file, end) =>
                names.has(file)
                  ? `${start}${names.get(file)}${end}woff2`
                  : link,
              );
          }
        }
        const missed = originals.filter((file) =>
          [
            ...pages,
            ...files.filter(({ path }) => !path.endsWith(".html")),
          ].some(({ text }) => text.includes(file)),
        );
        if (missed.length)
          throw new Error(`Fonts left without a subset: ${missed.join(", ")}`);

        await Promise.all([
          ...pages.map(({ path, text }) => writeFile(path, text)),
          ...originals.map((file) => rm(join(fonts, file))),
          ...(await readdir(cache))
            .filter((name) => !used.has(name))
            .map((name) => rm(join(cache, name))),
        ]);
      },
    },
  } satisfies AstroIntegration;
}
