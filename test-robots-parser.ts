/**
 * Inline test for robots.txt parser fix.
 * Verifies the per-user-agent parse correctly identifies whether AI bots are blocked.
 * Run: bun test-robots-parser.ts
 */
import { parseRobotsTxt, findBlockedAiBots } from "./src/analyzers/ai-signals";

const AI_BOTS = ["gptbot", "chatgpt-user", "claudebot", "claude-web", "perplexitybot",
  "google-extended", "ccbot", "anthropic-ai", "applebot-extended", "cohere-ai"];

interface TestCase {
  name: string;
  robotsTxt: string;
  expectedBlocked: string[]; // sorted
}

const cases: TestCase[] = [
  {
    name: "boost.ai real robots.txt — explicit Allow: / for all AI bots, * has Disallow: /admin/",
    robotsTxt: `# boost.ai robots.txt
# Updated: March 2026

# Default rule: allow all crawlers full access
User-agent: *
Allow: /
Disallow: /admin/

# AI and LLM crawlers: explicitly allowed
User-agent: GPTBot
Allow: /

User-agent: ChatGPT-User
Allow: /

User-agent: Google-Extended
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: Claude-Web
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Applebot-Extended
Allow: /

User-agent: cohere-ai
Allow: /

User-agent: Bytespider
Allow: /
`,
    expectedBlocked: [],
  },
  {
    name: "Wildcard Disallow: / with no AI bot overrides — all AI bots blocked via wildcard",
    robotsTxt: `User-agent: *
Disallow: /
`,
    expectedBlocked: ["*"],
  },
  {
    name: "Explicit GPTBot Disallow: / — only GPTBot blocked",
    robotsTxt: `User-agent: *
Allow: /

User-agent: GPTBot
Disallow: /
`,
    expectedBlocked: ["gptbot"],
  },
  {
    name: "Multiple AI bot Disallows — list them all",
    robotsTxt: `User-agent: *
Allow: /

User-agent: GPTBot
Disallow: /

User-agent: ClaudeBot
Disallow: /

User-agent: PerplexityBot
Disallow: /
`,
    expectedBlocked: ["gptbot", "claudebot", "perplexitybot"],
  },
  {
    name: "Wildcard Disallow: / but GPTBot has its own Allow: / — GPTBot allowed, others blocked",
    robotsTxt: `User-agent: *
Disallow: /

User-agent: GPTBot
Allow: /
`,
    expectedBlocked: ["chatgpt-user", "claudebot", "claude-web", "perplexitybot",
      "google-extended", "ccbot", "anthropic-ai", "applebot-extended", "cohere-ai"],
  },
  {
    name: "Disallow: /admin/ only (the old false-positive case) — nothing fully blocked",
    robotsTxt: `User-agent: *
Disallow: /admin/

User-agent: GPTBot
Disallow: /api/internal/
`,
    expectedBlocked: [],
  },
  {
    name: "Empty robots.txt — nothing blocked",
    robotsTxt: ``,
    expectedBlocked: [],
  },
  {
    name: "Consecutive User-agent grouping — Disallow:/ applied to both",
    robotsTxt: `User-agent: GPTBot
User-agent: ClaudeBot
Disallow: /

User-agent: *
Allow: /
`,
    expectedBlocked: ["gptbot", "claudebot"],
  },
  {
    name: "Disallow with no value (means allow everything) — not blocked",
    robotsTxt: `User-agent: *
Disallow:
`,
    expectedBlocked: [],
  },
];

let pass = 0;
let fail = 0;
for (const c of cases) {
  const got = findBlockedAiBots(c.robotsTxt, AI_BOTS).sort();
  const want = [...c.expectedBlocked].sort();
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) {
    console.log(`  PASS  ${c.name}`);
    pass++;
  } else {
    console.log(`  FAIL  ${c.name}`);
    console.log(`        got:  ${JSON.stringify(got)}`);
    console.log(`        want: ${JSON.stringify(want)}`);
    fail++;
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
