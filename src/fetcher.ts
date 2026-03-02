/**
 * Fetches a URL and related resources (robots.txt, sitemap.xml, llms.txt)
 */

export interface FetchResult {
  url: string;
  finalUrl: string;
  html: string;
  statusCode: number;
  headers: Record<string, string>;
  robotsTxt: string | null;
  sitemapXml: string | null;
  llmsTxt: string | null;
  fetchTimeMs: number;
}

const UA = "Mozilla/5.0 (compatible; AEO-Audit/1.0; +https://synligdigital.no)";

async function fetchWithTimeout(url: string, timeoutMs = 10000): Promise<Response | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, {
      headers: { "User-Agent": UA },
      signal: controller.signal,
      redirect: "follow",
    });
    clearTimeout(timer);
    return res;
  } catch {
    return null;
  }
}

async function fetchText(url: string): Promise<string | null> {
  const res = await fetchWithTimeout(url, 8000);
  if (!res || !res.ok) return null;
  return res.text();
}

export async function fetchSite(url: string): Promise<FetchResult> {
  const start = performance.now();

  // Normalize URL
  if (!url.startsWith("http")) url = "https://" + url;
  const urlObj = new URL(url);
  const origin = urlObj.origin;

  // Fetch main page + auxiliaries in parallel
  const [mainRes, robotsTxt, sitemapXml, llmsTxt] = await Promise.all([
    fetchWithTimeout(url),
    fetchText(`${origin}/robots.txt`),
    fetchText(`${origin}/sitemap.xml`),
    fetchText(`${origin}/llms.txt`),
  ]);

  const html = mainRes ? await mainRes.text() : "";
  const headers: Record<string, string> = {};
  if (mainRes) {
    mainRes.headers.forEach((v, k) => { headers[k] = v; });
  }

  return {
    url,
    finalUrl: mainRes?.url || url,
    html,
    statusCode: mainRes?.status || 0,
    headers,
    robotsTxt,
    sitemapXml,
    llmsTxt,
    fetchTimeMs: Math.round(performance.now() - start),
  };
}
