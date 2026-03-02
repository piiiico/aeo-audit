/**
 * Live AI Visibility Analyzer
 *
 * Tests actual search engine visibility by running 5 Norwegian queries via Brave Search.
 * Brave Search is the index underlying Perplexity AI — if your business appears here,
 * AI assistants can find and recommend you.
 *
 * This is the differentiating feature vs HubSpot Website Grader:
 * - HubSpot: shows technical readiness score
 * - Synlig Digital: shows ACTUAL visibility in the search index AI models use
 */

export interface AIVisibilitySearchResult {
  available: boolean;        // false if no BRAVE_API_KEY in env
  score: number;             // 0-5 (number of queries where business appears in top 10)
  queriesTested: QueryResult[];
  domainTested: string;
  companyNameTested: string | null;
  issues: string[];
  recommendations: string[];
}

interface QueryResult {
  query: string;
  found: boolean;
  position: number | null;  // 1-based, null if not found
  topResult: string | null; // first result URL for context
}

interface BraveWebResult {
  url: string;
  title?: string;
}

interface BraveSearchResponse {
  web?: {
    results?: BraveWebResult[];
  };
}

/**
 * Infer a business type keyword from schema types
 */
function inferBusinessTypeFromSchema(schemaTypes: string[]): string | null {
  const typeMap: Record<string, string> = {
    Dentist: "tannlege",
    DentalClinic: "tannklinikk",
    LegalService: "advokat",
    Attorney: "advokat",
    Lawyer: "advokat",
    LawFirm: "advokatfirma",
    Electrician: "elektriker",
    Plumber: "rørlegger",
    HVACBusiness: "vvs",
    AccountingService: "regnskapsfører",
    FinancialService: "regnskapstjeneste",
    RealEstateAgent: "eiendomsmegler",
    MedicalClinic: "lege",
    Physiotherapist: "fysioterapeut",
    Restaurant: "restaurant",
    Store: "butikk",
    LocalBusiness: null, // too generic
  };

  for (const type of schemaTypes) {
    const mapped = typeMap[type];
    if (mapped) return mapped;
  }
  return null;
}

/**
 * Infer business type from page text content using keyword matching
 * Requires 2+ occurrences to avoid false positives from mentions in case studies etc.
 */
function inferBusinessTypeFromContent(pageText: string): string | null {
  const lower = pageText.toLowerCase();
  // Count occurrences helper
  const count = (kw: string) => (lower.match(new RegExp(kw, "g")) ?? []).length;
  // Order matters: more specific terms first
  const contentKeywords: Array<[string, string]> = [
    ["tannlege", "tannlege"],
    ["tannklinikk", "tannklinikk"],
    ["advokatfirma", "advokatfirma"],
    ["advokatfullmektig", "advokat"],
    ["advokat", "advokat"],
    ["jurist", "advokat"],
    ["juridisk", "advokat"],
    ["familierett", "advokat"],
    ["arbeidsrett", "advokat"],
    ["elektriker", "elektriker"],
    ["elektroinstallasjon", "elektriker"],
    ["rørlegger", "rørlegger"],
    ["vvs", "rørlegger"],
    ["regnskapsfører", "regnskapsfører"],
    ["regnskapskontor", "regnskapsfører"],
    ["regnskap", "regnskapsfører"],
    ["eiendomsmegler", "eiendomsmegler"],
    ["boligsalg", "eiendomsmegler"],
    ["fysioterapeut", "fysioterapeut"],
    ["fysioterapi", "fysioterapeut"],
    ["lege", "lege"],
    ["legekontor", "lege"],
    ["restaurant", "restaurant"],
    ["hotell", "hotell"],
    ["frisør", "frisør"],
    ["bilverksted", "bilverksted"],
    ["forsikring", "forsikring"],
  ];

  for (const [keyword, type] of contentKeywords) {
    if (count(keyword) >= 2) return type;
  }
  return null;
}

/**
 * Infer business type from schema or page content
 */
function inferBusinessType(schemaTypes: string[], pageText?: string): string | null {
  return inferBusinessTypeFromSchema(schemaTypes) ??
    (pageText ? inferBusinessTypeFromContent(pageText) : null);
}

/**
 * Extract city from schema or content hints
 * Looks for common Norwegian city patterns in the text
 */
function extractCity(schemaData: any[]): string | null {
  for (const block of schemaData) {
    const addr = block.address || block["schema:address"];
    if (addr) {
      const city = addr.addressLocality || addr["schema:addressLocality"];
      if (city && typeof city === "string") return city;
    }
  }
  return null;
}

/**
 * Normalize a domain for comparison (removes www., protocol)
 */
function normalizeDomain(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0].toLowerCase();
}

/**
 * Run a single Brave Search query and check if domain appears in results
 */
