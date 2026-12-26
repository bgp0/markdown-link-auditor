#!/usr/bin/env node
"use strict";
/**
 * Usage:
 *   node src/cli.js [path] [--json] [--strict]
 *
 * Audits Markdown links under `path` (default: current directory).
 * Local file links and #anchors are verified on disk; external URLs are
 * counted but never fetched. Exit code is 1 when broken links are found
 * and --strict is given (handy in CI), otherwise 0.
 */
const path = require("node:path");
const { auditPath } = require("./auditor");

function parseArgs(argv) {
  const args = { target: ".", json: false, strict: false, help: false };
  for (const a of argv) {
    if (a === "--json") args.json = true;
    else if (a === "--strict") args.strict = true;
    else if (a === "--help" || a === "-h") args.help = true;
    else if (!a.startsWith("-")) args.target = a;
    else { console.error(`unknown option: ${a}`); process.exit(2); }
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log("Usage: node src/cli.js [path] [--json] [--strict]\n\n" +
      "Audit Markdown links offline: local files and #anchors are checked\n" +
      "on disk, external URLs are counted but never fetched.\n" +
      "  --json    emit JSON\n  --strict  exit 1 if any link is broken");
    return;
  }
  let report;
  try {
    report = auditPath(path.resolve(args.target));
  } catch (err) {
    console.error(`error: ${err.message}`);
    process.exit(1);
  }
  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    for (const { file, links } of report.results) {
      const rel = path.relative(process.cwd(), file) || file;
      for (const l of links.filter((x) => x.status === "broken")) {
        console.log(`✗ ${rel}:${l.line}  ${l.target}  — ${l.reason}`);
      }
    }
    const s = report.summary;
    console.log(`\nAudited ${s.files} file(s), ${s.links} link(s): ` +
      `${s.ok} ok, ${s.broken} broken, ${s.skipped} external/email (not fetched).`);
  }
  if (args.strict && report.summary.broken > 0) process.exit(1);
}

if (require.main === module) main();
