import { projectLinkLabel } from "./projectLinks";
import type { ProjectEntry } from "./content";
import type { ProjectStatus } from "../types";
import type { useTranslations } from "../i18n/ui";

type T = ReturnType<typeof useTranslations>;

const STATUS_KEYS = {
  released: "status.released",
  "in development": "status.inDevelopment",
  planned: "status.planned",
  prototype: "status.prototype",
  paused: "status.paused",
  archived: "status.archived",
} as const satisfies Record<ProjectStatus, Parameters<T>[0]>;

export function statusLabel(t: T, status: ProjectStatus): string {
  return t(STATUS_KEYS[status]);
}

export function yearLabel({
  year,
  current,
}: Pick<ProjectEntry["data"], "year" | "current">): string {
  return current ? `${year}–` : String(year);
}

export function sortProjects(entries: ProjectEntry[]): ProjectEntry[] {
  return [...entries].sort(
    (a, b) =>
      Number(!!b.data.current) - Number(!!a.data.current) ||
      b.data.year - a.data.year ||
      Number(!!b.data.thumbnail) - Number(!!a.data.thumbnail),
  );
}

export function projectMeta(t: T, data: ProjectEntry["data"]) {
  const { role, link, links = [], status } = data;
  const projectLinks = [
    ...(link ? [{ label: projectLinkLabel(link), href: link }] : []),
    ...links.map(({ label, href }) => ({
      label: projectLinkLabel(href, label),
      href,
    })),
  ];

  return [
    { label: t("meta.year"), value: yearLabel(data) },
    { label: t("meta.status"), value: statusLabel(t, status) },
    ...(role ? [{ label: t("meta.role"), value: role }] : []),
    ...(projectLinks.length > 0
      ? [
          {
            label: t(projectLinks.length > 1 ? "meta.links" : "meta.link"),
            links: projectLinks,
          },
        ]
      : []),
  ];
}
