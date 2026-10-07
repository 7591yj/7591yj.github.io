import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const [slug, ...titleParts] = process.argv.slice(2);

if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
  console.error('Usage: pnpm new:project <kebab-case-slug> ["Project title"]');
  process.exit(1);
}

const title = titleParts.join(" ") || slug;
const directory = new URL(`../src/content/projects/${slug}/`, import.meta.url);
const destination = new URL("en.mdx", directory);
const template = await readFile(
  new URL("../templates/project.en.mdx", import.meta.url),
  "utf8",
);
const content = template
  .replace('title: "Project name"', () => `title: ${JSON.stringify(title)}`)
  .replace("year: 2026", `year: ${new Date().getFullYear()}`);

try {
  await mkdir(directory, { recursive: true });
  await writeFile(destination, content, { flag: "wx" });
  console.log(`Created ${fileURLToPath(destination)}`);
  console.log(
    "Fill in the metadata and sections; remove headings you don't need.",
  );
} catch (error) {
  if (error.code === "EEXIST") {
    console.error(`${slug}/en.mdx already exists. No content was overwritten.`);
    process.exitCode = 1;
  } else {
    throw error;
  }
}
