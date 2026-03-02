/**
 * Analyzes content structure: headings, word count, FAQ potential, citeability
 */
import { parse, type HTMLElement } from "node-html-parser";

export interface ContentResult {
  score: number; // 0-25
  wordCount: number;
  headings: { level: number; text: string }[];
  h1Count: number;
  h2Count: number;
  h3Count: number;
  hasH1: boolean;
  hasFaq: boolean;
  faqQuestions: string[];
  questionHeadingCount: number; // H2/H3 that start with question words — AEO signal
  hasTables: boolean;           // Comparison tables — positive AEO signal
  directAnswerParagraphs: number; // 40-80 word paragraphs anywhere on page
  headingsWithAnswerBlocks: number; // H2/H3 headings with 40-60 word first paragraph
  answerBlockCoverage: number;     // ratio: headingsWithAnswerBlocks / totalH2H3
  paragraphCount: number;
  avgParagraphLength: number;
  listCount: number;
  imageCount: number;
  imagesWithAlt: number;
  imagesWithoutAlt: number;
  linkCount: number;
  internalLinks: number;
  externalLinks: number;
  contentDensity: number; // text-to-html ratio
  issues: string[];
  recommendations: string[];
}

function extractText(el: HTMLElement): string {
  // Remove script and style
  el.querySelectorAll("script, style, noscript").forEach(s => s.remove());
  return el.textContent.replace(/\s+/g, " ").trim();
}

