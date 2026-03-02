#!/usr/bin/env bun
/**
 * AEO Audit Batch Mode — audit multiple URLs at once
 *
 * Usage:
 *   bun run src/batch.ts <url1> <url2> ... [--output-dir <dir>]
 *
 * Examples:
 *   bun run src/batch.ts colosseumdental.no tannforum.no --output-dir /workspace/money/aeo/audits/
 */

import { fetchSite } from "./fetcher";
import { analyzeSchema } from "./analyzers/schema";
import { analyzeMeta } from "./analyzers/meta";
import { analyzeContent } from "./analyzers/content";
import { analyzeTechnical } from "./analyzers/technical";
import { analyzeAISignals } from "./analyzers/ai-signals";
import { computeAudit, generateReport, type AuditResult } from "./report";
import { mkdirSync } from "fs";

const args = process.argv.slice(2);
const outputDirIdx = args.indexOf("--output-dir");
const outputDir = outputDirIdx >= 0 ? args[outputDirIdx + 1] : null;
const urls = args.filter((a, i) => !a.startsWith("--") && (i === 0 || args[i - 1] !== "--output-dir"));

if (urls.length === 0) {
  console.error("Bruk: bun run src/batch.ts <url1> <url2> ... [--output-dir <dir>]");
  process.exit(1);
}

if (outputDir) {
  mkdirSync(outputDir, { recursive: true });
}

async function auditUrl(url: string): Promise<AuditResult | null> {
  try {
    const fetchResult = await fetchSite(url);
    if (fetchResult.statusCode === 0) return null;

    const schema = analyzeSchema(fetchResult.html);
    const meta = analyzeMeta(fetchResult.html);
    const content = analyzeContent(fetchResult.html, fetchResult.finalUrl);
    const technical = analyzeTechnical(fetchResult, meta.viewport);
    const aiSignals = analyzeAISignals(fetchResult.html, fetchResult.finalUrl);

    return computeAudit(fetchResult.url, fetchResult.finalUrl, schema, meta, content, technical, aiSignals);
  } catch (e) {
    console.error(`❌ Feil ved audit av ${url}: ${e}`);
    return null;
  }
}

console.error(`\n🔍 Starter batch-audit av ${urls.length} nettsider...\n`);

const results: { url: string; result: AuditResult | null }[] = [];

for (const url of urls) {
  console.error(`  → ${url}...`);
  const result = await auditUrl(url);
  results.push({ url, result });

  if (result && outputDir) {
    const filename = url.replace(/^https?:\/\//, "").replace(/[^a-zA-Z0-9.-]/g, "_");
    const report = generateReport(result);
    await Bun.write(`${outputDir}/${filename}.md`, report);
    console.error(`    ✅ ${result.totalScore}/100 (${result.grade}) → ${outputDir}/${filename}.md`);
  } else if (result) {
    console.error(`    ✅ ${result.totalScore}/100 (${result.grade})`);
  } else {
    console.error(`    ❌ Utilgjengelig`);
  }
}

// Summary table
console.log("\n## Batch AEO-Audit Sammendrag\n");
console.log("| Nettside | Score | Karakter | Schema | Meta | Innhold | Teknisk | AI-signaler |");
console.log("|----------|-------|----------|--------|------|---------|---------|-------------|");

for (const { url, result } of results) {
  if (result) {
    console.log(`| ${url} | **${result.totalScore}/100** | ${result.grade} | ${result.schema.score}/25 | ${result.meta.score}/15 | ${result.content.score}/25 | ${result.technical.score}/20 | ${result.aiSignals.score}/15 |`);
  } else {
    console.log(`| ${url} | — | — | — | — | — | — | — |`);
  }
}

console.log("");
