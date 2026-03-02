/**
 * Generates a markdown AEO audit report
 */
import type { SchemaResult } from "./analyzers/schema";
import type { MetaResult } from "./analyzers/meta";
import type { ContentResult } from "./analyzers/content";
import type { TechnicalResult } from "./analyzers/technical";
import type { AISignalResult } from "./analyzers/ai-signals";
import type { AIVisibilitySearchResult } from "./analyzers/ai-visibility-search";

export interface AuditResult {
  url: string;
  finalUrl: string;
  timestamp: string;
  totalScore: number;
  maxScore: number;
  grade: string;
  schema: SchemaResult;
  meta: MetaResult;
  content: ContentResult;
  technical: TechnicalResult;
  aiSignals: AISignalResult;
  aiVisibility?: AIVisibilitySearchResult; // optional live search visibility
}

function getGrade(score: number): string {
  if (score >= 85) return "A";
  if (score >= 70) return "B";
  if (score >= 55) return "C";
  if (score >= 40) return "D";
  if (score >= 25) return "E";
  return "F";
}

function scoreBar(score: number, max: number): string {
  const pct = Math.round((score / max) * 100);
  const filled = Math.round(pct / 5);
  const empty = 20 - filled;
  return `[${"█".repeat(filled)}${"░".repeat(empty)}] ${score}/${max} (${pct}%)`;
}

function gradeEmoji(grade: string): string {
  const emojis: Record<string, string> = {
    A: "🟢", B: "🟡", C: "🟠", D: "🔴", E: "🔴", F: "⛔",
  };
  return emojis[grade] || "❓";
}

function visibilityEmoji(score: number): string {
  if (score >= 4) return "🟢";
  if (score >= 2) return "🟡";
  if (score >= 1) return "🟠";
  return "🔴";
}

function renderAIVisibilitySection(v: AIVisibilitySearchResult): string {
  if (!v.available) return "";

  const scoreColor = v.score >= 4 ? "✅" : v.score >= 2 ? "⚠️" : "❌";

  return `
---

## 🔎 Live Søksynlighet — ${v.score}/5 søk funnet

${visibilityEmoji(v.score)} **${v.score} av 5 testede søk viser bedriften i topp 10 resultater**

*Dette er hva søkeindeksen AI-assistenter bruker faktisk viser. Kilde: Brave Search (grunnlaget for Perplexity AI).*

| Søk | Synlig | Posisjon |
|-----|--------|----------|
${v.queriesTested.map(q =>
    `| \`${q.query}\` | ${q.found ? "✅ Ja" : "❌ Nei"} | ${q.position ? `#${q.position}` : "—"} |`
  ).join("\n")}

${v.score === 0
    ? "⚠️ **Bedriften dukker ikke opp i noen av de testede søkene.** Dette betyr at AI-assistenter ikke kan finne og anbefale dere basert på disse søkene."
    : v.score === 5
      ? "✅ **Utmerket søksynlighet!** Bedriften er synlig i alle testede søk — AI-assistenter kan finne og anbefale dere."
      : `${scoreColor} Bedriften er synlig i ${v.score}/5 testede søk. ${v.score < 3 ? "Forbedring er mulig." : "God synlighet, med rom for forbedring."}`
  }

