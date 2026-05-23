/**
 * Generates a self-contained HTML AEO audit report
 *
 * Usage:
 *   import { generateHtmlReport } from "./report-html";
 *   const html = generateHtmlReport(auditResult, { companyName: "E-Tech Elektro", hash: "abc123" });
 */

import type { AuditResult } from "./report";

export interface HtmlReportOptions {
  companyName?: string;
  hash?: string;
  /**
   * Prospect email already known from outreach. When set, the primary CTA is
   * rendered as a `<form>` POST to `/api/lead-capture` with `email` pre-filled
   * as a hidden field — skipping the manual re-entry on /priser. The
   * lead-capture handler then 302s to Stripe with `customer_email` locked,
   * which (a) removes the 5→6 re-entry friction and (b) guarantees the
   * abandonment-recovery email handler has the prospect's address on
   * `checkout.session.expired`. Pass only for cold-report builds tied to a
   * known recipient. Omit for PDF + sample/eksempel reports.
   */
  prospectEmail?: string;
}

/**
 * Minimal HTML attribute-value escape — covers what an email address could
 * realistically contain that would break out of a quoted attribute. Emails
 * mostly stay within `[A-Za-z0-9._%+-@]` per RFC, but `&` and `"` would be
 * pathological so we cover them defensively.
 */
