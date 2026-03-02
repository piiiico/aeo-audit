/**
 * Analyzes technical SEO and AI-readiness signals
 */
import type { FetchResult } from "../fetcher";

export interface TechnicalResult {
  score: number; // 0-20
  isHttps: boolean;
  loadTimeMs: number;
  hasRobotsTxt: boolean;
  robotsTxtAllowsCrawl: boolean;
  hasSitemapXml: boolean;
  sitemapUrlCount: number;
  hasLlmsTxt: boolean;
  llmsTxtContent: string | null;
  serverHeader: string | null;
  contentType: string | null;
  isResponsive: boolean; // based on viewport meta
  compressedResponse: boolean;
  issues: string[];
  recommendations: string[];
}

export function analyzeTechnical(fetchResult: FetchResult, hasViewport: boolean): TechnicalResult {
  const issues: string[] = [];
  const recommendations: string[] = [];

  const isHttps = fetchResult.finalUrl.startsWith("https://");
  const loadTimeMs = fetchResult.fetchTimeMs;

  // robots.txt
  const hasRobotsTxt = fetchResult.robotsTxt !== null;
  let robotsTxtAllowsCrawl = true;
  if (hasRobotsTxt && fetchResult.robotsTxt) {
    const lines = fetchResult.robotsTxt.toLowerCase().split("\n");
    // Check if all user-agents or specific AI bots are disallowed
    let inAllBlock = false;
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith("user-agent:")) {
        inAllBlock = trimmed.includes("*");
      }
      if (inAllBlock && trimmed === "disallow: /") {
        robotsTxtAllowsCrawl = false;
      }
    }
  }

  // sitemap.xml
  const hasSitemapXml = fetchResult.sitemapXml !== null;
  let sitemapUrlCount = 0;
  if (hasSitemapXml && fetchResult.sitemapXml) {
    const urlMatches = fetchResult.sitemapXml.match(/<loc>/gi);
    sitemapUrlCount = urlMatches?.length || 0;
  }

  // llms.txt
  const hasLlmsTxt = fetchResult.llmsTxt !== null;

  // Headers
  const serverHeader = fetchResult.headers["server"] || null;
  const contentType = fetchResult.headers["content-type"] || null;
  const compressedResponse = !!fetchResult.headers["content-encoding"];

  // Score calculation (out of 20)
  let score = 0;

  // HTTPS (0-3)
  if (isHttps) score += 3;
  else {
    issues.push("Nettsiden bruker HTTP, ikke HTTPS — usikkert og nedgradert i søk");
    recommendations.push("Aktiver HTTPS med SSL-sertifikat");
  }

  // Load time (0-3)
  if (loadTimeMs < 1000) score += 3;
  else if (loadTimeMs < 2000) score += 2;
  else if (loadTimeMs < 3000) score += 1;
  else {
    issues.push(`Treg lastetid (${(loadTimeMs / 1000).toFixed(1)}s) — påvirker brukeropplevelse og indeksering`);
    recommendations.push("Optimaliser lastetid (bilder, caching, CDN)");
  }

  // robots.txt (0-2)
  if (hasRobotsTxt && robotsTxtAllowsCrawl) score += 2;
  else if (hasRobotsTxt && !robotsTxtAllowsCrawl) {
    issues.push("robots.txt blokkerer crawlere — AI-modeller kan ikke indeksere innholdet");
    recommendations.push("Åpne robots.txt for relevante crawlere");
  } else {
    score += 1; // no robots.txt is fine, default is allow
  }

  // sitemap.xml (0-3)
  if (hasSitemapXml && sitemapUrlCount >= 10) score += 3;
  else if (hasSitemapXml && sitemapUrlCount >= 5) score += 2;
  else if (hasSitemapXml) score += 1;
  else {
    recommendations.push("Opprett sitemap.xml — hjelper søkemotorer og AI-crawlere å oppdage alt innhold");
  }

  // llms.txt (0-4) — this is a major AI differentiator
  if (hasLlmsTxt) {
    score += 4;
  } else {
    recommendations.push("Opprett /llms.txt med strukturert info om bedriften — dedikert fil for AI-modeller (ny standard)");
  }

  // Mobile (0-2)
  if (hasViewport) score += 2;
  else {
    issues.push("Mangler viewport-meta — dårlig mobilopplevelse");
    recommendations.push("Legg til <meta name='viewport'> for mobiloptimalisering");
  }

  // Response quality (0-3)
  if (fetchResult.statusCode === 200) score += 2;
  else if (fetchResult.statusCode >= 300 && fetchResult.statusCode < 400) {
    score += 1;
    issues.push(`Redirect (${fetchResult.statusCode}) — kan påvirke indeksering`);
  } else {
    issues.push(`HTTP-status ${fetchResult.statusCode} — nettsiden er utilgjengelig`);
  }
  if (compressedResponse) score += 1;

  return {
    score: Math.min(20, score),
    isHttps,
    loadTimeMs,
    hasRobotsTxt,
    robotsTxtAllowsCrawl,
    hasSitemapXml,
    sitemapUrlCount,
    hasLlmsTxt,
    llmsTxtContent: fetchResult.llmsTxt?.slice(0, 500) || null,
    serverHeader,
    contentType,
    isResponsive: hasViewport,
    compressedResponse,
    issues,
    recommendations,
  };
}
