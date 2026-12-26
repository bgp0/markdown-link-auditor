"use strict";
/**
 * markdown-link-auditor core.
 *
 * Scans Markdown files for links and checks the ones that can be verified
 * offline: relative file links must exist on disk, and #anchor links must
 * match a heading in the target file (GitHub-style slugs). External URLs
 * are classified and counted but never fetched — no network, no surprises.
 *
 * Links inside fenced code blocks and inline `code` spans are ignored,
 * because documentation about Markdown is full of example links.
 */
const fs = require("node:fs");
const path = require("node:path");

/** GitHub heading slug: lowercase, drop punctuation, spaces -> hyphens. */
function slugify(heading) {
  return heading
    .trim()
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-");
}

function headingSlugs(markdown) {
  const slugs = new Set();
  const counts = new Map();
  let inFence = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) { inFence = !inFence; continue; }
    if (inFence) continue;
    const m = line.match(/^#{1,6}\s+(.*?)\s*#*\s*$/);
    if (!m) continue;
    let slug = slugify(m[1]);
    const seen = counts.get(slug) || 0;          // GitHub suffixes duplicates: -1, -2
    counts.set(slug, seen + 1);
    if (seen) slug = `${slug}-${seen}`;
    slugs.add(slug);
  }
  return slugs;
}

/** Remove fenced blocks + inline code, preserving line numbers. */
function stripCode(markdown) {
  let inFence = false;
  return markdown.split(/\r?\n/).map((line) => {
    if (/^\s*(```|~~~)/.test(line)) { inFence = !inFence; return ""; }
    if (inFence) return "";
    return line.replace(/`[^`]*`/g, (s) => " ".repeat(s.length));
  });
}

/**
 * Extract links: inline [text](target), images ![alt](target),
 * reference definitions [id]: target, and autolinks <https://…>.
 * Returns [{ target, line, kind }] with 1-based lines.
 */
function extractLinks(markdown) {
  const links = [];
  const lines = stripCode(markdown);
  lines.forEach((line, i) => {
    const lineNo = i + 1;
    for (const m of line.matchAll(/(!?)\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
      links.push({ target: m[2], line: lineNo, kind: m[1] ? "image" : "link" });
    }
    const ref = line.match(/^\s{0,3}\[[^\]]+\]:\s*<?(\S+?)>?\s*(?:"[^"]*")?\s*$/);
    if (ref) links.push({ target: ref[1], line: lineNo, kind: "reference" });
    for (const m of line.matchAll(/<((?:https?|mailto):[^>\s]+)>/g)) {
      links.push({ target: m[1], line: lineNo, kind: "autolink" });
    }
  });
  return links;
}

function classify(target) {
  if (/^https?:\/\//i.test(target)) return "external";
  if (/^mailto:/i.test(target)) return "email";
  if (target.startsWith("#")) return "anchor";
  return "local";
}

function findMarkdownFiles(root) {
  const stat = fs.statSync(root);
  if (stat.isFile()) return root.endsWith(".md") ? [root] : [];
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) out.push(full);
    }
  };
  walk(root);
  return out.sort();
}

/**
 * Audit one file. `readFile`/`exists` are injectable for tests.
 * Returns { file, links: [{target,line,kind,class,status,reason?}] }
 * status: "ok" | "broken" | "skipped" (external/email, not fetched).
 */
function auditFile(file, io = {}) {
  const readFile = io.readFile || ((p) => fs.readFileSync(p, "utf8"));
  const exists = io.exists || ((p) => fs.existsSync(p));
  const markdown = readFile(file);
  const ownSlugs = headingSlugs(markdown);
  const slugCache = new Map([[path.resolve(file), ownSlugs]]);

  const links = extractLinks(markdown).map((link) => {
    const cls = classify(link.target);
    const base = { ...link, class: cls };
    if (cls === "external" || cls === "email") {
      return { ...base, status: "skipped", reason: "not fetched (offline audit)" };
    }
    const [rawPath, rawAnchor] = link.target.split("#", 2);
    let decodedPath = rawPath;
    try { decodedPath = decodeURIComponent(rawPath); } catch { /* keep raw */ }
    const targetPath = decodedPath
      ? path.resolve(path.dirname(file), decodedPath)
      : path.resolve(file);

    if (decodedPath && !exists(targetPath)) {
      return { ...base, status: "broken", reason: `file not found: ${decodedPath}` };
    }
    if (rawAnchor && targetPath.toLowerCase().endsWith(".md")) {
      let slugs = slugCache.get(targetPath);
      if (!slugs) {
        try { slugs = headingSlugs(readFile(targetPath)); }
        catch { slugs = new Set(); }
        slugCache.set(targetPath, slugs);
      }
      let anchor = rawAnchor;
      try { anchor = decodeURIComponent(rawAnchor); } catch { /* keep raw */ }
      if (!slugs.has(anchor.toLowerCase())) {
        return { ...base, status: "broken", reason: `no heading matches #${rawAnchor}` };
      }
    }
    return { ...base, status: "ok" };
  });
  return { file, links };
}

function auditPath(root, io = {}) {
  const files = findMarkdownFiles(root);
  const results = files.map((f) => auditFile(f, io));
  const summary = { files: files.length, links: 0, ok: 0, broken: 0, skipped: 0 };
  for (const r of results) for (const l of r.links) {
    summary.links++;
    summary[l.status]++;
  }
  return { root, results, summary };
}

module.exports = { slugify, headingSlugs, extractLinks, classify, findMarkdownFiles, auditFile, auditPath };