function escapeAttr(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function gradeColor(grade: string): string {
  const map: Record<string, string> = {
    A: "#22c55e",
    B: "#84cc16",
    C: "#f59e0b",
    D: "#ef4444",
    E: "#dc2626",
    F: "#7f1d1d",
  };
  return map[grade] || "#6b7280";
}

function gradeLabel(grade: string): string {
  const map: Record<string, string> = {
    A: "Fremragende",
    B: "God",
    C: "Middels",
    D: "Svak",
    E: "Veldig svak",
    F: "Kritisk",
  };
  return map[grade] || grade;
}

function statusIcon(ok: boolean | null, partial?: boolean): string {
  if (ok === null) return '<span class="icon-neutral">–</span>';
  if (partial) return '<span class="icon-warn">⚠</span>';
  return ok
    ? '<span class="icon-ok">✓</span>'
    : '<span class="icon-fail">✗</span>';
}

function componentBar(score: number, max: number, label: string): string {
  const pct = Math.round((score / max) * 100);
  const color = pct >= 70 ? "#22c55e" : pct >= 40 ? "#f59e0b" : "#ef4444";
  return `
    <div class="comp-row">
      <span class="comp-label">${label}</span>
      <div class="comp-bar-track">
        <div class="comp-bar-fill" style="width:${pct}%;background:${color}"></div>
      </div>
      <span class="comp-score">${score}/${max}</span>
    </div>`;
}

function priorityBadge(priority: "høy" | "middels" | "lav"): string {
  const colors: Record<string, string> = {
    høy: "#ef4444",
    middels: "#f59e0b",
    lav: "#6b7280",
  };
  return `<span class="badge" style="background:${colors[priority]}">${priority.toUpperCase()}</span>`;
}

export function generateHtmlReport(
  result: AuditResult,
  options: HtmlReportOptions = {}
): string {
  const { schema, meta, content, technical, aiSignals, diagnosis } = result;
  const companyName = options.companyName || new URL(result.finalUrl).hostname.replace(/^www\./, "");
  const hash = options.hash || "";
  const prospectEmail = (options.prospectEmail || "").trim().toLowerCase();
  // Slug encodes the cold-report origin in lead-capture + downstream Stripe
  // metadata. Falls back to `outreach-direct` when no hash is known so the
  // attribution still distinguishes "Bestill from cold-report" from /priser
  // organic submissions.
  const outreachSlug = hash ? `outreach-${hash}` : "outreach-direct";
  const trackingPixel = hash
    ? `<img src="https://synligdigital.no/track?h=${hash}" width="1" height="1" alt="" style="position:absolute;width:1px;height:1px;opacity:0;" />`
    : "";

  // Primary CTA — when the prospect's email is known at build-time (cold
  // outreach reports), render a form-POST that pre-fills `/api/lead-capture`.
  // Otherwise (eksempel / self-service / unbound builds), fall back to the
  // /priser anchor that asks the visitor to type their email manually.
  const primaryCta = prospectEmail
    ? `<form method="POST" action="https://synligdigital.no/api/lead-capture" style="display:inline;margin:0;padding:0">
      <input type="hidden" name="email" value="${escapeAttr(prospectEmail)}">
      <input type="hidden" name="tier" value="handlingsplan">
      <input type="hidden" name="slug" value="${escapeAttr(outreachSlug)}">
      <button type="submit" style="display:inline-block;background:#22c55e;color:white;text-decoration:none;padding:13px 28px;border-radius:8px;font-weight:700;font-size:15px;box-shadow:0 4px 12px rgba(34,197,94,.3);margin-bottom:14px;border:0;cursor:pointer;font-family:inherit">Bestill handlingsplan — 4 900 NOK →</button>
    </form><br>`
    : `<a href="https://synligdigital.no/priser?ref=cold-report&utm_source=cold-report&utm_medium=html-report&utm_campaign=${hash}#lead-email-handlingsplan" style="display:inline-block;background:#22c55e;color:white;text-decoration:none;padding:13px 28px;border-radius:8px;font-weight:700;font-size:15px;box-shadow:0 4px 12px rgba(34,197,94,.3);margin-bottom:14px">Bestill handlingsplan — 4 900 NOK →</a><br>`;

  // Collect all recommendations with priority classification
  const allRecs = [
    ...schema.recommendations,
    ...meta.recommendations,
    ...content.recommendations,
    ...technical.recommendations,
    ...aiSignals.recommendations,
  ];
  const allIssues = [
    ...schema.issues,
    ...meta.issues,
    ...content.issues,
    ...technical.issues,
    ...aiSignals.issues,
  ];

  const highRecs = allRecs.filter(
    (r) =>
      r.includes("schema") ||
      r.includes("JSON-LD") ||
      r.includes("llms.txt") ||
      r.includes("FAQ") ||
      r.includes("AI") ||
      r.includes("siterer") ||
      r.includes("LocalBusiness")
  );
  const medRecs = allRecs.filter(
    (r) =>
      !highRecs.includes(r) &&
      (r.includes("tittel") ||
        r.includes("description") ||
        r.includes("pris") ||
        r.includes("OpenGraph") ||
        r.includes("sitemap") ||
        r.includes("innhold") ||
        r.includes("telefon") ||
        r.includes("adresse"))
  );
  const lowRecs = allRecs.filter(
    (r) => !highRecs.includes(r) && !medRecs.includes(r)
  );

  // Score gauge - SVG-based circular progress
  const scoreAngle = (result.totalScore / 100) * 283; // circumference of r=45 ≈ 283
  const gColor = gradeColor(result.grade);

  const html = `<!DOCTYPE html>
<html lang="no">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>AI-Synlighetsrapport — ${companyName}</title>
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  :root {
    --bg: #0f172a;
    --surface: #1e293b;
    --surface2: #334155;
    --border: #475569;
    --text: #f1f5f9;
    --text-muted: #94a3b8;
    --indigo: #6366f1;
    --indigo-light: #818cf8;
    --green: #22c55e;
    --yellow: #f59e0b;
    --red: #ef4444;
  }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    background: var(--bg);
    color: var(--text);
    line-height: 1.6;
    font-size: 15px;
  }
  a { color: var(--indigo-light); text-decoration: none; }
  a:hover { text-decoration: underline; }

  /* Layout */
  .container { max-width: 860px; margin: 0 auto; padding: 24px 16px; }
  .header {
    background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%);
    border-bottom: 1px solid var(--border);
    padding: 32px 0;
    margin-bottom: 32px;
  }
  .header-inner { max-width: 860px; margin: 0 auto; padding: 0 16px; }
  .logo { font-size: 13px; color: var(--text-muted); margin-bottom: 12px; letter-spacing: 0.05em; text-transform: uppercase; }
  .logo span { color: var(--indigo-light); font-weight: 600; }
  h1 { font-size: 26px; font-weight: 700; margin-bottom: 4px; }
  .subtitle { color: var(--text-muted); font-size: 14px; }
  .meta-row { display: flex; gap: 20px; margin-top: 16px; flex-wrap: wrap; }
  .meta-item { font-size: 13px; color: var(--text-muted); }
  .meta-item strong { color: var(--text); }

  /* Hero score */
  .hero { display: flex; gap: 32px; align-items: center; margin-bottom: 32px; flex-wrap: wrap; }
  .gauge-wrap { position: relative; width: 160px; height: 160px; flex-shrink: 0; }
  .gauge-wrap svg { width: 100%; height: 100%; }
  .gauge-text { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  .gauge-score { font-size: 40px; font-weight: 800; line-height: 1; }
  .gauge-label { font-size: 12px; color: var(--text-muted); margin-top: 2px; }
  .grade-badge {
    display: inline-flex; align-items: center; gap: 8px;
    background: var(--surface); border: 2px solid var(--border);
    border-radius: 12px; padding: 8px 16px; font-size: 14px; margin-bottom: 12px;
  }
  .grade-letter { font-size: 28px; font-weight: 800; }
  .grade-desc { color: var(--text-muted); }
  .hero-text h2 { font-size: 20px; font-weight: 700; margin-bottom: 8px; }
  .hero-text p { color: var(--text-muted); font-size: 14px; max-width: 500px; }

  /* Top CTA — peak-attention conversion surface, positioned right after hero
     so skim-readers see the next-step before the wall of recommendations. */
  .top-cta {
    background: linear-gradient(135deg, #1e3a8a 0%, #312e81 100%);
    border: 1px solid var(--indigo);
    border-radius: 12px;
    padding: 22px 24px;
    margin-bottom: 24px;
    text-align: center;
  }
  .top-cta-headline { font-size: 17px; font-weight: 700; margin-bottom: 6px; color: var(--text); }
  .top-cta-sub { font-size: 14px; color: var(--text-muted); margin-bottom: 16px; }
  .top-cta-secondary {
    display: inline-block;
    color: var(--indigo-light);
    font-size: 13px;
    text-decoration: underline;
    margin-top: 2px;
  }

  /* Cards */
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 24px;
    margin-bottom: 24px;
  }
  .card-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 8px; }
  .card-title { font-size: 16px; font-weight: 700; }
  .score-chip {
    background: var(--surface2);
    border: 1px solid var(--border);
    border-radius: 999px;
    padding: 4px 12px;
    font-size: 13px;
    font-weight: 600;
  }
  .section-title { font-size: 14px; font-weight: 600; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.05em; margin: 20px 0 12px; }

  /* Component bars */
  .comp-row { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
  .comp-label { font-size: 13px; color: var(--text-muted); flex: 0 0 160px; }
  .comp-bar-track { flex: 1; height: 8px; background: var(--surface2); border-radius: 4px; overflow: hidden; }
  .comp-bar-fill { height: 100%; border-radius: 4px; transition: width 0.3s; }
  .comp-score { font-size: 13px; font-weight: 600; flex: 0 0 45px; text-align: right; }

  /* Table */
  .check-table { width: 100%; border-collapse: collapse; }
  .check-table td { padding: 8px 0; border-bottom: 1px solid var(--surface2); font-size: 14px; vertical-align: top; }
  .check-table td:first-child { color: var(--text-muted); width: 200px; }
  .check-table tr:last-child td { border-bottom: none; }
  .check-table td.val { font-size: 13px; color: var(--text-muted); }

  /* Icons */
  .icon-ok { color: var(--green); font-weight: 700; }
  .icon-fail { color: var(--red); font-weight: 700; }
  .icon-warn { color: var(--yellow); font-weight: 700; }
  .icon-neutral { color: var(--text-muted); }

  /* Badges */
  .badge {
    display: inline-block;
    font-size: 10px;
    font-weight: 700;
    padding: 2px 7px;
    border-radius: 4px;
    letter-spacing: 0.05em;
    color: white;
    margin-right: 6px;
    vertical-align: middle;
  }

  /* Recommendations */
  .rec-list { list-style: none; }
  .rec-list li {
    padding: 10px 14px;
    margin-bottom: 8px;
    background: var(--surface2);
    border-radius: 8px;
    font-size: 14px;
    border-left: 3px solid var(--border);
  }
  .rec-list li.pri-high { border-left-color: var(--red); }
  .rec-list li.pri-med { border-left-color: var(--yellow); }
  .rec-list li.pri-low { border-left-color: var(--border); }

  /* Issues */
  .issue-list { list-style: none; }
  .issue-list li { padding: 8px 0; border-bottom: 1px solid var(--surface2); font-size: 14px; color: var(--text-muted); }
  .issue-list li::before { content: "⚠ "; color: var(--yellow); }
  .issue-list li:last-child { border-bottom: none; }

  /* Blockquote */
  .quote {
    border-left: 3px solid var(--indigo);
    padding: 10px 16px;
    margin: 12px 0;
    background: rgba(99,102,241,0.08);
    border-radius: 0 8px 8px 0;
    font-size: 13px;
    color: var(--text-muted);
    font-style: italic;
  }

  /* CTA */
  .cta-card {
    background: linear-gradient(135deg, rgba(99,102,241,0.2) 0%, rgba(99,102,241,0.05) 100%);
    border: 1px solid rgba(99,102,241,0.4);
    border-radius: 12px;
    padding: 28px;
    text-align: center;
    margin-bottom: 32px;
  }
  .cta-card h2 { font-size: 20px; margin-bottom: 8px; }
  .cta-card p { color: var(--text-muted); margin-bottom: 20px; max-width: 500px; margin-left: auto; margin-right: auto; }
  .btn {
    display: inline-block;
    background: var(--indigo);
    color: white;
    padding: 12px 28px;
    border-radius: 8px;
    font-weight: 600;
    font-size: 15px;
    text-decoration: none;
  }
  .btn:hover { background: var(--indigo-light); text-decoration: none; }
  .btn-secondary {
    display: inline-block;
    background: transparent;
    border: 1px solid var(--border);
    color: var(--text);
    padding: 10px 22px;
    border-radius: 8px;
    font-weight: 500;
    font-size: 14px;
    margin-top: 12px;
  }

  /* Footer */
  .footer {
    border-top: 1px solid var(--border);
    padding: 24px 0;
    text-align: center;
    color: var(--text-muted);
    font-size: 13px;
  }
  .footer strong { color: var(--text); }

  /* Responsive */
  @media (max-width: 600px) {
    .hero { flex-direction: column; }
    .comp-label { flex: 0 0 120px; }
    .check-table td:first-child { width: 140px; }
    .meta-row { flex-direction: column; gap: 8px; }
  }
</style>
</head>
<body>
${trackingPixel}

<header class="header">
  <div class="header-inner">
    <div class="logo">Generert av <span>Synlig</span> — AI-synlighet for norske bedrifter</div>
    <h1>AI-Synlighetsrapport</h1>
    <div class="subtitle">${companyName}</div>
    <div class="meta-row">
      <div class="meta-item">🌐 <strong>${result.url}</strong></div>
      <div class="meta-item">📅 <strong>${result.timestamp}</strong></div>
      <div class="meta-item">🔬 <strong>Synlig AEO Audit v1.0</strong></div>
    </div>
  </div>
</header>

<div class="container">

  <!-- HERO: Total score -->
  <div class="hero">
    <div class="gauge-wrap">
      <svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
        <!-- Background ring -->
        <circle cx="60" cy="60" r="45" fill="none" stroke="#334155" stroke-width="10"/>
        <!-- Score ring -->
        <circle cx="60" cy="60" r="45" fill="none"
          stroke="${gColor}" stroke-width="10"
          stroke-dasharray="${scoreAngle} 283"
          stroke-dashoffset="0"
          stroke-linecap="round"
          transform="rotate(-90 60 60)"/>
      </svg>
      <div class="gauge-text">
        <span class="gauge-score" style="color:${gColor}">${result.totalScore}</span>
        <span class="gauge-label">av 100</span>
      </div>
    </div>
    <div class="hero-text">
      <div class="grade-badge">
        <span class="grade-letter" style="color:${gColor}">${result.grade}</span>
        <div>
          <div style="font-weight:600">${gradeLabel(result.grade)}</div>
          <div class="grade-desc">AI-synlighetsscore</div>
        </div>
      </div>
      <h2>${companyName}</h2>
      <p>Denne rapporten viser hvor godt ${companyName}s nettside er optimalisert for AI-assistenter som ChatGPT, Perplexity, Google AI Overviews og Claude. Jo høyere score, desto større sjanse for at AI-er anbefaler bedriften din til potensielle kunder.</p>
    </div>
  </div>

  <!-- TOP CTA — primary conversion surface at peak attention right after the
       hero. Mirrors the bottom .cta-card action so skim-readers who never
       reach the recommendations wall still see the next step. Lower-commitment
       mailto rides along for cold leads who'd rather talk first. -->
  <div class="top-cta">
    <div class="top-cta-headline">${highRecs.length > 0 ? `${highRecs.length} høy-prioritets tiltak gjenstår` : `${result.totalScore}/100 — grunnlaget er på plass, men du kan løfte deg`}</div>
    <div class="top-cta-sub">Vi leverer komplett handlingsplan på 5 virkedager. Faktura eller kort.</div>
    ${primaryCta}
    <a href="mailto:hei@synligdigital.no?subject=${encodeURIComponent(`Uforpliktende prat — ${companyName} (${result.totalScore}/100)`)}&body=${encodeURIComponent(`Hei Synlig,\n\n${companyName} fikk ${result.totalScore}/100 på AEO-rapporten. Kan vi ta en uforpliktende prat om hva som vil gi mest tilbake først?\n\nMin kontaktinfo: [navn, telefon, beste tid]\n\nMvh,`)}" class="top-cta-secondary">eller ta en uforpliktende prat →</a>
  </div>

  <!-- COMPONENT SCORES -->
  <div class="card">
    <div class="card-header">
      <div class="card-title">📊 Komponentscorer</div>
      <div class="score-chip">${result.totalScore}/100 (${result.grade})</div>
    </div>
    ${componentBar(schema.score, 25, "Strukturerte data")}
    ${componentBar(meta.score, 15, "Meta & SEO")}
    ${componentBar(content.score, 25, "Innhold & siterbarhet")}
    ${componentBar(technical.score, 20, "Teknisk grunnlag")}
    ${componentBar(aiSignals.score, 15, "AI-signaler")}
  </div>

  <!-- RECOMMENDATIONS -->
  <div class="card">
    <div class="card-header">
      <div class="card-title">🎯 Anbefalinger</div>
      <div class="score-chip">${allRecs.length} tiltak</div>
    </div>

    ${highRecs.length > 0 ? `
    <div class="section-title">Høy prioritet — direkte AI-synlighet</div>
    <ul class="rec-list">
      ${highRecs.map(r => `<li class="pri-high">${priorityBadge("høy")}${r}</li>`).join("")}
    </ul>` : `<p style="color:var(--green);margin-bottom:16px">✓ Ingen kritiske AI-mangler funnet</p>`}

    ${medRecs.length > 0 ? `
    <div class="section-title">Middels prioritet — SEO-grunnlag</div>
    <ul class="rec-list">
      ${medRecs.map(r => `<li class="pri-med">${priorityBadge("middels")}${r}</li>`).join("")}
    </ul>` : ""}

    ${lowRecs.length > 0 ? `
    <div class="section-title">Lavere prioritet — forbedringer</div>
    <ul class="rec-list">
      ${lowRecs.map(r => `<li class="pri-low">${priorityBadge("lav")}${r}</li>`).join("")}
    </ul>` : ""}
  </div>

  <!-- 1. SCHEMA -->
  <div class="card">
    <div class="card-header">
      <div class="card-title">1️⃣ Strukturerte data (Schema.org)</div>
      <div class="score-chip" style="color:${schema.score >= 15 ? "var(--green)" : schema.score >= 8 ? "var(--yellow)" : "var(--red)"}">${schema.score}/25</div>
    </div>
    ${schema.jsonLdBlocks.length > 0
      ? `<p style="font-size:14px;margin-bottom:16px">Fant <strong>${schema.jsonLdBlocks.length}</strong> JSON-LD blokk${schema.jsonLdBlocks.length > 1 ? "er" : ""}. Typer: <strong>${schema.types.join(", ") || "ukjent"}</strong></p>`
      : `<p style="font-size:14px;color:var(--red);margin-bottom:16px">⚠ Ingen JSON-LD strukturerte data funnet — dette er den største enkeltfaktoren for AI-synlighet.</p>`}
    <table class="check-table">
      <tr><td>LocalBusiness / bransjetype</td><td>${statusIcon(schema.hasLocalBusiness)}</td></tr>
      <tr><td>Spesifikk type (f.eks. Dentist)</td><td>${statusIcon(schema.hasSpecificType)}</td></tr>
      <tr><td>AggregateRating (stjerner)</td><td>${statusIcon(schema.hasAggregateRating)}</td></tr>
      <tr><td>Åpningstider (OpeningHours)</td><td>${statusIcon(schema.hasOpeningHours)}</td></tr>
      <tr><td>Geo-koordinater</td><td>${statusIcon(schema.hasGeo)}</td></tr>
      <tr><td>Kontaktpunkt (ContactPoint)</td><td>${statusIcon(schema.hasContactPoint)}</td></tr>
      <tr><td>FAQPage</td><td>${statusIcon(schema.hasFaqPage)}</td></tr>
      <tr><td>Tjenester / tilbud (Service)</td><td>${statusIcon(schema.hasService)}</td></tr>
      <tr><td>Navngitte personer (Person)</td><td>${statusIcon(schema.hasPerson)}</td></tr>
    </table>
  </div>

  <!-- 2. META -->
  <div class="card">
    <div class="card-header">
      <div class="card-title">2️⃣ Meta & SEO-grunnlag</div>
      <div class="score-chip" style="color:${meta.score >= 10 ? "var(--green)" : meta.score >= 5 ? "var(--yellow)" : "var(--red)"}">${meta.score}/15</div>
    </div>
    <table class="check-table">
      <tr><td>Sidetittel</td><td>${meta.title ? `<strong>${meta.title}</strong> <span class="val">(${meta.titleLength} tegn)</span>` : statusIcon(false) + " Mangler"}</td></tr>
      <tr><td>Meta description</td><td>${meta.description ? `${meta.description.slice(0, 100)}... <span class="val">(${meta.descriptionLength} tegn)</span>` : statusIcon(false) + " Mangler"}</td></tr>
      <tr><td>OpenGraph</td><td>${statusIcon(!!meta.ogTitle)} tittel, ${statusIcon(!!meta.ogDescription)} beskrivelse, ${statusIcon(!!meta.ogImage)} bilde</td></tr>
      <tr><td>Twitter Card</td><td>${meta.twitterCard ? statusIcon(true) + " " + meta.twitterCard : statusIcon(false) + " Mangler"}</td></tr>
      <tr><td>Canonical URL</td><td>${meta.canonical ? statusIcon(true) : statusIcon(false) + " Mangler"}</td></tr>
      <tr><td>Språkattributt (lang)</td><td>${meta.language ? statusIcon(true) + " " + meta.language : statusIcon(false) + " Mangler"}</td></tr>
      <tr><td>Viewport (mobil)</td><td>${statusIcon(meta.viewport)}</td></tr>
    </table>
  </div>

  <!-- 3. CONTENT -->
  <div class="card">
    <div class="card-header">
      <div class="card-title">3️⃣ Innhold & siterbarhet</div>
      <div class="score-chip" style="color:${content.score >= 15 ? "var(--green)" : content.score >= 8 ? "var(--yellow)" : "var(--red)"}">${content.score}/25</div>
    </div>
    <table class="check-table">
      <tr><td>Ordtelling</td><td><strong>${content.wordCount.toLocaleString("no")}</strong> ord ${content.wordCount < 300 ? statusIcon(false) : content.wordCount < 600 ? '<span class="icon-warn">⚠</span>' : statusIcon(true)}</td></tr>
      <tr><td>H1-overskrift</td><td>${content.h1Count === 1 ? statusIcon(true) + " 1 H1" : content.h1Count === 0 ? statusIcon(false) + " Mangler H1" : '<span class="icon-warn">⚠</span> ' + content.h1Count + " H1 (bør være 1)"}</td></tr>
      <tr><td>H2-overskrifter</td><td>${content.h2Count} stk ${content.h2Count > 0 ? statusIcon(true) : statusIcon(false)}</td></tr>
      <tr><td>Avsnitt</td><td>${content.paragraphCount} avsnitt (snitt ${content.avgParagraphLength} ord)</td></tr>
      <tr><td>Lister (ul/ol)</td><td>${content.listCount} stk</td></tr>
      <tr><td>Bilder</td><td>${content.imageCount} bilder (${content.imagesWithAlt} med alt-tekst) ${content.imageCount > 0 && content.imagesWithAlt < content.imageCount ? '<span class="icon-warn">⚠</span>' : ""}</td></tr>
      <tr><td>FAQ-seksjon</td><td>${statusIcon(content.hasFaq)} ${content.hasFaq ? content.faqQuestions.length + " spørsmål funnet" : "Mangler"}</td></tr>
    </table>
    ${aiSignals.definitionParagraphs.length > 0 ? `
    <div class="section-title">Siterbare selvbeskrivelser</div>
    ${aiSignals.definitionParagraphs.slice(0, 3).map(d => `<div class="quote">"${d.slice(0, 200)}${d.length > 200 ? "..." : ""}"</div>`).join("")}` : `
    <p style="font-size:13px;color:var(--text-muted);margin-top:16px">
      ${statusIcon(false)} Ingen siterbare selvbeskrivelser funnet. AI-modeller trenger avsnitt som starter med "Vi er...", "Vi tilbyr...", "Vår spesialitet er..." for å anbefale bedriften din.
    </p>`}
  </div>

  <!-- 4. TECHNICAL -->
  <div class="card">
    <div class="card-header">
      <div class="card-title">4️⃣ Teknisk grunnlag</div>
      <div class="score-chip" style="color:${technical.score >= 13 ? "var(--green)" : technical.score >= 7 ? "var(--yellow)" : "var(--red)"}">${technical.score}/20</div>
    </div>
    <table class="check-table">
      <tr><td>HTTPS</td><td>${statusIcon(technical.isHttps)}</td></tr>
      <tr><td>Lastetid</td><td><strong>${(technical.loadTimeMs / 1000).toFixed(1)}s</strong> ${technical.loadTimeMs < 2000 ? statusIcon(true) : technical.loadTimeMs < 3500 ? '<span class="icon-warn">⚠</span>' : statusIcon(false)}</td></tr>
      <tr><td>robots.txt</td><td>${technical.hasRobotsTxt ? statusIcon(true) + (technical.robotsTxtAllowsCrawl ? " Tillater crawling" : " ⚠ Blokkerer!") : "ℹ Ikke funnet (OK)"}</td></tr>
      <tr><td>sitemap.xml</td><td>${technical.hasSitemapXml ? statusIcon(true) + " " + technical.sitemapUrlCount + " URLer" : statusIcon(false) + " Mangler"}</td></tr>
      <tr><td>llms.txt (AI-veiledning)</td><td>${technical.hasLlmsTxt ? statusIcon(true) + " Funnet!" : statusIcon(false) + " Mangler"}</td></tr>
      <tr><td>CF Markdown for Agents</td><td>${technical.hasMarkdownForAgents ? statusIcon(true) + " Aktivert" : technical.isCloudflareSite ? '<span class="icon-warn">⚠</span> Cloudflare funnet, ikke aktivert' : "ℹ Ikke Cloudflare"}</td></tr>
      <tr><td>Komprimering (gzip/br)</td><td>${statusIcon(technical.compressedResponse)}</td></tr>
      <tr><td>Mobiloptimalisert</td><td>${statusIcon(technical.isResponsive)}</td></tr>
    </table>
  </div>

  <!-- 5. AI SIGNALS -->
  <div class="card">
    <div class="card-header">
      <div class="card-title">5️⃣ AI-signaler & siterbarhet</div>
      <div class="score-chip" style="color:${aiSignals.score >= 10 ? "var(--green)" : aiSignals.score >= 5 ? "var(--yellow)" : "var(--red)"}">${aiSignals.score}/15</div>
    </div>
    <table class="check-table">
      <tr><td>Bedriftsnavn tydelig</td><td>${statusIcon(aiSignals.businessNameClear)}</td></tr>
      <tr><td>Adresse synlig på siden</td><td>${statusIcon(aiSignals.addressOnPage)}</td></tr>
      <tr><td>Telefon synlig på siden</td><td>${statusIcon(aiSignals.phoneOnPage)}</td></tr>
      <tr><td>E-post synlig på siden</td><td>${statusIcon(aiSignals.emailOnPage)}</td></tr>
      <tr><td>Prisinformasjon</td><td>${statusIcon(aiSignals.priceInfo)}</td></tr>
      <tr><td>Tjenesteliste</td><td>${statusIcon(aiSignals.serviceList)}</td></tr>
      <tr><td>Team / ansatte-info</td><td>${statusIcon(aiSignals.teamInfo)}</td></tr>
      <tr><td>Rene URLer</td><td>${statusIcon(aiSignals.hasCleanUrls)}</td></tr>
      <tr><td>Semantisk HTML</td><td>${statusIcon(aiSignals.hasSemanticHtml)}</td></tr>
    </table>
  </div>

  ${diagnosis && diagnosis.queriesAnalyzed.length > 0 ? `
  <!-- DIAGNOSIS: WHY NOT MENTIONED -->
  <div class="card" style="border-left: 4px solid ${diagnosis.notMentionedCount >= diagnosis.queriesAnalyzed.length * 0.7 ? "var(--red)" : diagnosis.notMentionedCount > 0 ? "var(--yellow)" : "var(--green)"}">
    <div class="card-header">
      <div class="card-title">🔍 Diagnose: Kvifor er du ikkje nemnt?</div>
      <div class="score-chip" style="color:${diagnosis.notMentionedCount >= diagnosis.queriesAnalyzed.length * 0.5 ? "var(--red)" : "var(--yellow)"}">${diagnosis.notMentionedCount}/${diagnosis.queriesAnalyzed.length} ikkje nemnt</div>
    </div>
    <p style="font-size:13px;color:var(--text-muted);margin-bottom:16px">
      For ${diagnosis.businessTypeLabel.toLowerCase()}ar i ${diagnosis.city ?? "din by"} — dette er spørsmål AI-assistentar faktisk svarar på. Her er kvifor du ikkje dukkar opp.
    </p>
    <table class="check-table" style="margin-bottom:16px">
      <tr style="font-weight:600"><td>AI-spørsmål</td><td style="width:80px">Status</td><td style="width:70px">Impact</td></tr>
      ${diagnosis.queriesAnalyzed.map(q => `
      <tr>
        <td style="font-style:italic;color:var(--text-muted)">«${q.question}»</td>
        <td>${q.status === "not_mentioned" ? '<span class="icon-fail">✗ Ikkje nemnt</span>' : q.status === "weak" ? '<span class="icon-warn">⚠ Svak</span>' : '<span class="icon-ok">✓ OK</span>'}</td>
        <td><span style="font-size:11px;background:${q.impact === "high" ? "#fee2e2" : q.impact === "medium" ? "#fef9c3" : "#f1f5f9"};color:${q.impact === "high" ? "#dc2626" : q.impact === "medium" ? "#92400e" : "#64748b"};padding:2px 6px;border-radius:4px">${q.impact === "high" ? "Høg" : q.impact === "medium" ? "Medium" : "Lav"}</span></td>
      </tr>
      ${q.status !== "ok" ? `
      <tr>
        <td colspan="3" style="padding-left:16px;padding-bottom:8px">
          ${q.reasons.slice(0, 1).map(r => `<div style="font-size:12px;color:#dc2626;margin-bottom:4px">▸ ${r}</div>`).join("")}
          ${q.actions.slice(0, 1).map(a => `<div style="font-size:12px;color:var(--text-muted)">→ ${a}</div>`).join("")}
        </td>
      </tr>` : ""}
      `).join("")}
    </table>
    ${diagnosis.quickWins.length > 0 ? `
    <div class="section-title">🚀 Raskaste tiltak</div>
    <ul class="issue-list">
      ${diagnosis.quickWins.map(w => `<li>${w}</li>`).join("")}
    </ul>` : ""}
  </div>` : ""}

  ${allIssues.length > 0 ? `
  <!-- ISSUES -->
  <div class="card">
    <div class="card-header">
      <div class="card-title">⚠ Problemer funnet</div>
      <div class="score-chip">${allIssues.length} stk</div>
    </div>
    <ul class="issue-list">
      ${allIssues.map(i => `<li>${i}</li>`).join("")}
    </ul>
  </div>` : ""}

  <!-- CTA — green Stripe-direct primary + mailto secondary + pricing anchor.
       Baked here so newly-generated reports ship conversion-ready by default
       (was 2-step ritual via patch-reports-stripe-cta.ts + patch-reports-pricing-anchor.ts;
       both patch scripts now no-op on freshly-baked reports via their idempotency
       markers — "ref=cold-report" + "Full handlingsplan fra 4 900 NOK" — and remain
       only as backfill tools for legacy reports.) -->
  <div class="cta-card">
    <h2>Klar for å øke AI-synligheten?</h2>
    <p>Synlig hjelper norske bedrifter med å bli anbefalte av ChatGPT, Perplexity og Google AI Overviews. Ta kontakt for en uforpliktende prat.</p>
    ${primaryCta}
    <a href="mailto:hei@synligdigital.no?subject=${encodeURIComponent(`AEO-hjelp for ${companyName} (${result.totalScore}/100)`)}&body=${encodeURIComponent(`Hei Synlig Digital,\n\nJeg har akkurat fått AEO-rapport for ${companyName} (score: ${result.totalScore}/100, karakter: ${result.grade}).\n\nJeg vil gjerne høre om hvordan dere kan hjelpe oss å forbedre AI-synligheten.\n\nMin kontaktinfo: [navn, telefon]\n\nTakk!`)}" class="btn-secondary">📧 Få hjelp med AEO →</a>
    <a href="https://synligdigital.no" class="btn-secondary">Les mer om AEO →</a>
    <p style="font-size:13px;color:var(--text-muted);margin-top:20px;padding-top:16px;border-top:1px solid rgba(99,102,241,0.2);margin-bottom:0">Full handlingsplan fra 4 900 NOK. <a href="https://synligdigital.no/priser" style="color:var(--indigo-light);text-decoration:underline;font-weight:500">Se priser →</a></p>
  </div>

  <!-- METHODOLOGY -->
  <div class="card">
    <div class="card-header">
      <div class="card-title">📋 Om denne rapporten</div>
    </div>
    <p style="font-size:14px;color:var(--text-muted);margin-bottom:16px">Rapporten er generert av Synlig sitt AEO (Answer Engine Optimization) audit-verktøy. Vi analyserer hvordan nettsiden fremstår for AI-assistenter som ChatGPT, Perplexity, Google AI Overviews og Claude.</p>
    <table class="check-table">
      <tr><td>Strukturerte data</td><td class="val">25p — Schema.org/JSON-LD markup, bransjetype, rating, FAQ</td></tr>
      <tr><td>Meta & SEO</td><td class="val">15p — Titler, beskrivelser, OpenGraph, teknisk SEO-grunnlag</td></tr>
      <tr><td>Innhold</td><td class="val">25p — Ordmengde, overskriftsstruktur, FAQ, bilder, lenking</td></tr>
      <tr><td>Teknisk</td><td class="val">20p — HTTPS, hastighet, sitemap, robots.txt, llms.txt, mobil</td></tr>
      <tr><td>AI-signaler</td><td class="val">15p — Bedriftsinformasjon, siterbarhet, priser, tjenester, semantikk</td></tr>
    </table>
  </div>

</div><!-- /container -->

<footer class="footer">
  <div class="container">
    <strong>Synlig</strong> — AI-synlighet for norske bedrifter<br>
    <a href="mailto:hei@synligdigital.no">hei@synligdigital.no</a> · <a href="https://synligdigital.no">synligdigital.no</a>
    <br><br>
    <span style="font-size:12px">Denne rapporten er konfidensiell og generert spesifikt for ${companyName}. Ikke del den offentlig.</span>
  </div>
</footer>

</body>
</html>`;

  return html;
}