${v.issues.length > 0 ? `**Problemer:**\n${v.issues.map(i => `- ❌ ${i}`).join("\n")}` : ""}
${v.recommendations.length > 0 ? `\n**Anbefalinger:**\n${v.recommendations.map(r => `- ${r}`).join("\n")}` : ""}
`;
}

export function generateReport(result: AuditResult): string {
  const { schema, meta, content, technical, aiSignals, aiVisibility } = result;
  const allIssues = [
    ...schema.issues, ...meta.issues, ...content.issues,
    ...technical.issues, ...aiSignals.issues,
    ...(aiVisibility?.issues ?? []),
  ];
  const allRecs = [
    ...schema.recommendations, ...meta.recommendations, ...content.recommendations,
    ...technical.recommendations, ...aiSignals.recommendations,
    ...(aiVisibility?.recommendations ?? []),
  ];

  // Prioritize recommendations: group by impact
  const highPriority = allRecs.filter(r =>
    r.includes("schema") || r.includes("JSON-LD") || r.includes("llms.txt") ||
    r.includes("FAQ") || r.includes("AI") || r.includes("siterer") ||
    r.includes("Kritisk")
  );
  const medPriority = allRecs.filter(r =>
    !highPriority.includes(r) && (
      r.includes("tittel") || r.includes("description") || r.includes("pris") ||
      r.includes("OpenGraph") || r.includes("sitemap") || r.includes("innhold") ||
      r.includes("synlighet")
    )
  );
  const lowPriority = allRecs.filter(r =>
    !highPriority.includes(r) && !medPriority.includes(r)
  );

  const liveSearchNote = aiVisibility?.available
    ? `\n| Live søksynlighet | ${aiVisibility.score}/5 søk | ${aiVisibility.score >= 4 ? "✅ Bra" : aiVisibility.score >= 2 ? "⚠️ Delvis synlig" : "❌ Ikke synlig"} |`
    : "";

  const report = `# AEO-Audit: AI-Synlighetsrapport

**URL:** ${result.url}${result.finalUrl !== result.url ? `\n**Endelig URL:** ${result.finalUrl}` : ""}
**Dato:** ${result.timestamp}
**Verktøy:** Synlig Digital AEO Audit v1.1

---

## ${gradeEmoji(result.grade)} TOTAL SCORE: ${result.totalScore}/100 (Karakter: ${result.grade})

${scoreBar(result.totalScore, 100)}

| Kategori | Score | Vurdering |
|----------|-------|-----------|
| Strukturerte data (Schema.org) | ${scoreBar(schema.score, 25)} | ${schema.score >= 15 ? "✅ Bra" : schema.score >= 8 ? "⚠️ Forbedringspotensial" : "❌ Kritisk"} |
| Meta & SEO-grunnlag | ${scoreBar(meta.score, 15)} | ${meta.score >= 10 ? "✅ Bra" : meta.score >= 5 ? "⚠️ Forbedringspotensial" : "❌ Kritisk"} |
| Innhold & siterbarhet | ${scoreBar(content.score, 25)} | ${content.score >= 15 ? "✅ Bra" : content.score >= 8 ? "⚠️ Forbedringspotensial" : "❌ Kritisk"} |
| Teknisk grunnlag | ${scoreBar(technical.score, 20)} | ${technical.score >= 13 ? "✅ Bra" : technical.score >= 7 ? "⚠️ Forbedringspotensial" : "❌ Kritisk"} |
| AI-signaler & siterbarhet | ${scoreBar(aiSignals.score, 15)} | ${aiSignals.score >= 10 ? "✅ Bra" : aiSignals.score >= 5 ? "⚠️ Forbedringspotensial" : "❌ Kritisk"} |${liveSearchNote}

---

## 1. Strukturerte data — ${schema.score}/25

${schema.jsonLdBlocks.length > 0 ? `**JSON-LD blokker funnet:** ${schema.jsonLdBlocks.length}` : "**Ingen JSON-LD strukturerte data funnet.**"}
${schema.types.length > 0 ? `**Schema-typer:** ${schema.types.join(", ")}` : ""}
${schema.microdata.length > 0 ? `**Microdata:** ${schema.microdata.join(", ")}` : ""}

| Signal | Status |
|--------|--------|
| LocalBusiness/bransjetype | ${schema.hasLocalBusiness ? "✅" : "❌"} |
| Spesifikk type (Dentist, etc.) | ${schema.hasSpecificType ? "✅" : "❌"} |
| AggregateRating | ${schema.hasAggregateRating ? "✅" : "❌"} |
| Åpningstider | ${schema.hasOpeningHours ? "✅" : "❌"} |
| Geo-koordinater | ${schema.hasGeo ? "✅" : "❌"} |
| Kontaktpunkt | ${schema.hasContactPoint ? "✅" : "❌"} |
| FAQPage | ${schema.hasFaqPage ? "✅" : "❌"} |
| Tjenester/tilbud | ${schema.hasService ? "✅" : "❌"} |
| Navngitte personer | ${schema.hasPerson ? "✅" : "❌"} |

