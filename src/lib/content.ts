import { getCollection, type CollectionEntry } from "astro:content";
import { getRelativeLocaleUrl } from "astro:i18n";
import { defaultLocale, locales, type Locale } from "@/i18n/ui";

type Section = "blog" | "projects";

const translationCollections = {
  blog: "blogTranslations",
  projects: "projectTranslations",
} as const;

type TranslationCollection = (typeof translationCollections)[Section];

export interface LocalizedEntry<S extends Section> {
  slug: string;
  locale: Locale;
  url: string;
  /** Source data with the locale's translated fields applied. */
  data: CollectionEntry<S>["data"];
  /** The entry whose body is rendered for this locale. */
  source: CollectionEntry<S> | CollectionEntry<TranslationCollection>;
  /** Changes when the rendered body or any data shown on the page changes. */
  digest: string;
}

export type BlogPostEntry = LocalizedEntry<"blog">;
export type ProjectEntry = LocalizedEntry<"projects">;

// Entries only appear in a locale once they have been translated into it.
async function getLocalized<S extends Section>(
  section: S,
  locale: Locale,
  translations?: CollectionEntry<(typeof translationCollections)[S]>[],
): Promise<LocalizedEntry<S>[]> {
  const sources = (await getCollection(section)) as CollectionEntry<S>[];
  const url = (slug: string) =>
    getRelativeLocaleUrl(locale, `/${section}/${slug}`);

  if (locale === defaultLocale) {
    return sources.map((entry) => ({
      slug: entry.id,
      locale,
      url: url(entry.id),
      data: entry.data,
      source: entry,
      digest: String(entry.digest),
    }));
  }

  const bySlug = new Map(sources.map((entry) => [entry.id, entry]));
  const available =
    translations ?? (await getCollection(translationCollections[section]));

  const localized = available.filter(({ id }) => id.endsWith(`/${locale}`));
  return localized.map((translation) => {
    const slug = translation.id.split("/")[0];
    const base = bySlug.get(slug);

    if (!base) {
      throw new Error(
        `src/content/${section}/${translation.id}.mdx has no ${defaultLocale}.mdx next to it`,
      );
    }

    const overrides = Object.fromEntries(
      Object.entries(translation.data).filter(([, value]) => value != null),
    );

    return {
      slug,
      locale,
      url: url(slug),
      data: { ...base.data, ...overrides },
      source: translation,
      digest: `${base.digest}:${translation.digest}`,
    };
  });
}

export async function getBlogPosts(locale: Locale): Promise<BlogPostEntry[]> {
  const posts = await getLocalized("blog", locale);
  return posts.sort(
    (a, b) => new Date(b.data.date).getTime() - new Date(a.data.date).getTime(),
  );
}

export function getProjects(locale: Locale): Promise<ProjectEntry[]> {
  return getLocalized("projects", locale);
}

async function getPaths<S extends Section>(section: S, locale: Locale) {
  const translations = await getCollection(translationCollections[section]);
  const ids = new Set(translations.map(({ id }) => id));
  const entries = await getLocalized(section, locale, translations);
  const others = locales.filter((other) => other !== locale);
  const fallback = section === "blog" ? "/blog" : "/";

  return entries.map((entry) => {
    const alternates: Partial<Record<Locale, string>> = {};
    for (const other of others) {
      const available =
        other === defaultLocale || ids.has(`${entry.slug}/${other}`);
      const path = available ? `/${section}/${entry.slug}` : fallback;
      alternates[other] = getRelativeLocaleUrl(other, path);
    }
    return {
      params: { slug: entry.slug },
      props: { entry, alternates },
      cacheKey: JSON.stringify([entry.digest, alternates]),
    };
  });
}

export function getBlogPaths(locale: Locale) {
  return getPaths("blog", locale);
}

export function getProjectPaths(locale: Locale) {
  return getPaths("projects", locale);
}
