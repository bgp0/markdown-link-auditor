"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { slugify, headingSlugs, extractLinks, classify, auditPath } = require("../src/auditor");

test("slugify follows GitHub heading rules", () => {
  assert.equal(slugify("Getting Started!"), "getting-started");
  assert.equal(slugify("API & CLI: v2"), "api-cli-v2");
  assert.equal(slugify("  Multiple   Spaces "), "multiple-spaces");
});

test("duplicate headings get -1 suffixes", () => {
  const slugs = headingSlugs("# Intro\n## Setup\n## Setup\n");
  assert.ok(slugs.has("setup"));
  assert.ok(slugs.has("setup-1"));
});

test("extracts inline, image, reference and autolinks with line numbers", () => {
  const md = [
    "# Title",
    "See [the guide](guide/start.md) and ![logo](img/logo.png).",
    "External <https://example.com> here.",
    "[ref]: docs/reference.md",
  ].join("\n");
  const links = extractLinks(md);
  assert.deepEqual(links.map((l) => [l.target, l.line, l.kind]), [
    ["guide/start.md", 2, "link"],
    ["img/logo.png", 2, "image"],
    ["https://example.com", 3, "autolink"],
    ["docs/reference.md", 4, "reference"],
  ]);
});

test("links inside code are ignored", () => {
  const md = "Use `[text](missing.md)` like this.\n\n```md\n[example](also-missing.md)\n```\n\n[real](real.md)";
  const links = extractLinks(md);
  assert.deepEqual(links.map((l) => l.target), ["real.md"]);
});

test("classify distinguishes external, email, anchor and local", () => {
  assert.equal(classify("https://example.com"), "external");
  assert.equal(classify("mailto:a@b.example"), "email");
  assert.equal(classify("#section"), "anchor");
  assert.equal(classify("../docs/page.md#top"), "local");
});

test("auditPath reports ok, broken and skipped links", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mla-"));
  fs.mkdirSync(path.join(dir, "guide"));
  fs.writeFileSync(path.join(dir, "guide", "start.md"), "# Start\n## Install Steps\n");
  fs.writeFileSync(path.join(dir, "index.md"), [
    "# Home",
    "[start](guide/start.md#install-steps)",
    "[gone](guide/missing.md)",
    "[bad anchor](guide/start.md#nope)",
    "[web](https://example.com)",
    "[self](#home)",
  ].join("\n"));
  const { summary, results } = auditPath(dir);
  assert.equal(summary.files, 2);
  assert.equal(summary.ok, 2);
  assert.equal(summary.broken, 2);
  assert.equal(summary.skipped, 1);
  const broken = results.flatMap((r) => r.links).filter((l) => l.status === "broken");
  assert.match(broken[0].reason, /file not found/);
  assert.match(broken[1].reason, /no heading matches/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("sample_docs fixture has the documented broken links", () => {
  const root = path.join(__dirname, "..", "sample_docs");
  const { summary } = auditPath(root);
  assert.equal(summary.files, 3);
  assert.equal(summary.broken, 2);
  assert.ok(summary.ok >= 4);
  assert.ok(summary.skipped >= 2);
});