---

## 2. Meta & SEO-grunnlag — ${meta.score}/15

| Element | Verdi |
|---------|-------|
| Tittel | ${meta.title ? `"${meta.title}" (${meta.titleLength} tegn)` : "❌ Mangler"} |
| Meta description | ${meta.description ? `"${meta.description.slice(0, 80)}..." (${meta.descriptionLength} tegn)` : "❌ Mangler"} |
| OpenGraph | ${meta.ogTitle ? "✅" : "❌"} title, ${meta.ogDescription ? "✅" : "❌"} desc, ${meta.ogImage ? "✅" : "❌"} image |
| Twitter Card | ${meta.twitterCard ? `✅ ${meta.twitterCard}` : "❌ Mangler"} |
| Canonical URL | ${meta.canonical ? `✅ ${meta.canonical}` : "❌ Mangler"} |
| Språk (lang) | ${meta.language ? `✅ ${meta.language}` : "❌ Mangler"} |
| Viewport | ${meta.viewport ? "✅" : "❌"} |

---

## 3. Innhold & siterbarhet — ${content.score}/25

| Metrikk | Verdi |
|---------|-------|
| Ordtelling | ${content.wordCount.toLocaleString()} ord |
| H1-overskrifter | ${content.h1Count} ${content.h1Count === 1 ? "✅" : content.h1Count === 0 ? "❌" : "⚠️"} |
| H2-overskrifter | ${content.h2Count} |
| H3-overskrifter | ${content.h3Count} |
| Avsnitt | ${content.paragraphCount} (snitt ${content.avgParagraphLength} ord) |
| Lister (ul/ol) | ${content.listCount} |
| Bilder | ${content.imageCount} (${content.imagesWithAlt} med alt-tekst) |
| Lenker | ${content.linkCount} (${content.internalLinks} interne, ${content.externalLinks} eksterne) |
| Innholdstetthet | ${content.contentDensity}% |
${content.hasFaq ? `| FAQ-seksjon | ✅ Funnet |` : `| FAQ-seksjon | ❌ Mangler |`}

${content.faqQuestions.length > 0 ? `**FAQ-spørsmål funnet:**\n${content.faqQuestions.map(q => `- ${q}`).join("\n")}` : ""}

---

## 4. Teknisk grunnlag — ${technical.score}/20

| Signal | Status |
|--------|--------|
| HTTPS | ${technical.isHttps ? "✅" : "❌"} |
| Lastetid | ${(technical.loadTimeMs / 1000).toFixed(1)}s ${technical.loadTimeMs < 2000 ? "✅" : technical.loadTimeMs < 3000 ? "⚠️" : "❌"} |
| robots.txt | ${technical.hasRobotsTxt ? `✅ ${technical.robotsTxtAllowsCrawl ? "(crawling tillatt)" : "⚠️ (blokkerer crawling!)"}` : "ℹ️ Ikke funnet (OK)"} |
| sitemap.xml | ${technical.hasSitemapXml ? `✅ (${technical.sitemapUrlCount} URLer)` : "❌ Mangler"} |
| llms.txt | ${technical.hasLlmsTxt ? "✅ Funnet!" : "❌ Mangler"} |
| Komprimering | ${technical.compressedResponse ? "✅" : "❌"} |
| Mobilvennlig | ${technical.isResponsive ? "✅" : "❌"} |

---

## 5. AI-signaler & siterbarhet — ${aiSignals.score}/15

