#!/usr/bin/env bun
/**
 * AEO Audit CLI — AI-readiness scorer for websites
 *
 * Usage:
 *   bun run src/cli.ts <url> [--json|--html] [--output <file>] [--company <name>] [--hash <id>] [--city <city>]
 *
 * Examples:
 *   bun run src/cli.ts colosseumdental.no
 *   bun run src/cli.ts https://tannlegene.no --output rapport.md
 *   bun run src/cli.ts example.com --json
 *   bun run src/cli.ts etech.no --html --company "E-Tech Elektro" --output rapport.html --hash abc123
 *   bun run src/cli.ts legal.no --company "Legal AS" --city Stavanger
 */

import { fetchSite } from "./fetcher";
import { analyzeSchema } from "./analyzers/schema";
import { analyzeMeta } from "./analyzers/meta";
import { analyzeContent } from "./analyzers/content";
import { analyzeTechnical } from "./analyzers/technical";
import { analyzeAISignals } from "./analyzers/ai-signals";
import { analyzeAIVisibilitySearch } from "./analyzers/ai-visibility-search";
import { computeAudit, generateReport } from "./report";
import { generateHtmlReport } from "./report-html";

const args = process.argv.slice(2);
const url = args.find(a => !a.startsWith("--"));
const jsonOutput = args.includes("--json");
const htmlOutput = args.includes("--html");
const outputIdx = args.indexOf("--output");
const outputFile = outputIdx >= 0 ? args[outputIdx + 1] : null;
const companyIdx = args.indexOf("--company");
const companyName = companyIdx >= 0 ? args[companyIdx + 1] : undefined;
const hashIdx = args.indexOf("--hash");
const reportHash = hashIdx >= 0 ? args[hashIdx + 1] : undefined;
const noLiveSearch = args.includes("--no-live-search");

if (!url) {
  console.error(`
AEO Audit — AI-Synlighetsscorer

Bruk:
  bun run src/cli.ts <url> [--json|--html] [--output <fil>] [--company <navn>] [--hash <id>] [--no-live-search]

Eksempler:
  bun run src/cli.ts colosseumdental.no
  bun run src/cli.ts https://tannlegene.no --output rapport.md
  bun run src/cli.ts example.com --json
  bun run src/cli.ts etech.no --html --company "E-Tech Elektro" --output rapport.html
  bun run src/cli.ts legal.no --company "Legal AS" --no-live-search
`);
  process.exit(1);
}

console.error(`🔍 Henter ${url}...`);

const fetchResult = await fetchSite(url);

if (fetchResult.statusCode === 0) {
  console.error(`❌ Kunne ikke nå ${url} — sjekk at domenet er korrekt`);
  process.exit(1);
}

console.error(`✅ Hentet (${fetchResult.statusCode}) — ${fetchResult.html.length} bytes, ${fetchResult.fetchTimeMs}ms`);
console.error(`🔬 Analyserer...`);

// Run all analyzers (sync)
const schema = analyzeSchema(fetchResult.html);
const meta = analyzeMeta(fetchResult.html);
const content = analyzeContent(fetchResult.html, fetchResult.finalUrl);
const technical = analyzeTechnical(fetchResult, meta.viewport);
const aiSignals = analyzeAISignals(fetchResult.html, fetchResult.finalUrl, fetchResult.robotsTxt);

// Run live AI visibility search (async, optional)
let aiVisibility = null;
if (!noLiveSearch && process.env.BRAVE_API_KEY) {
  console.error(`🔎 Kjører live søksynlighetstest (5 norske søk)...`);
  // Extract plain text for content-based type inference
  const plainText = fetchResult.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 5000);
  aiVisibility = await analyzeAIVisibilitySearch(
    fetchResult.finalUrl,
    companyName ?? null,
    schema.types,
    schema.jsonLdBlocks,
    plainText,
  );
  const status = aiVisibility.available
    ? `${aiVisibility.score}/5 søk funnet`
    : "ikke tilgjengelig (mangler BRAVE_API_KEY)";
  console.error(`✅ Live søksynlighet: ${status}`);
}

// Compute final result
const result = computeAudit(
  fetchResult.url,
  fetchResult.finalUrl,
  schema, meta, content, technical, aiSignals,
  aiVisibility ?? undefined,
);

if (jsonOutput) {
  const output = JSON.stringify(result, null, 2);
  if (outputFile) {
    await Bun.write(outputFile, output);
    console.error(`📁 JSON lagret til ${outputFile}`);
  } else {
    console.log(output);
  }
} else if (htmlOutput) {
  const html = generateHtmlReport(result, { companyName, hash: reportHash });
  if (outputFile) {
    await Bun.write(outputFile, html);
    console.error(`📁 HTML-rapport lagret til ${outputFile}`);
  } else {
    console.log(html);
  }
} else {
  const report = generateReport(result);
  if (outputFile) {
    await Bun.write(outputFile, report);
    console.error(`📁 Rapport lagret til ${outputFile}`);
  } else {
    console.log(report);
  }
}

console.error(`\n${result.grade === "F" ? "⛔" : result.grade === "E" || result.grade === "D" ? "🔴" : result.grade === "C" ? "🟠" : result.grade === "B" ? "🟡" : "🟢"} Score: ${result.totalScore}/100 (${result.grade})`);
if (result.aiVisibility?.available) {
  const v = result.aiVisibility;
  console.error(`🔎 Live søksynlighet: ${v.score}/5 søk funnet`);
}
