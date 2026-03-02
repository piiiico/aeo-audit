/**
 * Analyzes meta tags, OpenGraph, Twitter Cards, and basic SEO signals
 */
import { parse } from "node-html-parser";

export interface MetaResult {
  score: number; // 0-15
  title: string | null;
  titleLength: number;
  description: string | null;
  descriptionLength: number;
  ogTitle: string | null;
  ogDescription: string | null;
  ogImage: string | null;
  ogType: string | null;
  twitterCard: string | null;
  canonical: string | null;
  language: string | null;
  viewport: boolean;
  charset: boolean;
  favicon: boolean;
  issues: string[];
  recommendations: string[];
}

export function analyzeMeta(html: string): MetaResult {
  const root = parse(html);
  const issues: string[] = [];
  const recommendations: string[] = [];

  const getMeta = (name: string): string | null => {
    const el = root.querySelector(`meta[name="${name}"]`) ||
      root.querySelector(`meta[property="${name}"]`);
    return el?.getAttribute("content") || null;
  };

  const title = root.querySelector("title")?.textContent?.trim() || null;
  const titleLength = title?.length || 0;
  const description = getMeta("description");
  const descriptionLength = description?.length || 0;

  const ogTitle = getMeta("og:title");
  const ogDescription = getMeta("og:description");
  const ogImage = getMeta("og:image");
  const ogType = getMeta("og:type");
  const twitterCard = getMeta("twitter:card");

  const canonicalEl = root.querySelector('link[rel="canonical"]');
  const canonical = canonicalEl?.getAttribute("href") || null;

  const htmlTag = root.querySelector("html");
  const language = htmlTag?.getAttribute("lang") || null;

  const viewport = !!root.querySelector('meta[name="viewport"]');
  const charset = !!root.querySelector('meta[charset]') ||
    html.toLowerCase().includes('charset=');
  const favicon = !!root.querySelector('link[rel="icon"]') ||
    !!root.querySelector('link[rel="shortcut icon"]');

  // Score calculation (out of 15)
  let score = 0;

  // Title (0-3)
  if (title) {
    score += 1;
    if (titleLength >= 30 && titleLength <= 65) score += 2;
    else if (titleLength > 0) {
      score += 1;
      if (titleLength < 30) issues.push(`Tittel for kort (${titleLength} tegn, anbefalt 30-65)`);
      if (titleLength > 65) issues.push(`Tittel for lang (${titleLength} tegn, anbefalt 30-65)`);
    }
  } else {
    issues.push("Mangler <title> tag");
    recommendations.push("Legg til beskrivende tittel med stedsnavn og tjeneste");
  }

  // Description (0-3)
  if (description) {
    score += 1;
    if (descriptionLength >= 120 && descriptionLength <= 160) score += 2;
    else if (descriptionLength > 0) {
      score += 1;
      if (descriptionLength < 120) issues.push(`Meta description for kort (${descriptionLength} tegn, anbefalt 120-160)`);
      if (descriptionLength > 160) issues.push(`Meta description for lang (${descriptionLength} tegn, anbefalt 120-160)`);
    }
  } else {
    issues.push("Mangler meta description");
    recommendations.push("Legg til meta description med nøkkelord og verdiforslag");
  }

  // OpenGraph (0-3)
  const ogCount = [ogTitle, ogDescription, ogImage, ogType].filter(Boolean).length;
  if (ogCount >= 3) score += 3;
  else if (ogCount >= 1) {
    score += 1;
    issues.push(`Ufullstendig OpenGraph (${ogCount}/4 tags)`);
  } else {
    recommendations.push("Legg til OpenGraph tags (og:title, og:description, og:image) for deling og AI-kontekst");
  }

  // Twitter Card (0-1)
  if (twitterCard) score += 1;

  // Canonical (0-1)
  if (canonical) score += 1;
  else recommendations.push("Legg til canonical URL for å unngå duplikatinnhold");

  // Language (0-1)
  if (language) score += 1;
  else {
    issues.push("Mangler lang-attributt på <html>");
    recommendations.push('Legg til lang="nb" eller lang="no" på <html>');
  }

  // Viewport (0-1)
  if (viewport) score += 1;
  else issues.push("Mangler viewport meta — dårlig mobilopplevelse");

  // Favicon (0-1)
  if (favicon) score += 1;

  return {
    score: Math.min(15, score),
    title, titleLength,
    description, descriptionLength,
    ogTitle, ogDescription, ogImage, ogType,
    twitterCard, canonical, language,
    viewport, charset, favicon,
    issues, recommendations,
  };
}
