/**
 * Analyzes schema.org / JSON-LD structured data
 */
import { parse, type HTMLElement } from "node-html-parser";

export interface SchemaResult {
  score: number; // 0-25
  jsonLdBlocks: any[];
  types: string[];
  hasLocalBusiness: boolean;
  hasSpecificType: boolean; // Dentist, AutoRepair, etc. vs generic LocalBusiness
  hasAggregateRating: boolean;
  hasOpeningHours: boolean;
  hasPriceRange: boolean;
  hasGeo: boolean;
  hasContactPoint: boolean;
  hasFaqPage: boolean;
  hasService: boolean;
  hasPerson: boolean; // Named practitioners
  // HubSpot-informed additions (2025 AEO best practices)
  hasHowTo: boolean;           // HowTo schema — for instructional/process content
  hasArticle: boolean;          // Article/BlogPosting/WebPage schema
  hasArticleWithDate: boolean;  // Article with datePublished/dateModified — freshness signal
  hasOrganization: boolean;     // Organization schema
  hasOrganizationSameAs: boolean; // Organization with sameAs links (Knowledge Graph)
  hasSpeakable: boolean;        // SpeakableSpecification — voice/AI priority sections
  hasBreadcrumb: boolean;       // BreadcrumbList — site structure for AI
  microdata: string[];
  issues: string[];
  recommendations: string[];
}

// Specific schema types that beat generic LocalBusiness
const SPECIFIC_TYPES = [
  "Dentist", "MedicalClinic", "MedicalBusiness", "Physician",
  "AutoRepair", "AutoDealer", "AutoBodyShop",
  "LegalService", "Attorney", "Notary",
  "AccountingService", "FinancialService",
  "RealEstateAgent", "InsuranceAgency",
  "FuneralHome", "Veterinary",
  "Restaurant", "BarOrPub", "CafeOrCoffeeShop",
  "BeautySalon", "HairSalon", "DaySpa", "HealthClub",
  "Plumber", "Electrician", "HVACBusiness", "RoofingContractor",
  "GeneralContractor", "HousePainter", "Locksmith",
];

