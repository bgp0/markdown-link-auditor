# markdown-link-auditor

An offline Markdown link checker for Node.js — it verifies that local file links exist and that `#anchor` links match real headings, without ever touching the network. Zero dependencies.

## Overview

Documentation breaks quietly: a page gets renamed, a heading is reworded, and every link to it rots. `markdown-link-auditor` scans a folder of Markdown files, extracts every link, and checks the ones that can be verified on disk — relative file links and heading anchors (using GitHub's slug rules, including `-1` suffixes for duplicate headings). External URLs and email links are classified and counted but **never fetched**, so the audit is fast, deterministic and safe to run in CI with no network access.

## Features

- **Recursive scan** of a directory (or a single file); `node_modules` and dot-directories are skipped.
- **All common link forms** — inline `[text](target)`, images `![alt](target)`, reference definitions `[id]: target`, and autolinks `<https://…>`, each reported with its file and 1-based line number.
- **Local file verification** — relative links must exist on disk (URL-encoded paths like `my%20file.md` are decoded first).
- **Anchor verification** — `#section` links, including cross-file `guide.md#install-steps`, must match a heading slug in the target file.
- **Code-aware** — links inside fenced code blocks and inline `` `code` `` spans are ignored, so docs *about* Markdown don't produce false positives.
- **GitHub-accurate slugs** — lowercase, punctuation dropped, spaces become hyphens, duplicate headings get `-1`, `-2` suffixes.
- **`--json` output** with the full per-link report for tooling.
- **`--strict` mode** exits with code 1 when any link is broken — drop it into CI to keep docs honest.
- **Zero dependencies**, Node.js 18+ (uses only `node:fs`, `node:path` and the built-in test runner).

## Usage

Audit the included sample docs (which contain two deliberately broken links):

```bash
node src/cli.js sample_docs
```

```
✗ sample_docs/guide/getting-started.md:11  configuration.md#does-not-exist  — no heading matches #does-not-exist
✗ sample_docs/index.md:9  guide/removed-page.md  — file not found: guide/removed-page.md

Audited 3 file(s), 9 link(s): 5 ok, 2 broken, 2 external/email (not fetched).
```

Audit your own docs, fail CI on broken links, or get JSON:

```bash
node src/cli.js ./docs --strict
node src/cli.js ./docs --json
node src/cli.js README.md
```

With no path argument it audits the current directory. `node src/cli.js --help` prints usage.

### Use as a library

```js
const { auditPath } = require("./src/auditor");
const { summary, results } = auditPath("./docs");
console.log(summary); // { files, links, ok, broken, skipped }
```

Each link result carries `target`, `line`, `kind` (`link`/`image`/`reference`/`autolink`), `class` (`local`/`anchor`/`external`/`email`), `status` (`ok`/`broken`/`skipped`) and, when broken, a human-readable `reason`.

## How it works

1. **Find** every `.md` file under the target path.
2. **Strip code** — fenced blocks and inline code spans are blanked out while preserving line numbers, so reported lines stay accurate.
3. **Extract** links with regular expressions for the four supported forms.
4. **Classify** each target as external, email, anchor-only or local. External/email links are counted as `skipped` — never fetched.
5. **Verify** local targets: the file must exist, and if the link has an `#anchor` into a Markdown file, the anchor must be in that file's heading-slug set (computed once per file and cached).

## Project structure

```
markdown-link-auditor/
├── src/
│   ├── auditor.js        # extraction, slug rules, audit engine (library)
│   └── cli.js            # command-line interface (--json / --strict)
├── sample_docs/          # demo docs with two deliberately broken links
│   ├── index.md
│   └── guide/
│       ├── getting-started.md
│       └── configuration.md
├── test/
│   └── auditor.test.js   # 7 tests (node --test)
├── package.json
└── LICENSE
```

## Tests

```bash
npm test        # or: node --test
```

7 tests cover slug generation, duplicate-heading suffixes, extraction of all four link forms with line numbers, code-block/inline-code exclusion, link classification, an end-to-end audit of a temporary docs tree, and the sample-docs fixture.

## Roadmap

- [ ] Optional `--check-external` mode that fetches external URLs (opt-in, off by default)
- [ ] Setext (underline-style) heading support
- [ ] Config file for ignore patterns
- [ ] GitHub Actions example workflow

## License

MIT — see [LICENSE](LICENSE).
