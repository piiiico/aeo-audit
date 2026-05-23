/**
 * Analyzes AI-specific signals: citeability, entity clarity, answer-readiness
 * This is the "secret sauce" — what makes an AEO audit different from a regular SEO audit
 */
import { parse } from "node-html-parser";

export interface AISignalResult {
  score: number; // 0-15
  // Entity signals
  businessNameClear: boolean;
  addressOnPage: boolean;
  phoneOnPage: boolean;
  emailOnPage: boolean;
  entityCompleteness: number; // 0-4 (name, address, phone, email)
  // Citeability
  definitionParagraphs: string[]; // paragraphs that start with "Vi er...", "X er...", etc.
  directAnswers: string[]; // paragraphs that directly answer likely queries
  priceInfo: boolean;
  serviceList: boolean;
  teamInfo: boolean;
  // AI crawlability
  hasCleanUrls: boolean;
  hasSemanticHtml: boolean; // uses article, section, main, nav, aside
  hasAriaLabels: boolean;
  // HubSpot-informed additions (2025 AEO best practices)
  contentFreshness: boolean;   // signals that content is recently updated (95% of AI citations = recent)
  freshnessSignals: string[];  // detected freshness indicators
  hasAuthorAttribution: boolean; // author name visible — E-E-A-T signal
  hasStatistics: boolean;      // percentages/study data — 30-40% better AI visibility
  hasCitationPhrases: boolean; // "ifølge", "kilde:", etc. — signals trustworthy sourcing
  blocksAiCrawlers: boolean;   // explicitly blocks GPTBot, ClaudeBot, PerplexityBot
  issues: string[];
  recommendations: string[];
}

/**
 * Parse robots.txt into per-user-agent rule groups (RFC 9309 style).
 * Consecutive User-agent lines share the following rule block.
 * A non-empty rule line starts a new "rules section"; the next User-agent line
 * after rules starts a new group.
 */
export function parseRobotsTxt(robotsTxt: string): Map<string, { allow: string[]; disallow: string[] }> {
  const groups = new Map<string, { allow: string[]; disallow: string[] }>();
  let currentAgents: string[] = [];
  let inAgentList = false; // true while accumulating consecutive User-agent lines

  const lines = robotsTxt.split(/\r?\n/);
  for (const rawLine of lines) {
    // Strip inline comments and trim.
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) {
      // Empty line ends current group.
      currentAgents = [];
      inAgentList = false;
      continue;
    }

    const uaMatch = line.match(/^user-agent:\s*(.+)$/i);
    if (uaMatch) {
      const agent = uaMatch[1].trim().toLowerCase();
      if (inAgentList) {
        currentAgents.push(agent);
      } else {
        currentAgents = [agent];
        inAgentList = true;
      }
      if (!groups.has(agent)) groups.set(agent, { allow: [], disallow: [] });
      continue;
    }

    // Any non-UA directive ends the agent-list accumulation.
    inAgentList = false;

    const allowMatch = line.match(/^allow:\s*(.*)$/i);
    if (allowMatch && currentAgents.length > 0) {
      const path = allowMatch[1].trim();
      for (const a of currentAgents) groups.get(a)!.allow.push(path);
      continue;
    }

    const disallowMatch = line.match(/^disallow:\s*(.*)$/i);
    if (disallowMatch && currentAgents.length > 0) {
      const path = disallowMatch[1].trim();
      for (const a of currentAgents) groups.get(a)!.disallow.push(path);
      continue;
    }
    // Sitemap, Crawl-delay, etc. — ignored for blocking analysis.
  }

  return groups;
}

/**
 * Per RFC 9309 + Google's interpretation: a "Disallow: /" rule blocks all paths
 * for that agent, UNLESS an "Allow: /" rule is also present (ties broken toward
 * Allow under Google's longest-match-wins-with-Allow-preference).
 */
function isAgentFullyBlocked(group: { allow: string[]; disallow: string[] } | undefined): boolean {
  if (!group) return false;
  const hasFullBlock = group.disallow.some(d => d === "/");
  if (!hasFullBlock) return false;
  const hasFullAllow = group.allow.some(a => a === "/");
  return !hasFullAllow;
}