async function searchBrave(
  query: string,
  targetDomain: string,
  apiKey: string,
): Promise<QueryResult> {
  try {
    const params = new URLSearchParams({
      q: query,
      count: "10",
      country: "no",
      search_lang: "no",
      ui_lang: "nb-NO",
    });

    const resp = await fetch(
      `https://api.search.brave.com/res/v1/web/search?${params}`,
      {
        headers: {
          "Accept": "application/json",
          "Accept-Encoding": "gzip",
          "X-Subscription-Token": apiKey,
        },
        signal: AbortSignal.timeout(10_000),
      },
    );

    if (!resp.ok) {
      return { query, found: false, position: null, topResult: null };
    }

    const data: BraveSearchResponse = await resp.json();
    const results = data.web?.results ?? [];

    const topResult = results[0]?.url ?? null;

    for (let i = 0; i < results.length; i++) {
      const resultDomain = normalizeDomain(results[i].url ?? "");
      if (resultDomain === targetDomain || resultDomain.endsWith("." + targetDomain)) {
        return { query, found: true, position: i + 1, topResult };
      }
    }

    return { query, found: false, position: null, topResult };
  } catch {
    return { query, found: false, position: null, topResult: null };
  }
}

/**
 * Generate 5 relevant Norwegian search queries for a business
 */
function generateQueries(
  domain: string,
  companyName: string | null,
  businessType: string | null,
  city: string | null,
): string[] {
  const queries: string[] = [];
  const loc = city ?? "Stavanger"; // default to Stavanger for our target market
  const type = businessType;
  const name = companyName;

  // Query 1: Direct company name search
  if (name) {
    queries.push(name);
  } else {
    queries.push(domain.replace(/\.(no|com|org|net)$/, ""));
  }

  // Query 2: Company + city
  if (name && city) {
    queries.push(`${name} ${city}`);
  } else if (type) {
    queries.push(`${type} ${loc}`);
  } else {
    queries.push(`${domain} ${loc}`);
  }

  // Query 3: "beste [type] i [city]"
  if (type) {
    queries.push(`beste ${type} i ${loc}`);
  } else if (name) {
    queries.push(`${name} anmeldelser`);
  } else {
    queries.push(`anbefalt ${loc}`);
  }

  // Query 4: "[type] [city] anbefaling" or service-specific
  if (type) {
    queries.push(`${type} ${loc} anbefaling`);
  } else {
    queries.push(`${domain} anmeldelse`);
  }

  // Query 5: "[type] [city] erfaring" or generic
  if (type && name) {
    queries.push(`${type} ${loc} erfaring`);
  } else if (name) {
    queries.push(`${name} tjenester`);
  } else {
    queries.push(`${type ?? "bedrift"} ${loc}`);
  }

  // Deduplicate and limit to 5
  return [...new Set(queries)].slice(0, 5);
}

/**
 * Main analyzer — runs 5 Brave Search queries and checks visibility
 */
export async function analyzeAIVisibilitySearch(
  domain: string,
  companyName: string | null,
  schemaTypes: string[],
  schemaData: any[],
  pageText?: string,
): Promise<AIVisibilitySearchResult> {
  const apiKey = process.env.BRAVE_API_KEY ?? Bun.env.BRAVE_API_KEY;

  if (!apiKey) {
    return {
      available: false,
      score: 0,
      queriesTested: [],
      domainTested: domain,
      companyNameTested: companyName,
      issues: [],
      recommendations: [],
    };
  }

  const normalizedDomain = normalizeDomain(domain);
  const businessType = inferBusinessType(schemaTypes, pageText);
  const city = extractCity(schemaData);

  const queries = generateQueries(normalizedDomain, companyName ?? null, businessType, city);

  // Run all queries in parallel
  const results = await Promise.all(
    queries.map(q => searchBrave(q, normalizedDomain, apiKey)),
  );

  const found = results.filter(r => r.found);
  const score = found.length; // 0-5

  const issues: string[] = [];
  const recommendations: string[] = [];

  if (score === 0) {
    issues.push(`Bedriften dukker ikke opp i søkeresultatene vi testet (0/${queries.length} søk)`);
    recommendations.push("Kritisk: Bedriften er ikke synlig i søkeindeksen som AI-modeller bruker. Strukturerte data og innhold er nødvendig.");
  } else if (score <= 2) {
    issues.push(`Begrenset søkesynlighet: funnet i ${score}/${queries.length} søk`);
    recommendations.push(`Forbedre AI-synlighet: bedriften er synlig i bare ${score} av ${queries.length} tester. Schema-markup og dedikert innhold per tjeneste vil hjelpe.`);
  } else if (score <= 4) {
    recommendations.push(`God synlighet i ${score}/${queries.length} søk — men rom for forbedring. Legg til FAQPage og tjeneste-schema for høyere dekning.`);
  }

  if (!businessType && score < 5) {
    issues.push("Ingen bransjespesifikk schema-type funnet — AI kan ikke kategorisere bedriften riktig");
  }

  return {
    available: true,
    score,
    queriesTested: results,
    domainTested: normalizedDomain,
    companyNameTested: companyName,
    issues,
    recommendations,
  };
}
