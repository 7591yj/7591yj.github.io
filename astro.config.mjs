// @ts-check
import { defineConfig, fontProviders, sharpImageService } from "astro/config";
import { satteri } from "@astrojs/markdown-satteri";
import tailwindcss from "@tailwindcss/vite";
import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import { headingAnchors } from "./src/lib/headingAnchors.ts";
import { mdxComponents } from "./src/integrations/mdxComponents.ts";
import { fontSubsets } from "./src/integrations/fontSubsets.ts";
import { modulePreload } from "./src/integrations/modulePreload.ts";

import icon from "astro-icon";

export default defineConfig({
  site: "https://www.7591yj.com",
  image: { service: sharpImageService({ avif: { effort: 3 } }) },
  devToolbar: { enabled: true, placement: "bottom-right" },
  // Keep component selectors level with shared CSS.
  scopedStyleStrategy: "where",
  build: { inlineStylesheets: "always" },
  redirects: {
    "/projects": "/",
    "/ja/projects": "/ja/",
  },
  experimental: {
    incrementalBuild: true,
  },
  i18n: {
    locales: ["en", "ja", "ko"],
    defaultLocale: "en",
  },
  markdown: {
    processor: satteri({ hastPlugins: [headingAnchors] }),
    shikiConfig: {
      themes: {
        light: "github-light",
        dark: "github-dark",
      },
    },
  },
  integrations: [
    mdx(),
    sitemap(),
    icon({ include: { carbon: ["light", "moon"] } }),
    fontSubsets(),
    modulePreload(),
  ],
  vite: {
    environments: {
      client: {
        build: {
          rolldownOptions: {
            output: {
              codeSplitting: {
                groups: [
                  { name: "shell", test: /Shell\.astro\?astro&type=script/ },
                ],
              },
            },
          },
        },
      },
    },
    plugins: [mdxComponents(), tailwindcss()],
    server: {
      watch: {
        ignored: ["**/.direnv", "**/.direnv/**"],
      },
    },
  },
  fonts: [
    {
      provider: fontProviders.google(),
      name: "Archivo",
      cssVariable: "--font-archivo",
      weights: ["400 800"],
      styles: ["normal", "italic"],
      // global.css composes locale fonts before system fallbacks.
      fallbacks: [],
    },
    {
      provider: {
        name: "google-fonts-repository",
        resolveFont: () => ({
          fonts: [
            {
              src: [
                {
                  url: "https://raw.githubusercontent.com/google/fonts/66a36c8c94b1a5d992ee4e7f392fccfe4945767c/ofl/notosansjp/NotoSansJP%5Bwght%5D.ttf",
                },
              ],
              weight: [400, 800],
              style: "normal",
            },
          ],
        }),
      },
      name: "Noto Sans JP",
      cssVariable: "--font-noto-sans-jp",
      fallbacks: [],
    },
    {
      provider: fontProviders.google(),
      name: "IBM Plex Mono",
      cssVariable: "--font-plex-mono",
      weights: ["400", "500", "700"],
      styles: ["normal", "italic"],
      fallbacks: [],
    },
    {
      provider: fontProviders.google(),
      name: "IBM Plex Sans JP",
      cssVariable: "--font-plex-sans-jp",
      weights: ["400", "500", "700"],
      styles: ["normal"],
      formats: ["ttf"],
      fallbacks: [],
    },
  ],
});