| Signal | Status |
|--------|--------|
| Bedriftsnavn tydelig | ${aiSignals.businessNameClear ? "✅" : "❌"} |
| Adresse synlig | ${aiSignals.addressOnPage ? "✅" : "❌"} |
| Telefon synlig | ${aiSignals.phoneOnPage ? "✅" : "❌"} |
| E-post synlig | ${aiSignals.emailOnPage ? "✅" : "❌"} |
| Prisinformasjon | ${aiSignals.priceInfo ? "✅" : "❌"} |
| Tjenesteliste | ${aiSignals.serviceList ? "✅" : "❌"} |
| Team/ansatte-info | ${aiSignals.teamInfo ? "✅" : "❌"} |
| Rene URLer | ${aiSignals.hasCleanUrls ? "✅" : "❌"} |
| Semantisk HTML | ${aiSignals.hasSemanticHtml ? "✅" : "❌"} |
| ARIA-attributter | ${aiSignals.hasAriaLabels ? "✅" : "❌"} |

${aiSignals.definitionParagraphs.length > 0 ? `**Siterbare selvbeskrivelser funnet:**\n${aiSignals.definitionParagraphs.map(d => `> "${d.slice(0, 150)}..."`).join("\n")}` : "**Ingen siterbare selvbeskrivelser funnet.** AI-modeller trenger avsnitt som starter med \"Vi er...\", \"Vi tilbyr...\" for å kunne anbefale bedriften."}

${aiVisibility ? renderAIVisibilitySection(aiVisibility) : ""}

---

## ⚠️ Problemer funnet (${allIssues.length})

${allIssues.length > 0 ? allIssues.map((i, idx) => `${idx + 1}. ${i}`).join("\n") : "Ingen kritiske problemer funnet."}

---

## 🎯 Anbefalinger (prioritert)

### Høy prioritet — Direkte AI-synlighet
${highPriority.length > 0 ? highPriority.map(r => `- ${r}`).join("\n") : "✅ Ingen kritiske AI-mangler"}

### Middels prioritet — SEO-grunnlag
${medPriority.length > 0 ? medPriority.map(r => `- ${r}`).join("\n") : "✅ SEO-grunnlag OK"}

### Lavere prioritet — Forbedringer
${lowPriority.length > 0 ? lowPriority.map(r => `- ${r}`).join("\n") : "✅ Ingen ytterligere anbefalinger"}

---

## Om denne rapporten

Denne rapporten er generert av **Synlig Digital** sitt AEO (Answer Engine Optimization) audit-verktøy. Vi analyserer hvordan nettsiden din fremstår for AI-assistenter som ChatGPT, Perplexity, Google AI Overviews og Claude.

**Scoring-modell:**
- **Strukturerte data (25p):** Schema.org/JSON-LD markup, bransjetype, rating, FAQ
- **Meta & SEO (15p):** Titler, beskrivelser, OpenGraph, teknisk SEO-grunnlag
- **Innhold (25p):** Ordmengde, overskriftsstruktur, FAQ, bilder, lenking
- **Teknisk (20p):** HTTPS, hastighet, sitemap, robots.txt, llms.txt, mobil
- **AI-signaler (15p):** Bedriftsinformasjon, siterbarhet, priser, tjenester, semantikk
- **Live søksynlighet:** Faktisk synlighet i søkeindeksen AI-modeller bruker (Brave Search)

**Kontakt:** hei@synligdigital.no | synligdigital.no
`;

  return report;
}

export function computeAudit(
  url: string,
  finalUrl: string,
  schema: SchemaResult,
  meta: MetaResult,
  content: ContentResult,
  technical: TechnicalResult,
  aiSignals: AISignalResult,
  aiVisibility?: AIVisibilitySearchResult,
): AuditResult {
  const totalScore = schema.score + meta.score + content.score + technical.score + aiSignals.score;

  return {
    url,
    finalUrl,
    timestamp: new Date().toISOString().split("T")[0],
    totalScore,
    maxScore: 100,
    grade: getGrade(totalScore),
    schema,
    meta,
    content,
    technical,
    aiSignals,
    aiVisibility,
  };
}
