import type { AstroConfig } from "astro";

const COMPONENTS = {
  ColumnList: "content",
  ContentImage: "content",
  ContentVideo: "content",
  FlowStrip: "content",
  ImageContainer: "ui",
  ImageGrid: "content",
  KeyPoints: "content",
  MediaSplit: "content",
  TerminalBlock: "content",
};

export function mdxComponents() {
  return {
    name: "mdx-components",
    enforce: "pre",
    transform: {
      filter: { id: /\.mdx$/ },
      handler(code) {
        const imports = Object.entries(COMPONENTS)
          .filter(([name]) => new RegExp(`<${name}\\b`).test(code))
          .map(
            ([name, folder]) =>
              `import ${name} from "@/components/${folder}/${name}.astro";`,
          );
        if (imports.length) return [code, "", ...imports, ""].join("\n");
      },
    },
  } satisfies NonNullable<AstroConfig["vite"]["plugins"]>[number];
}