/**
 * Returns the list of AI-bot names that are effectively fully blocked.
 * If a bot has its own group, that group's rules apply. Otherwise the bot
 * inherits the `*` (wildcard) group's rules.
 * Note: If the wildcard group fully blocks but a known AI bot has its own
 * Allow:/ entry, that bot is NOT blocked (it's the whole point of bot-specific groups).
 */
export function findBlockedAiBots(robotsTxt: string, aiBotNames: string[]): string[] {
  const groups = parseRobotsTxt(robotsTxt);
  const wildcardBlocked = isAgentFullyBlocked(groups.get("*"));
  const blocked: string[] = [];
  for (const bot of aiBotNames) {
    const own = groups.get(bot);
    if (own) {
      if (isAgentFullyBlocked(own)) blocked.push(bot);
      // own group present and not blocking → explicitly allowed, skip wildcard fallback
    } else if (wildcardBlocked) {
      // No own group; falls under wildcard, which is fully blocking
      // We attribute the block to the wildcard, but only report once.
      // (We'll dedupe below.)
      blocked.push(bot);
    }
  }
  // Collapse to "*" only when the wildcard is the sole blocker AND no AI bot has
  // any explicit own-group override (otherwise the report would obscure exemptions).
  if (blocked.length > 0 && wildcardBlocked) {
    const anyAiBotHasOwnGroup = aiBotNames.some(b => groups.has(b));
    if (!anyAiBotHasOwnGroup) return ["*"];
  }
  return blocked;
}

