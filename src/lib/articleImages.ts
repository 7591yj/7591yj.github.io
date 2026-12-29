import type { ImageMetadata } from "astro";
import { getImage } from "astro:assets";

const assets = import.meta.glob<ImageMetadata>(
  [
    "/public/images/projects/**/*.{webp,jpg,jpeg,png}",
    "/public/videos/projects/**/demo-poster.webp",
  ],
  { eager: true, import: "default" },
);

const widths = [360, 540, 720, 900, 1080, 1440, 1920, 2160];

export const articleSizes =
  "auto, (min-width: 1024px) calc(100vw - 17rem - 2 * clamp(1rem, 3vw, 2.5rem)), calc(100vw - 2 * clamp(1rem, 3vw, 2.5rem))";

export const gridSizes =
  "auto, (min-width: 1024px) calc(50vw - 8.875rem - clamp(1rem, 3vw, 2.5rem)), (min-width: 40rem) calc(47vw - 0.375rem), calc(100vw - 2 * clamp(1rem, 3vw, 2.5rem))";

export async function articleImage(src: string | ImageMetadata) {
  const source =
    typeof src === "string" ? (assets[`/public${src}`] ?? src) : src;
  if (typeof source === "string") return { src: source };

  const avif = await getImage({
    src: source,
    widths,
    format: "avif",
    quality: 65,
  });
  const { width, height } = avif.options;
  const fallback = await getImage({
    src: source,
    width: Math.min(1080, Number(width)),
    format: "webp",
    quality: 85,
  });

  return {
    avif: avif.srcSet.attribute,
    src: fallback.src,
    width,
    height,
  };
}

export async function videoPoster(poster?: string) {
  if (!poster) return;
  const source = assets[`/public${poster}`];
  if (!source) return { src: poster };
  const image = await getImage({
    src: source,
    width: 1088,
    format: "avif",
    quality: 65,
  });
  return {
    src: image.src,
    width: image.options.width,
    height: image.options.height,
  };
}
