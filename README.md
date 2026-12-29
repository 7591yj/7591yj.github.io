# 7591yj.github.io

My portfolio and blog at [7591yj.com](https://7591yj.com).

## Stack

- Astro, TypeScript, and Tailwind CSS
- MDX content collections with Satteri for Markdown processing

Posts and projects live in `src/content/`, with shared metadata in `en.mdx`
and translations alongside it.

## Writing a project

```sh
pnpm new:project my-project "My project"
```

Creates `src/content/projects/my-project/en.mdx`. The title defaults to the slug.

Frontmatter supports optional `lead`, `intro`, and `role` fields. Inside
MDX, `ColumnList`, `FlowStrip`, `KeyPoints`, `MediaSplit`, `ContentImage`,
and `ImageGrid` are available without imports.

Add `ja.mdx` and other languages beside `en.mdx` with only localized `title`,
`subtitle`, and optional `lead`, `intro`, and `role` in its frontmatter,
followed by the translated body. Shared metadata comes from `en.mdx`; a project
appears in Japanese once that file exists.

## Development

Use Node.js and pnpm. The Nix dev shell provides both. With Nix and direnv
installed, run `direnv allow` to activate it.

```sh
pnpm install
pnpm dev
```

| Command         | Purpose                                                |
| --------------- | ------------------------------------------------------ |
| `pnpm build`    | Build the site to `dist/`                              |
| `pnpm preview`  | Preview the production build                           |
| `pnpm check`    | Check formatting, lint, and types                      |
| `pnpm format`   | Format the project                                     |
| `pnpm test:e2e` | Build and run the browser tests in Chromium and WebKit |

Before the first browser test run, install the two Playwright browsers with
`pnpm exec playwright install chromium webkit`.
