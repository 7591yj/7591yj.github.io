import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";

const IMPORT = /(?:from|import)\s*"(\.{1,2}\/[^"]+\.js)"/g;
const SCRIPT = /<script type="module" src="(\/_astro\/[^"]+\.js)"/g;
const GENERATED =
  /<link rel="modulepreload" href="[^"]+" data-module-preload>/g;

/** Preloads every static import of a page's scripts, so they load in one round. */
export function modulePreload() {
  return {
    name: "module-preload",
    hooks: {
      "astro:build:done": async ({ dir }) => {
        const root = fileURLToPath(dir);
        const imports = new Map<string, string[]>();

        const collect = async (src: string, seen: Set<string>) => {
          let deps = imports.get(src);
          if (!deps) {
            const code = await readFile(join(root, src), "utf8");
            deps = Array.from(code.matchAll(IMPORT), ([, rel]) =>
              posix.join(posix.dirname(src), rel),
            );
            imports.set(src, deps);
          }
          for (const dep of deps) {
            if (seen.has(dep)) continue;
            seen.add(dep);
            await collect(dep, seen);
          }
        };

        const files = await readdir(root, { recursive: true });
        for (const file of files.filter((name) => name.endsWith(".html"))) {
          const path = join(root, file);
          const original = await readFile(path, "utf8");
          const html = original.replace(GENERATED, "");
          const entries = [...html.matchAll(SCRIPT)].map(([, src]) => src);
          const seen = new Set(entries);
          for (const src of entries) await collect(src, seen);
          const links = [...seen]
            .filter((src) => !entries.includes(src) && !html.includes(src))
            .map(
              (src) =>
                `<link rel="modulepreload" href="${src}" data-module-preload>`,
            )
            .join("");
          const updated = html.replace("</head>", `${links}</head>`);
          if (updated !== original) await writeFile(path, updated);
        }
      },
    },
  } satisfies AstroIntegration;
}