export function analyzeContent(html: string, url: string): ContentResult {
  const root = parse(html);
  const issues: string[] = [];
  const recommendations: string[] = [];

  // Remove non-content elements for text analysis
  const body = root.querySelector("body") || root;
  const textContent = extractText(parse(body.outerHTML)); // clone to not mutate
  const words = textContent.split(/\s+/).filter(w => w.length > 1);
  const wordCount = words.length;

  // Headings
  const headings: { level: number; text: string }[] = [];
  for (let i = 1; i <= 6; i++) {
    root.querySelectorAll(`h${i}`).forEach(h => {
      headings.push({ level: i, text: h.textContent.trim().slice(0, 100) });
    });
  }
  const h1Count = headings.filter(h => h.level === 1).length;
  const h2Count = headings.filter(h => h.level === 2).length;
  const h3Count = headings.filter(h => h.level === 3).length;

  // FAQ detection
  const htmlLower = html.toLowerCase();
  const hasFaq = htmlLower.includes("faq") ||
    htmlLower.includes("spørsmål") ||
    htmlLower.includes("vanlige spørsmål") ||
    htmlLower.includes("frequently asked") ||
    headings.some(h => /faq|spørsmål|q&a/i.test(h.text));

  const faqQuestions: string[] = [];
  // Look for question-like headings (H2/H3 as direct AI-citable questions)
  const questionPattern = /^(hva|hvordan|hvorfor|når|hvor|hvem|kan|bør|er det|hva koster|what|how|why|when|where|who|does|is|are|will|should)/i;
  headings.forEach(h => {
    if (h.text.includes("?") || questionPattern.test(h.text)) {
      faqQuestions.push(h.text);
    }
  });

  // Question headings at H2/H3 level specifically — these are prime AEO targets
  const questionHeadingCount = headings.filter(h =>
    (h.level === 2 || h.level === 3) &&
    (h.text.includes("?") || questionPattern.test(h.text))
  ).length;

  // Tables — comparison tables are a strong AEO signal (structured data AI can extract)
  const hasTables = root.querySelectorAll("table").length > 0;

  // Direct answer paragraphs (40-80 words) — the "answer block" pattern HubSpot identifies
  // These appear at the start of sections before elaboration and are prime citation material
  const directAnswerParagraphs = Array.from(root.querySelectorAll("p")).filter(p => {
    const words = p.textContent.trim().split(/\s+/).length;
    return words >= 40 && words <= 80;
  }).length;

  // Heading answer block coverage: % of H2/H3s followed directly by a 40-60 word paragraph
  // HubSpot: AI systems extract exactly these "answer blocks" placed under headings
  const allHeadingsAndParas = root.querySelectorAll("h2, h3, p");
  let headingsWithAnswerBlocks = 0;
  for (let i = 0; i < allHeadingsAndParas.length - 1; i++) {
    const el = allHeadingsAndParas[i];
    const tag = el.tagName?.toLowerCase();
    if (tag === "h2" || tag === "h3") {
      const nextEl = allHeadingsAndParas[i + 1];
      if (nextEl?.tagName?.toLowerCase() === "p") {
        const wc = nextEl.textContent.trim().split(/\s+/).filter(w => w.length > 0).length;
        if (wc >= 40 && wc <= 60) {
          headingsWithAnswerBlocks++;
        }
      }
    }
  }
  const totalH2H3 = h2Count + h3Count;
  const answerBlockRatio = totalH2H3 > 0 ? headingsWithAnswerBlocks / totalH2H3 : 0;

  // Paragraphs
  const paragraphs = root.querySelectorAll("p");
  const paragraphCount = paragraphs.length;
  const paragraphLengths = paragraphs.map(p => p.textContent.trim().split(/\s+/).length);
  const avgParagraphLength = paragraphLengths.length > 0
    ? Math.round(paragraphLengths.reduce((a, b) => a + b, 0) / paragraphLengths.length)
    : 0;

  // Lists
  const listCount = root.querySelectorAll("ul, ol").length;

  // Images
  const images = root.querySelectorAll("img");
  const imageCount = images.length;
  const imagesWithAlt = images.filter(img => {
    const alt = img.getAttribute("alt");
    return alt && alt.trim().length > 0;
  }).length;
  const imagesWithoutAlt = imageCount - imagesWithAlt;

  // Links
  const links = root.querySelectorAll("a[href]");
  const linkCount = links.length;
  let internalLinks = 0;
  let externalLinks = 0;
  const urlHost = new URL(url).hostname;
  links.forEach(l => {
    const href = l.getAttribute("href") || "";
    if (href.startsWith("/") || href.startsWith("#") || href.includes(urlHost)) {
      internalLinks++;
    } else if (href.startsWith("http")) {
      externalLinks++;
    }
  });

  // Content density (text-to-HTML ratio)
  const contentDensity = html.length > 0
    ? Math.round((textContent.length / html.length) * 100)
    : 0;

  // Score calculation (out of 25)
  let score = 0;

  // Word count (0-5)
  if (wordCount >= 1000) score += 5;
  else if (wordCount >= 500) score += 3;
  else if (wordCount >= 200) score += 2;
  else if (wordCount >= 50) score += 1;
  else {
    issues.push(`Svært lite innhold (${wordCount} ord)`);
    recommendations.push("Øk innholdet til minimum 500 ord med relevant, beskrivende tekst");
  }

  // Heading structure (0-5)
  if (h1Count === 1) score += 2;
  else if (h1Count === 0) {
    issues.push("Mangler H1-overskrift");
    recommendations.push("Legg til én tydelig H1 med stedsnavn og hovedtjeneste");
  } else {
    issues.push(`Flere H1-overskrifter (${h1Count}) — bør kun ha én`);
  }

  if (h2Count >= 3) score += 2;
  else if (h2Count >= 1) score += 1;
  else {
    issues.push("Mangler H2-overskrifter for seksjonsinndeling");
    recommendations.push("Bruk H2 for tjenester, om oss, FAQ etc.");
  }

  if (h3Count >= 2) score += 1;

  // FAQ content (0-4)
  if (hasFaq && faqQuestions.length >= 3) score += 4;
  else if (hasFaq || faqQuestions.length >= 1) score += 2;
  else {
    recommendations.push("Legg til FAQ-seksjon med vanlige spørsmål — AI-modeller siterer FAQ direkte");
  }

  // Paragraph structure (0-3)
  if (paragraphCount >= 10 && avgParagraphLength >= 15 && avgParagraphLength <= 100) score += 3;
  else if (paragraphCount >= 5) score += 2;
  else if (paragraphCount >= 2) score += 1;
  else {
    issues.push("For lite avsnittsinndeling — vanskelig for AI å sitere");
    recommendations.push("Del innholdet i tydelige avsnitt med semantisk <p>-tagger");
  }

  // Images with alt text (0-2)
  if (imageCount > 0 && imagesWithAlt === imageCount) score += 2;
  else if (imagesWithAlt > 0) score += 1;
  if (imagesWithoutAlt > 0) {
    issues.push(`${imagesWithoutAlt} av ${imageCount} bilder mangler alt-tekst`);
  }

  // Lists (0-2)
  if (listCount >= 3) score += 2;
  else if (listCount >= 1) score += 1;
  else {
    recommendations.push("Bruk punktlister for tjenester, fordeler, priser — strukturert innhold scorer bedre");
  }

  // Question headings (0-2) — H2/H3 that mirror how users ask AI questions
  // Pages with FAQPage schema + question headings are 3.2x more likely in AI Overviews
  if (questionHeadingCount >= 4) score += 2;
  else if (questionHeadingCount >= 2) score += 1;
  else {
    recommendations.push("Legg til H2/H3-overskrifter i spørsmålsformat (\"Hva koster...\", \"Hvordan fungerer...\") — AI siterer spørsmålsbaserte overskrifter 3x hyppigere");
  }

  // Tables (0-1) — comparison tables are strong AEO signals
  if (hasTables) score += 1;

  // Answer blocks under headings (0-2) — % of H2/H3 headings followed by 40-60 word paragraphs
  // HubSpot: AI systems extract exactly these concise answer blocks placed directly under headings
  if (answerBlockRatio > 0.5) score += 2;
  else if (answerBlockRatio > 0.25 || directAnswerParagraphs >= 1) score += 1;
  else {
    recommendations.push("Skriv konsise avsnitt på 40-60 ord rett under H2/H3-overskrifter — dette er formatet AI siterer oftest");
  }

  // Content density (0-1, reduced to make room for new checks)
  if (contentDensity >= 25) score += 1;
  else if (contentDensity < 10) {
    issues.push(`Lav innholdstetthet (${contentDensity}%) — mye kode, lite tekst`);
  }

  // Internal linking (0-1, reduced to make room for new checks)
  if (internalLinks >= 10) score += 1;
  else if (internalLinks < 3) {
    recommendations.push("Øk intern lenking mellom tjenestesider — hjelper AI å forstå nettstedstrukturen");
  }

  return {
    score: Math.min(25, score),
    wordCount,
    headings,
    h1Count, h2Count, h3Count,
    hasH1: h1Count > 0,
    hasFaq,
    faqQuestions,
    questionHeadingCount,
    hasTables,
    directAnswerParagraphs,
    headingsWithAnswerBlocks,
    answerBlockCoverage: answerBlockRatio,
    paragraphCount,
    avgParagraphLength,
    listCount,
    imageCount, imagesWithAlt, imagesWithoutAlt,
    linkCount, internalLinks, externalLinks,
    contentDensity,
    issues,
    recommendations,
  };
}