export function analyzeAISignals(html: string, url: string, robotsTxt?: string | null): AISignalResult {
  const root = parse(html);
  const issues: string[] = [];
  const recommendations: string[] = [];
  const textContent = root.textContent;

  // Entity signals - check if basic business info is visible in text
  const phoneRegex = /(\+47\s?)?\d{2}\s?\d{2}\s?\d{2}\s?\d{2}/;
  const emailRegex = /[\w.-]+@[\w.-]+\.\w{2,}/;
  const addressRegex = /\b\d{4}\s+(stavanger|oslo|bergen|trondheim|tromsø|kristiansand|drammen|fredrikstad|sandnes|bodø|ålesund|haugesund|tønsberg|sarpsborg|skien|porsgrunn|arendal|molde|harstad|narvik|grimstad|kongsberg|lillehammer|hamar|gjøvik|halden|moss|sandefjord|larvik|horten|mandal|flekkefjord|egersund|bryne|leirvik|voss|stryn|florø|førde|sogndal|ulsteinvik|fosnavåg|volda|ørsta|bærum|asker|ski|ås|jessheim|lillestrøm|lørenskog|rælingen|nittedal|kolbotn)\b/i;

  const phoneOnPage = phoneRegex.test(textContent);
  const emailOnPage = emailRegex.test(textContent);
  const addressOnPage = addressRegex.test(textContent);

  // Business name: check if title matches a prominent heading
  const title = root.querySelector("title")?.textContent?.trim() || "";
  const h1 = root.querySelector("h1")?.textContent?.trim() || "";
  const businessNameClear = (title.length > 5 || h1.length > 5);

  const entityCompleteness = [businessNameClear, addressOnPage, phoneOnPage, emailOnPage]
    .filter(Boolean).length;

  // Citeability: find self-descriptive paragraphs
  const paragraphs = root.querySelectorAll("p");
  const definitionParagraphs: string[] = [];
  const directAnswers: string[] = [];

  for (const p of paragraphs) {
    const text = p.textContent.trim();
    if (text.length < 20) continue;

    // Self-defining statements AI models love to cite
    if (/^(vi (er|tilbyr|leverer|spesialiserer)|our |we (are|offer|provide|specialize))/i.test(text)) {
      definitionParagraphs.push(text.slice(0, 200));
    }
    // Direct answer patterns
    if (/^(pris|kost|time|åpningstid|opening|hour|address|adresse|kontakt|contact)/i.test(text) ||
      text.includes("kr") || text.includes("NOK") || text.includes(",-")) {
      directAnswers.push(text.slice(0, 200));
    }
  }

  // Price info
  const priceInfo = /\b\d+[\s.,]?\d*\s*(kr|NOK|,-)\b/i.test(textContent) ||
    !!root.querySelector('[class*="price"], [class*="pris"], [class*="cost"]');

  // Service list
  const serviceList = !!root.querySelector('[class*="service"], [class*="tjeneste"], [class*="behandling"]') ||
    root.querySelectorAll("li").length >= 5;

  // Team info
  const teamInfo = /\b(team|ansatte|våre? (tannleger|leger|ansatte|medarbeidere|spesialister)|our (team|staff|doctors|specialists))\b/i.test(textContent) ||
    !!root.querySelector('[class*="team"], [class*="staff"], [class*="ansatt"]');

  // Clean URLs
  const hasCleanUrls = !url.includes("?page=") && !url.includes("?id=") && !url.includes(".php?");

  // Semantic HTML
  const semanticTags = ["article", "section", "main", "nav", "aside", "header", "footer"];
  const hasSemanticHtml = semanticTags.some(tag => !!root.querySelector(tag));

  // ARIA
  const hasAriaLabels = !!root.querySelector("[aria-label], [role]");

  // Content freshness detection — 95% of ChatGPT citations come from content updated within 10 months
  // "Last updated" dates visible on page increase citation rate 1.8x
  const freshnessSignals: string[] = [];
  const getMeta = (name: string): string | null => {
    const el = root.querySelector(`meta[property="${name}"]`) ||
      root.querySelector(`meta[name="${name}"]`);
    return el?.getAttribute("content") || null;
  };
  const articleModifiedTime = getMeta("article:modified_time") || getMeta("og:updated_time");
  const articlePublishedTime = getMeta("article:published_time") || getMeta("article:published");
  if (articleModifiedTime) freshnessSignals.push(`og:modified=${articleModifiedTime.slice(0, 10)}`);
  if (articlePublishedTime) freshnessSignals.push(`og:published=${articlePublishedTime.slice(0, 10)}`);
  // Schema dateModified/datePublished
  if (html.includes("dateModified")) freshnessSignals.push("schema:dateModified");
  if (html.includes("datePublished")) freshnessSignals.push("schema:datePublished");
  // Visible "sist oppdatert" or similar
  if (/sist oppdatert|oppdatert:|last updated|updated on|publisert:/i.test(textContent)) {
    freshnessSignals.push("visible-date");
  }
  const contentFreshness = freshnessSignals.length >= 1;

  // Author attribution — E-E-A-T signal (author credentials build trust for AI citation)
  const authorMeta = root.querySelector('meta[name="author"]')?.getAttribute("content");
  const hasAuthorSchema = html.includes('"author"') && (html.includes('"Person"') || html.includes('"name"'));
  const hasVisibleAuthor = /skrevet av|forfatter|av .{3,30}\s*\||author:/i.test(textContent);
  const hasAuthorAttribution = !!(authorMeta || hasAuthorSchema || hasVisibleAuthor);

  // Statistics & citation phrases — HubSpot: 30-40% better AI visibility with data and sources
  // Numbers with context (%, kunder, studier) and citation phrases ("ifølge", "kilde:", etc.)
  const hasStatistics = /\b\d+(\.\d+)?\s*(%|prosent)\b/i.test(textContent) ||
    /\b(studie|rapport|undersøkelse|statistikk).{0,60}\d+/i.test(textContent);
  const hasCitationPhrases = /(ifølge|i følge|studier viser|forskning viser|kilde:|basert på|undersøkelser? viser|rapport fra|statistikk fra|publisert av|hentet fra|iht\.|jf\.)/i.test(textContent);

  // AI-specific crawler blocking check — per-user-agent parse (RFC 9309-aligned).
  // The previous regex check matched ANY "Disallow: /<anything>" globally, falsely flagging
  // sites where User-agent: * had "Disallow: /admin/" AND any AI bot was listed with "Allow: /".
  // Verified bug 2026-05-23 on boost.ai: explicit "Allow: /" for every AI bot, but the old
  // check flagged blocked because "Disallow: /admin/" exists under "User-agent: *".
  const aiBotNames = ["gptbot", "chatgpt-user", "claudebot", "claude-web", "perplexitybot",
    "google-extended", "ccbot", "anthropic-ai", "applebot-extended", "cohere-ai",
    "bytespider", "meta-externalagent", "meta-externalfetcher"];
  const blockedAiBots = robotsTxt ? findBlockedAiBots(robotsTxt, aiBotNames) : [];
  const blocksAiCrawlers = blockedAiBots.length > 0;

  // Score calculation (out of 15)
  let score = 0;

  // Entity completeness (0-4)
  score += entityCompleteness;
  if (entityCompleteness < 3) {
    issues.push(`Ufullstendig bedriftsinformasjon på siden (${entityCompleteness}/4: navn, adresse, tlf, e-post)`);
    recommendations.push("Vis tydelig firmanavn, adresse, telefon og e-post — AI trenger dette for å anbefale");
  }

  // Citeability (0-4)
  if (definitionParagraphs.length >= 2) score += 2;
  else if (definitionParagraphs.length >= 1) score += 1;
  else {
    recommendations.push('Skriv selvbeskrivende avsnitt som starter med "Vi er..." / "Vi tilbyr..." — dette er det AI siterer');
  }

  if (directAnswers.length >= 2) score += 2;
  else if (directAnswers.length >= 1) score += 1;
  else {
    recommendations.push("Publiser priser, åpningstider og adresse i ren tekst — AI må finne dette for å anbefale");
  }

  // Service/price/team signals (0-3)
  if (priceInfo) score += 1;
  else recommendations.push("Publiser priser/priseksempler — AI-modeller siterer priser i anbefalinger");

  if (serviceList) score += 1;
  else recommendations.push("Lag en tydelig tjenesteliste — strukturert innhold som AI kan trekke ut");

  if (teamInfo) score += 1;
  else recommendations.push("Presenter teamet med navn og spesialisering — individuell synlighet i AI-søk");

  // Technical AI signals (0-2, reduced to make room for new signals)
  if (hasCleanUrls) score += 1;
  else issues.push("Query-parameter-URLer er ugunstige for AI-indeksering");

  if (hasSemanticHtml) score += 1;
  else recommendations.push("Bruk semantisk HTML (article, section, main) — letter AI sin forståelse av sidestruktur");

  // Content freshness (0-2) — 95% of AI citations = content updated within 10 months
  if (contentFreshness) score += 2;
  else {
    recommendations.push("Legg til synlig «Sist oppdatert»-dato og article:modified_time meta-tag — ferskhet øker AI-sitering 1.8x");
  }

  // AI crawler access (check for problematic blocking)
  if (blocksAiCrawlers) {
    const botList = blockedAiBots.map(b => b === "*" ? "alle (User-agent: *)" : b).join(", ");
    issues.push(`robots.txt blokkerer AI-crawlere (${botList}) — innholdet er usynlig for disse AI-modellene`);
    recommendations.push("Fjern blokkering av AI-crawlere i robots.txt for å gjenvinne AI-synlighet");
  }

  // Author attribution (0-1) — E-E-A-T signal boosts trust for AI citing your content
  if (hasAuthorAttribution) score += 1;
  else {
    recommendations.push("Legg til tydelig forfattertilskrivning (meta author + «Skrevet av»-tekst) — E-E-A-T signal øker troverdighet hos AI");
  }

  // Statistics & citation phrases (0-2) — HubSpot: 30-40% better AI visibility
  if (hasStatistics && hasCitationPhrases) score += 2;
  else if (hasStatistics || hasCitationPhrases) score += 1;
  else {
    recommendations.push("Legg til statistikk og kildehenvisninger ('ifølge...', 'studier viser...') — øker AI-synlighet med 30-40% ifølge HubSpot");
  }

  return {
    score: Math.min(15, score),
    businessNameClear,
    addressOnPage,
    phoneOnPage,
    emailOnPage,
    entityCompleteness,
    definitionParagraphs,
    directAnswers,
    priceInfo,
    serviceList,
    teamInfo,
    hasCleanUrls,
    hasSemanticHtml,
    hasAriaLabels,
    contentFreshness,
    freshnessSignals,
    hasAuthorAttribution,
    hasStatistics,
    hasCitationPhrases,
    blocksAiCrawlers,
    issues,
    recommendations,
  };
}