export function analyzeSchema(html: string): SchemaResult {
  const root = parse(html);
  const issues: string[] = [];
  const recommendations: string[] = [];

  // Extract JSON-LD blocks
  const jsonLdBlocks: any[] = [];
  const scripts = root.querySelectorAll('script[type="application/ld+json"]');
  for (const s of scripts) {
    try {
      const data = JSON.parse(s.textContent);
      if (Array.isArray(data)) {
        jsonLdBlocks.push(...data);
      } else if (data["@graph"]) {
        jsonLdBlocks.push(...data["@graph"]);
      } else {
        jsonLdBlocks.push(data);
      }
    } catch {
      issues.push("Invalid JSON-LD block found (parse error)");
    }
  }

  // Extract all @type values
  const types: string[] = [];
  function extractTypes(obj: any) {
    if (!obj || typeof obj !== "object") return;
    if (obj["@type"]) {
      const t = Array.isArray(obj["@type"]) ? obj["@type"] : [obj["@type"]];
      types.push(...t);
    }
    for (const v of Object.values(obj)) {
      if (Array.isArray(v)) v.forEach(extractTypes);
      else if (typeof v === "object") extractTypes(v);
    }
  }
  jsonLdBlocks.forEach(extractTypes);

  // Check for microdata
  const microdata: string[] = [];
  const itemscopes = root.querySelectorAll("[itemtype]");
  for (const el of itemscopes) {
    const type = el.getAttribute("itemtype") || "";
    microdata.push(type);
  }

  // Analysis flags
  const allTypes = [...types, ...microdata.map(m => m.split("/").pop() || "")];
  const allTypesLower = allTypes.map(t => t.toLowerCase());

  const localBusinessTypes = ["localbusiness", ...SPECIFIC_TYPES.map(t => t.toLowerCase())];
  const hasLocalBusiness = allTypesLower.some(t => localBusinessTypes.includes(t));
  const hasSpecificType = allTypesLower.some(t =>
    SPECIFIC_TYPES.map(s => s.toLowerCase()).includes(t)
  );

  const hasAggregateRating = allTypesLower.includes("aggregaterating") ||
    jsonLdBlocks.some(b => JSON.stringify(b).includes("aggregateRating"));
  const hasOpeningHours = jsonLdBlocks.some(b => JSON.stringify(b).includes("openingHours"));
  const hasPriceRange = jsonLdBlocks.some(b => JSON.stringify(b).includes("priceRange"));
  const hasGeo = jsonLdBlocks.some(b => JSON.stringify(b).includes('"geo"'));
  const hasContactPoint = jsonLdBlocks.some(b => JSON.stringify(b).includes("contactPoint"));
  const hasFaqPage = allTypesLower.includes("faqpage");
  const hasService = allTypesLower.includes("service") || allTypesLower.includes("medicalspecialty") ||
    jsonLdBlocks.some(b => JSON.stringify(b).includes('"hasOfferCatalog"'));
  const hasPerson = allTypesLower.includes("person") ||
    jsonLdBlocks.some(b => JSON.stringify(b).includes('"employee"'));

  // HubSpot-informed additions (2025 AEO best practices)
  const hasHowTo = allTypesLower.includes("howto");
  const articleTypes = ["article", "blogposting", "newsarticle", "webpage", "aboutpage", "contactpage"];
  const hasArticle = allTypesLower.some(t => articleTypes.includes(t));
  const hasArticleWithDate = hasArticle && jsonLdBlocks.some(b => {
    const s = JSON.stringify(b);
    return s.includes("datePublished") || s.includes("dateModified");
  });
  const hasOrganization = allTypesLower.some(t => ["organization", "corporation"].includes(t)) || hasLocalBusiness;
  const hasOrganizationSameAs = hasOrganization && jsonLdBlocks.some(b => JSON.stringify(b).includes("sameAs"));
  const hasSpeakable = allTypesLower.includes("speakablespecification") ||
    jsonLdBlocks.some(b => JSON.stringify(b).includes('"speakable"'));
  const hasBreadcrumb = allTypesLower.includes("breadcrumblist");

  // Score calculation (out of 25)
  let score = 0;

  if (jsonLdBlocks.length === 0 && microdata.length === 0) {
    issues.push("Ingen strukturerte data funnet (JSON-LD eller microdata)");
    recommendations.push("Legg til JSON-LD schema.org markup med LocalBusiness/bransjetype");
    score = 0;
  } else {
    // Base: has any structured data
    score += 4;

    // LocalBusiness or subtype
    if (hasLocalBusiness) {
      score += 3;
      if (hasSpecificType) {
        score += 3; // Bonus for specific type (Dentist vs LocalBusiness)
      } else {
        recommendations.push("Bruk spesifikk schema-type (f.eks. Dentist, AutoRepair) i stedet for generisk LocalBusiness");
      }
    } else {
      issues.push("Mangler LocalBusiness/bransjespesifikk schema");
      recommendations.push("Legg til schema med @type som matcher bransjen (Dentist, AutoRepair, etc.)");
    }

    // AggregateRating
    if (hasAggregateRating) score += 4;
    else recommendations.push("Legg til AggregateRating for å vise stjernerating i søk og AI-svar");

    // Opening hours
    if (hasOpeningHours) score += 2;
    else recommendations.push("Legg til openingHours i schema");

    // Geo/address
    if (hasGeo) score += 2;
    else recommendations.push("Legg til geo-koordinater (latitude/longitude) i schema");

    // Contact
    if (hasContactPoint) score += 1;

    // FAQ
    if (hasFaqPage) score += 3;
    else recommendations.push("Legg til FAQPage schema for vanlige spørsmål — direkte AI-sitérbart");

    // Services
    if (hasService) score += 2;
    else recommendations.push("Legg til hasOfferCatalog/Service schema for tjenester");

    // Named people
    if (hasPerson) score += 1;
    else recommendations.push("Legg til Person schema for ansatte/spesialister — gir individuell synlighet");

    // HowTo schema — boosts instructional content in AI answers (3.2x citation rate)
    if (hasHowTo) score += 2;

    // Article with date — freshness signal (95% of AI citations come from recent content)
    if (hasArticleWithDate) score += 2;
    else if (hasArticle) {
      score += 1;
      recommendations.push("Legg til datePublished og dateModified i Article schema — ferskhet øker AI-sitering 1.8x");
    } else {
      recommendations.push("Legg til Article/WebPage schema med datePublished — ferskt innhold prioriteres av AI");
    }

    // Organization with sameAs — Knowledge Graph alignment
    if (hasOrganizationSameAs) score += 2;
    else {
      recommendations.push("Legg til sameAs i Organization schema med lenker til LinkedIn, Enhetsregisteret, Facebook");
    }

    // Speakable schema — marks priority sections for voice/AI extraction
    if (hasSpeakable) score += 2;
    else recommendations.push("Legg til Speakable schema for voice assistant-synlighet — markerer nøkkelseksjoner for opplesing av AI");

    // BreadcrumbList — helps AI understand site structure
    if (hasBreadcrumb) score += 1;
    else recommendations.push("Legg til BreadcrumbList schema — hjelper AI forstå sidens kontekst i nettstedstrukturen");
  }

  return {
    score: Math.min(25, score),
    jsonLdBlocks,
    types,
    hasLocalBusiness,
    hasSpecificType,
    hasAggregateRating,
    hasOpeningHours,
    hasPriceRange,
    hasGeo,
    hasContactPoint,
    hasFaqPage,
    hasService,
    hasPerson,
    hasHowTo,
    hasArticle,
    hasArticleWithDate,
    hasOrganization,
    hasOrganizationSameAs,
    hasSpeakable,
    hasBreadcrumb,
    microdata,
    issues,
    recommendations,
  };
}
