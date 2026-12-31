export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';

export interface GroqClientConfig {
  apiKey: string;
  model?: string;
}

export interface SafeFetchResult {
  finalUrl: string;
  html: string;
  status: number;
  contentType: string;
}

export interface Module1ServerDeps {
  validatePublicUrl: (rawUrl: string) => Promise<URL>;
  safeFetchText: (
    url: string,
    timeoutMs?: number,
    maxBytes?: number,
    acceptHeader?: string
  ) => Promise<SafeFetchResult | null>;
}

export interface RobotsResult {
  checked: boolean;
  url: string;
  found: boolean;
  homepageAllowed: boolean;
  disallowedPaths: string[];
  note: string;
}

export interface CrawledPageData {
  url: string;
  canonicalUrl: string;
  pageType: string;
  title: string;
  metaDescription: string;
  ogSiteName: string;
  headings: string[];
  navLinks: string[];
  jsonLd: string[];
  textExcerpt: string;
  wordCount: number;
  contactHints: string[];
  httpStatus: number;
}

// ---- HTML Parsing Helpers ----

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n >= 32 && n <= 126 ? String.fromCharCode(n) : ' ';
    })
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, ' '));
}

function extractTagContent(html: string, regex: RegExp): string {
  const m = html.match(regex);
  return m?.[1] ? stripTags(m[1]) : '';
}

function extractMetaContent(html: string, attrName: string, attrValue: string): string {
  const p1 = new RegExp(
    `<meta[^>]*${attrName}=["']${attrValue}["'][^>]*content=["']([^"']+)["'][^>]*>`,
    'i'
  );
  const p2 = new RegExp(
    `<meta[^>]*content=["']([^"']+)["'][^>]*${attrName}=["']${attrValue}["'][^>]*>`,
    'i'
  );
  const match = html.match(p1) || html.match(p2);
  return match?.[1] ? decodeEntities(match[1]) : '';
}

function extractCanonicalUrl(html: string, fallbackUrl: string): string {
  const m1 = html.match(/<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["'][^>]*>/i);
  const m2 = html.match(/<link[^>]*href=["']([^"']+)["'][^>]*rel=["']canonical["'][^>]*>/i);
  const raw = (m1?.[1] || m2?.[1] || '').trim();
  if (!raw) return fallbackUrl;
  try {
    return new URL(raw, fallbackUrl).toString();
  } catch {
    return fallbackUrl;
  }
}

function extractHeadings(html: string): string[] {
  const results: string[] = [];
  const regex = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(html)) !== null && results.length < 20) {
    const text = stripTags(m[1]);
    if (text && text.length >= 2 && text.length <= 160 && !results.includes(text)) {
      results.push(text);
    }
  }
  return results;
}

function extractNavLinks(html: string): string[] {
  const results: string[] = [];
  const navBlocks = html.match(/<(nav|header)[\s\S]*?<\/\1>/gi) || [];
  const source = navBlocks.length ? navBlocks.join(' ') : html.slice(0, 20000);
  const regex = /<a[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(source)) !== null && results.length < 24) {
    const text = stripTags(m[1]);
    if (
      text &&
      text.length >= 2 &&
      text.length <= 42 &&
      !/^(skip to|menu|close|search|login|sign in|cart|0)$/i.test(text) &&
      !results.includes(text)
    ) {
      results.push(text);
    }
  }
  return results;
}

function extractJsonLdSnippets(html: string): string[] {
  const snippets: string[] = [];
  const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(html)) !== null && snippets.length < 4) {
    const raw = m[1].trim();
    if (raw && raw.length <= 3500) {
      snippets.push(raw);
    }
  }
  return snippets;
}

function extractVisibleText(html: string, maxChars = 4200): { text: string; wordCount: number } {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  const full = decodeEntities(cleaned);
  const words = full ? full.split(/\s+/).filter(Boolean).length : 0;
  return { text: full.slice(0, maxChars), wordCount: words };
}

function extractContactHints(html: string, visibleText: string): string[] {
  const hints: string[] = [];
  const mailMatches = html.match(/mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi) || [];
  mailMatches.slice(0, 3).forEach((m) => {
    const clean = m.replace(/^mailto:/i, '').trim();
    if (clean && !hints.includes(clean)) hints.push(`Email: ${clean}`);
  });
  const telMatches = html.match(/tel:([+\d\s().-]{7,20})/gi) || [];
  telMatches.slice(0, 2).forEach((m) => {
    const clean = m.replace(/^tel:/i, '').trim();
    if (clean && !hints.includes(clean)) hints.push(`Phone: ${clean}`);
  });
  const addrMatch = html.match(/<address[^>]*>([\s\S]*?)<\/address>/i);
  if (addrMatch?.[1]) {
    const cleanAddr = stripTags(addrMatch[1]).slice(0, 180);
    if (cleanAddr) hints.push(`Address: ${cleanAddr}`);
  }
  // Check literal street/postal cue only if present
  if (hints.length < 4) {
    const locRegex = /\b(?:headquartered in|located in|based in|serving)\s+([A-Z][A-Za-z\s,.-]{3,55})/i;
    const lm = visibleText.match(locRegex);
    if (lm?.[0]) {
      hints.push(lm[0].trim().slice(0, 120));
    }
  }
  return hints.slice(0, 5);
}

function classifyPageType(urlStr: string, isHomepage: boolean): string {
  if (isHomepage) return 'Homepage';
  try {
    const p = new URL(urlStr).pathname.toLowerCase();
    if (/\/(about|company|who-we-are|our-story|team|mission)/.test(p)) return 'About';
    if (/\/(services|solutions|what-we-do|capabilities|offerings|treatments)/.test(p)) return 'Services';
    if (/\/(products|shop|store|catalog|collections|category|items)/.test(p)) return 'Products / Shop';
    if (/\/(pricing|plans|packages|quote)/.test(p)) return 'Pricing';
    if (/\/(contact|support|help|book|schedule|demo)/.test(p)) return 'Contact / Conversion';
    if (/\/(locations|offices|areas-served|find-us|branches|stores)/.test(p)) return 'Locations';
    if (/\/(industries|sectors|use-cases|who-we-serve|customers)/.test(p)) return 'Industries / Audience';
    if (/\/(blog|resources|guides|articles|insights|news|faq)/.test(p)) return 'Content / Resources';
    if (/\/(case-stud|portfolio|work|projects|testimonials|reviews)/.test(p)) return 'Proof / Case Studies';
    return 'Key Internal Page';
  } catch {
    return 'Internal Page';
  }
}

export function normalizeUrlForDedup(urlStr: string): string {
  try {
    const u = new URL(urlStr);
    u.hash = '';
    // Remove common tracking parameters
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'].forEach((k) =>
      u.searchParams.delete(k)
    );
    const cleanedPath = u.pathname.replace(/\/+$/, '') || '/';
    return `${u.origin.toLowerCase()}${cleanedPath}${u.search}`;
  } catch {
    return urlStr.trim().toLowerCase().replace(/\/+$/, '');
  }
}

// ---- robots.txt Compliance ----

function parseRobotsDisallows(robotsText: string): { disallowed: string[]; allowed: string[] } {
  const lines = robotsText.split(/\r?\n/);
  let currentAgents: string[] = [];
  let seenRuleInBlock = false;
  const disallowed: string[] = [];
  const allowed: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.split('#')[0].trim();
    if (!line) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const directive = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (directive === 'user-agent') {
      if (seenRuleInBlock) {
        currentAgents = [];
        seenRuleInBlock = false;
      }
      currentAgents.push(value.toLowerCase());
    } else if (directive === 'disallow' || directive === 'allow') {
      seenRuleInBlock = true;
      const applies = currentAgents.some(
        (a) => a === '*' || a.includes('meridianseo')
      );
      if (!applies || !value) continue;
      if (directive === 'disallow' && !disallowed.includes(value)) disallowed.push(value);
      if (directive === 'allow' && !allowed.includes(value)) allowed.push(value);
    }
  }
  return { disallowed, allowed };
}

export function isPathAllowedByRobots(pathname: string, disallowed: string[], allowed: string[]): boolean {
  let longestDisallow = -1;
  let longestAllow = -1;
  const matchRule = (rule: string, target: string) => {
    const escaped = rule
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*');
    const regex = new RegExp(`^${escaped}`);
    return regex.test(target);
  };

  for (const d of disallowed) {
    if (matchRule(d, pathname) && d.length > longestDisallow) {
      longestDisallow = d.length;
    }
  }
  for (const a of allowed) {
    if (matchRule(a, pathname) && a.length > longestAllow) {
      longestAllow = a.length;
    }
  }
  if (longestDisallow === -1) return true;
  return longestAllow >= longestDisallow;
}

export async function fetchRobotsInfo(
  originUrl: URL,
  safeFetchText: Module1ServerDeps['safeFetchText']
): Promise<{ info: RobotsResult; allowedRules: string[] }> {
  const robotsUrl = new URL('/robots.txt', originUrl.origin).toString();
  try {
    const fetched = await safeFetchText(robotsUrl, 4000, 120_000, 'text/plain,*/*;q=0.5');
    if (!fetched || fetched.status !== 200 || !fetched.html.trim()) {
      return {
        info: {
          checked: true,
          url: robotsUrl,
          found: false,
          homepageAllowed: true,
          disallowedPaths: [],
          note: 'No robots.txt file found; proceeding with polite crawl limits.',
        },
        allowedRules: [],
      };
    }
    const parsed = parseRobotsDisallows(fetched.html);
    const homeAllowed = isPathAllowedByRobots('/', parsed.disallowed, parsed.allowed);
    return {
      info: {
        checked: true,
        url: robotsUrl,
        found: true,
        homepageAllowed: homeAllowed,
        disallowedPaths: parsed.disallowed.slice(0, 20),
        note: homeAllowed
          ? parsed.disallowed.length
            ? `robots.txt found (${parsed.disallowed.length} disallowed path rules respected).`
            : 'robots.txt found with no blocking rules for public crawling.'
          : 'robots.txt disallows crawling the homepage. Respecting site restriction.',
      },
      allowedRules: parsed.allowed,
    };
  } catch {
    return {
      info: {
        checked: true,
        url: robotsUrl,
        found: false,
        homepageAllowed: true,
        disallowedPaths: [],
        note: 'Could not read robots.txt; proceeding with polite crawl limits.',
      },
      allowedRules: [],
    };
  }
}

function discoverInternalPages(
  html: string,
  baseUrl: string,
  robots: RobotsResult,
  allowedRules: string[]
): { candidates: string[]; duplicatesSkipped: number; blockedByRobots: number } {
  const base = new URL(baseUrl);
  const seen = new Set<string>([normalizeUrlForDedup(baseUrl)]);
  const scored: Array<{ url: string; score: number }> = [];
  let duplicatesSkipped = 0;
  let blockedByRobots = 0;

  const regex = /<a[^>]*href=["']([^"'#]+)["'][^>]*>/gi;
  let m: RegExpExecArray | null;

  while ((m = regex.exec(html)) !== null) {
    const href = m[1].trim();
    if (
      !href ||
      href.startsWith('mailto:') ||
      href.startsWith('tel:') ||
      href.startsWith('javascript:') ||
      href.startsWith('data:')
    ) {
      continue;
    }
    try {
      const resolved = new URL(href, base.toString());
      if (resolved.origin !== base.origin) continue;
      if (
        /\.(pdf|jpg|jpeg|png|gif|svg|webp|ico|zip|css|js|xml|json|mp4|mp3|woff2?)$/i.test(
          resolved.pathname
        )
      ) {
        continue;
      }
      if (/\/(login|signin|signup|register|cart|checkout|account|wp-admin|privacy|terms|cookie)/i.test(resolved.pathname)) {
        continue;
      }

      const normKey = normalizeUrlForDedup(resolved.toString());
      if (seen.has(normKey)) {
        duplicatesSkipped += 1;
        continue;
      }
      seen.add(normKey);

      if (
        robots.found &&
        !isPathAllowedByRobots(resolved.pathname + resolved.search, robots.disallowedPaths, allowedRules)
      ) {
        blockedByRobots += 1;
        continue;
      }

      const p = resolved.pathname.toLowerCase();
      const depth = p.split('/').filter(Boolean).length;
      if (depth > 3) continue;

      let score = 2;
      if (/\/(about|company|who-we-are|our-story)/.test(p)) score = 12;
      else if (/\/(services|solutions|what-we-do|offerings|treatments|capabilities)/.test(p)) score = 11;
      else if (/\/(products|shop|store|collections|catalog|categories)/.test(p)) score = 10;
      else if (/\/(pricing|plans|packages)/.test(p)) score = 9;
      else if (/\/(locations|offices|areas-served|find-us)/.test(p)) score = 9;
      else if (/\/(contact|demo|quote|book)/.test(p)) score = 8;
      else if (/\/(industries|use-cases|who-we-serve|customers)/.test(p)) score = 8;
      else if (/\/(blog|resources|guides|faq|case-stud)/.test(p)) score = 6;
      else if (depth === 1) score = 5;

      scored.push({ url: resolved.toString(), score });
    } catch {
      // Skip malformed URLs
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return {
    candidates: scored.slice(0, 5).map((item) => item.url),
    duplicatesSkipped,
    blockedByRobots,
  };
}

function summarizeCrawledPage(url: string, html: string, status: number, isHomepage: boolean): CrawledPageData {
  const { text, wordCount } = extractVisibleText(html, 4200);
  return {
    url,
    canonicalUrl: extractCanonicalUrl(html, url),
    pageType: classifyPageType(url, isHomepage),
    title: extractTagContent(html, /<title[^>]*>([\s\S]*?)<\/title>/i),
    metaDescription:
      extractMetaContent(html, 'name', 'description') ||
      extractMetaContent(html, 'property', 'og:description'),
    ogSiteName: extractMetaContent(html, 'property', 'og:site_name'),
    headings: extractHeadings(html),
    navLinks: extractNavLinks(html),
    jsonLd: extractJsonLdSnippets(html),
    textExcerpt: text,
    wordCount,
    contactHints: extractContactHints(html, text),
    httpStatus: status,
  };
}

export function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function sanitizeJsonOutput(raw: string | undefined): Record<string, unknown> {
  if (!raw) return {};
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error('AI returned unreadable structured output. Please retry this step.');
  }
}

export function formatGroqError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/missing GROQ_API_KEY/i.test(msg)) {
    return 'Groq API is not configured on this server (missing GROQ_API_KEY). Add GROQ_API_KEY in Settings > Secrets, then retry this step.';
  }
  if (/401|403|invalid_api_key|authentication|unauthorized|forbidden/i.test(msg)) {
    return 'Groq API key was rejected. Verify GROQ_API_KEY in Settings > Secrets, then retry this step.';
  }
  if (/429|rate.?limit|quota|tokens per minute|requests per day/i.test(msg)) {
    return 'Groq API rate limit or quota reached. Please wait briefly and retry this step.';
  }
  if (/model_not_found|decommissioned|does not exist|invalid model/i.test(msg)) {
    return `Configured Groq model is unavailable or deprecated. Check GROQ_MODEL or use ${DEFAULT_GROQ_MODEL}.`;
  }
  if (/timeout|abort/i.test(msg)) {
    return 'Groq analysis timed out before completing. Please retry this step.';
  }
  return msg.slice(0, 260) || 'Groq AI analysis failed. Please retry this step.';
}

export async function callGroqJson(params: {
  groq: GroqClientConfig | null;
  systemInstruction: string;
  schemaShape: string;
  input: Record<string, unknown>;
  maxTokens?: number;
}): Promise<Record<string, unknown>> {
  const apiKey = params.groq?.apiKey?.trim() || '';
  if (!apiKey || /^MY_GROQ_API_KEY$/i.test(apiKey)) {
    throw new Error('Groq API is not configured on this server (missing GROQ_API_KEY).');
  }
  const model = params.groq?.model?.trim() || DEFAULT_GROQ_MODEL;

  const payload: Record<string, unknown> = {
    model,
    messages: [
      {
        role: 'system',
        content:
          `${params.systemInstruction}\n\n` +
          `Respond ONLY with a single valid JSON object matching this exact structure (no markdown fences, no commentary):\n${params.schemaShape}`,
      },
      {
        role: 'user',
        content: JSON.stringify(params.input),
      },
    ],
    response_format: { type: 'json_object' },
    temperature: 0.2,
    max_tokens: params.maxTokens ?? 4096,
  };

  // Use low reasoning effort on GPT-OSS models for fast, reliable JSON generation
  if (/gpt-oss/i.test(model)) {
    payload.reasoning_effort = 'low';
  }

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(45_000),
  });

  if (!response.ok) {
    let detail = `Groq API HTTP ${response.status}`;
    try {
      const errJson = (await response.json()) as {
        error?: { message?: string; code?: string; type?: string };
      };
      const codePart = errJson?.error?.code ? ` (${errJson.error.code})` : '';
      const msgPart = errJson?.error?.message || '';
      if (msgPart) detail = `Groq API HTTP ${response.status}${codePart}: ${msgPart}`;
    } catch {
      const rawText = await response.text().catch(() => '');
      if (rawText) detail = `Groq API HTTP ${response.status}: ${rawText.slice(0, 220)}`;
    }
    throw new Error(detail);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('Groq returned an empty response. Please retry this step.');
  }
  return sanitizeJsonOutput(content);
}

export function compactPagesForPrompt(pages: CrawledPageData[], maxExcerpt = 2200, maxPages = 6) {
  return pages.slice(0, maxPages).map((p) => ({
    url: p.url,
    pageType: p.pageType,
    title: p.title,
    metaDescription: p.metaDescription,
    ogSiteName: p.ogSiteName,
    headings: p.headings.slice(0, 12),
    navLinks: p.navLinks.slice(0, 15),
    jsonLd: p.jsonLd.slice(0, 2),
    contactHints: p.contactHints,
    wordCount: p.wordCount,
    textExcerpt: p.textExcerpt.slice(0, maxExcerpt),
  }));
}

// ---- Step 1: Real Polite Website Crawl ----

export async function executeModule1Crawl(
  rawUrl: string,
  deps: Module1ServerDeps
): Promise<{
  status: 'Completed' | 'Partially Completed' | 'Failed';
  normalizedUrl: string;
  robotsInfo: RobotsResult;
  crawledPages: CrawledPageData[];
  duplicatePagesSkipped: number;
  warnings: string[];
  summary: string;
  error?: string;
}> {
  let validated: URL;
  try {
    validated = await deps.validatePublicUrl(rawUrl);
  } catch (err) {
    return {
      status: 'Failed',
      normalizedUrl: rawUrl,
      robotsInfo: {
        checked: false,
        url: '',
        found: false,
        homepageAllowed: false,
        disallowedPaths: [],
        note: 'URL validation failed before crawling.',
      },
      crawledPages: [],
      duplicatePagesSkipped: 0,
      warnings: [],
      summary: '',
      error: err instanceof Error ? err.message : 'Invalid website URL.',
    };
  }

  const warnings: string[] = [];
  const { info: robotsInfo, allowedRules } = await fetchRobotsInfo(validated, deps.safeFetchText);

  if (robotsInfo.found && !robotsInfo.homepageAllowed) {
    return {
      status: 'Failed',
      normalizedUrl: validated.toString(),
      robotsInfo,
      crawledPages: [],
      duplicatePagesSkipped: 0,
      warnings: ['Site robots.txt disallows crawling the homepage.'],
      summary: '',
      error:
        'This website restricts automated crawling via robots.txt. You can optionally upload a client brief to continue Module 1 analysis.',
    };
  }

  let homeRes: SafeFetchResult | null = null;
  try {
    homeRes = await deps.safeFetchText(
      validated.toString(),
      9000,
      1_500_000,
      'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5'
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Website could not be reached.';
    return {
      status: 'Failed',
      normalizedUrl: validated.toString(),
      robotsInfo,
      crawledPages: [],
      duplicatePagesSkipped: 0,
      warnings: [],
      summary: '',
      error: /timeout|abort/i.test(msg)
        ? 'The website timed out before returning content. Please retry or check the URL.'
        : msg,
    };
  }

  if (!homeRes || !homeRes.html) {
    return {
      status: 'Failed',
      normalizedUrl: validated.toString(),
      robotsInfo,
      crawledPages: [],
      duplicatePagesSkipped: 0,
      warnings: [],
      summary: '',
      error:
        'Unable to retrieve readable HTML from this URL (the site may block automated requests, return an HTTP error, or require login).',
    };
  }

  if (homeRes.status >= 400) {
    return {
      status: 'Failed',
      normalizedUrl: homeRes.finalUrl,
      robotsInfo,
      crawledPages: [],
      duplicatePagesSkipped: 0,
      warnings: [],
      summary: '',
      error: `The website returned HTTP ${homeRes.status} and could not be analyzed.`,
    };
  }

  const homePage = summarizeCrawledPage(homeRes.finalUrl, homeRes.html, homeRes.status, true);
  if (homePage.wordCount < 25 && !homePage.metaDescription && homePage.headings.length === 0) {
    warnings.push(
      'Homepage returned very little readable HTML text (it may rely heavily on client-side JavaScript rendering).'
    );
  }

  const discovered = discoverInternalPages(homeRes.html, homeRes.finalUrl, robotsInfo, allowedRules);
  let duplicatePagesSkipped = discovered.duplicatesSkipped;
  if (discovered.blockedByRobots > 0) {
    warnings.push(`Skipped ${discovered.blockedByRobots} internal link(s) disallowed by robots.txt.`);
  }

  const seenCanonicals = new Set<string>([normalizeUrlForDedup(homePage.canonicalUrl)]);
  const pages: CrawledPageData[] = [homePage];

  for (const linkUrl of discovered.candidates) {
    await sleep(180); // Polite spacing between requests
    try {
      const subRes = await deps.safeFetchText(
        linkUrl,
        6500,
        1_200_000,
        'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5'
      );
      if (!subRes || subRes.status >= 400 || !subRes.html) continue;
      if (
        !subRes.contentType.includes('text/html') &&
        !subRes.contentType.includes('application/xhtml+xml')
      ) {
        continue;
      }
      const summary = summarizeCrawledPage(subRes.finalUrl, subRes.html, subRes.status, false);
      const canonKey = normalizeUrlForDedup(summary.canonicalUrl);
      if (seenCanonicals.has(canonKey)) {
        duplicatePagesSkipped += 1;
        continue;
      }
      seenCanonicals.add(canonKey);
      pages.push(summary);
    } catch {
      warnings.push(`Could not fetch internal page: ${linkUrl}`);
    }
  }

  const isPartial =
    warnings.length > 0 || (homePage.wordCount < 25 && pages.length === 1);

  return {
    status: isPartial ? 'Partially Completed' : 'Completed',
    normalizedUrl: homeRes.finalUrl,
    robotsInfo,
    crawledPages: pages,
    duplicatePagesSkipped,
    warnings,
    summary: `Crawled ${pages.length} unique ${pages.length === 1 ? 'page' : 'pages'}${duplicatePagesSkipped > 0 ? ` (${duplicatePagesSkipped} duplicate link${duplicatePagesSkipped === 1 ? '' : 's'} consolidated)` : ''}.`,
  };
}

// ---- Step 2: Business Overview Extraction ----

export async function executeModule1ExtractBusiness(
  params: {
    websiteUrl: string;
    crawledPages: CrawledPageData[];
    clientBriefText?: string;
  },
  groq: GroqClientConfig | null
) {
  if (!groq?.apiKey) {
    throw new Error('Groq API is not configured on this server (missing GROQ_API_KEY). Add GROQ_API_KEY in Settings > Secrets, then retry this step.');
  }
  const hasPages = params.crawledPages.length > 0;
  const hasBrief = Boolean(params.clientBriefText?.trim());
  if (!hasPages && !hasBrief) {
    throw new Error('No crawled website content or client brief available to extract business information.');
  }

  try {
    const parsed = await callGroqJson({
      groq,
      systemInstruction:
        'You are a factual SEO business analyst. Extract business details ONLY from the provided crawled website pages and optional client brief. ' +
        'STRICT ANTI-FABRICATION RULES: ' +
        '1. NEVER invent or simply copy the domain name as the business name. Look at og:site_name, JSON-LD Organization/Brand/LocalBusiness name, logo/header/title, copyright notice, or client brief. If truly not stated, output "Not Found". ' +
        '2. If industry, business model, website purpose, or location cannot be verified from actual text, output "Not Found" or "Unable to Verify". ' +
        '3. Attach the exact sourceUrl from crawledPages where each detail was observed. ' +
        '4. Consolidate duplicates cleanly. ' +
        '5. List every detail that could not be verified in missingDetails. ' +
        '6. Use ONLY provenance values: "Extracted", "Client Provided", or "AI Inferred".',
      schemaShape: JSON.stringify({
        businessName: { value: 'string', sourceUrl: 'string', provenance: 'Extracted | Client Provided | AI Inferred' },
        industry: { value: 'string', sourceUrl: 'string', provenance: 'Extracted | Client Provided | AI Inferred' },
        businessCategory: { value: 'string', sourceUrl: 'string', provenance: 'Extracted | Client Provided | AI Inferred' },
        businessModel: { value: 'string', evidence: 'string', sourceUrl: 'string', provenance: 'Extracted | Client Provided | AI Inferred' },
        websitePurpose: { value: 'string', sourceUrl: 'string', provenance: 'Extracted | Client Provided | AI Inferred' },
        location: { value: 'string', sourceUrl: 'string', provenance: 'Extracted | Client Provided | AI Inferred' },
        productsServices: [{ name: 'string', description: 'string', category: 'string', sourceUrl: 'string', provenance: 'Extracted | Client Provided | AI Inferred' }],
        mainCategories: ['string'],
        importantPages: [{ title: 'string', url: 'string', pageType: 'string', summary: 'string' }],
        missingDetails: ['string'],
        summary: 'string',
      }),
      input: {
        websiteUrl: params.websiteUrl,
        optionalClientBrief: params.clientBriefText?.slice(0, 4000) || '',
        crawledPages: compactPagesForPrompt(params.crawledPages, 2400),
      },
    });

    const nowIso = new Date().toISOString();
    const overview = {
      ...parsed,
      updatedAtIso: nowIso,
    };
    const missingCount = Array.isArray(parsed.missingDetails) ? parsed.missingDetails.length : 0;
    const isPartial = !hasPages || missingCount >= 3;
    return {
      status: isPartial ? 'Partially Completed' : 'Completed',
      businessOverview: overview,
      summary: String(parsed.summary || 'Extracted factual business profile from crawled pages.').slice(0, 260),
    };
  } catch (err) {
    throw new Error(formatGroqError(err));
  }
}

// ---- Step 3: Business Needs & Objectives Analysis ----

export async function executeModule1AnalyzeObjectives(
  params: {
    websiteUrl: string;
    crawledPages: CrawledPageData[];
    businessOverview: Record<string, unknown> | null;
    clientBriefText?: string;
  },
  groq: GroqClientConfig | null
) {
  if (!groq?.apiKey) {
    throw new Error('Groq API is not configured on this server (missing GROQ_API_KEY). Add GROQ_API_KEY in Settings > Secrets, then retry this step.');
  }

  const clientBriefUsed = Boolean(params.clientBriefText?.trim());

  try {
    const parsed = await callGroqJson({
      groq,
      systemInstruction:
        'You are a senior SEO strategist analyzing a business website to identify its Business Needs & Objectives. ' +
        'STRICT RULES: ' +
        '1. Never pretend AI-inferred objectives are confirmed client instructions! Mark website-inferred items as "AI Inferred"; mark items explicitly stated in optionalClientBrief as "Client Provided". ' +
        '2. Analyze website purpose, business model, products/services, structure, conversion opportunities (forms, quotes, demo, cart, phone, booking), categories, and messaging. ' +
        '3. Every potential objective must explain WHY it was identified based on real page evidence and cite a real sourceUrl. ' +
        '4. If no client brief was provided, note that in limitations — do NOT invent client expectations.',
      schemaShape: JSON.stringify({
        primaryBusinessPurpose: {
          statement: 'string',
          evidence: 'string',
          sourceUrl: 'string',
          provenance: 'Extracted | AI Inferred | Client Provided',
        },
        potentialObjectives: [
          {
            title: 'string',
            description: 'string',
            whyIdentified: 'string',
            sourceUrl: 'string',
            provenance: 'AI Inferred | Client Provided',
          },
        ],
        importantOfferings: [{ name: 'string', role: 'string', sourceUrl: 'string' }],
        conversionOpportunities: [
          {
            opportunity: 'string',
            evidence: 'string',
            pageUrl: 'string',
            whyItMatters: 'string',
            provenance: 'Observed | AI Inferred',
          },
        ],
        growthOpportunities: [
          {
            opportunity: 'string',
            reasoning: 'string',
            sourceUrl: 'string',
            provenance: 'AI Inferred | Client Provided',
          },
        ],
        limitations: ['string'],
      }),
      input: {
        websiteUrl: params.websiteUrl,
        clientBriefProvided: clientBriefUsed,
        optionalClientBrief: params.clientBriefText?.slice(0, 4000) || '',
        businessOverview: params.businessOverview,
        crawledPages: compactPagesForPrompt(params.crawledPages, 1800),
      },
    });

    const objs = Array.isArray(parsed.potentialObjectives) ? parsed.potentialObjectives : [];
    const businessNeeds = {
      ...parsed,
      potentialObjectives: objs.slice(0, 8).map((o, idx) => ({
        ...(o as Record<string, unknown>),
        id: `obj_${idx + 1}`,
      })),
      clientBriefUsed,
      updatedAtIso: new Date().toISOString(),
    };

    return {
      status: 'Completed' as const,
      businessNeeds,
      summary: `Identified ${businessNeeds.potentialObjectives.length} business objective${businessNeeds.potentialObjectives.length === 1 ? '' : 's'} and ${(Array.isArray(parsed.conversionOpportunities) ? parsed.conversionOpportunities.length : 0)} conversion opportunities.`,
    };
  } catch (err) {
    throw new Error(formatGroqError(err));
  }
}

// ---- Step 4: Evidence-Based Target Audience Analysis ----

export async function executeModule1AnalyzeAudience(
  params: {
    websiteUrl: string;
    crawledPages: CrawledPageData[];
    businessOverview: Record<string, unknown> | null;
    businessNeeds: Record<string, unknown> | null;
    clientBriefText?: string;
  },
  groq: GroqClientConfig | null
) {
  if (!groq?.apiKey) {
    throw new Error('Groq API is not configured on this server (missing GROQ_API_KEY). Add GROQ_API_KEY in Settings > Secrets, then retry this step.');
  }

  try {
    const parsed = await callGroqJson({
      groq,
      systemInstruction:
        'You are an SEO audience researcher. Analyze ONLY the supplied crawled pages, business overview, business needs, and optional client brief. ' +
        'STRICT ANTI-FABRICATION RULES: ' +
        '1. NEVER invent age groups, household income, gender, hobbies, or personal demographics! Leave evidenceBasedDemographics as [] unless literally stated in the website text or client brief, and explain why in omittedDemographicsNote. ' +
        '2. NEVER invent customer cities/countries if no location or service area is stated in the evidence. ' +
        '3. Clearly distinguish "Observed" (explicitly named on site) from "AI Inferred" (logically inferred from offerings/messaging). ' +
        '4. Provide concrete Informational, Commercial, and Transactional search intent signals grounded in actual pages/products/services, with evidence and sourceUrl.',
      schemaShape: JSON.stringify({
        classification: 'B2B | B2C | B2B & B2C | Unable to Verify',
        classificationEvidence: 'string',
        segments: [
          {
            name: 'string',
            type: 'B2B | B2C | Both | Unable to Verify',
            description: 'string',
            needs: ['string'],
            evidence: 'string',
            sourceUrls: ['string'],
            provenance: 'Observed | AI Inferred',
          },
        ],
        potentialLocations: [
          {
            location: 'string',
            basis: 'string',
            sourceUrl: 'string',
            provenance: 'Observed | AI Inferred',
          },
        ],
        searchIntentSignals: {
          informational: [{ queryOrTopic: 'string', evidence: 'string', sourceUrl: 'string' }],
          commercial: [{ queryOrTopic: 'string', evidence: 'string', sourceUrl: 'string' }],
          transactional: [{ queryOrTopic: 'string', evidence: 'string', sourceUrl: 'string' }],
        },
        evidenceBasedDemographics: [{ label: 'string', value: 'string', sourceUrl: 'string' }],
        omittedDemographicsNote: 'string',
        limitations: ['string'],
      }),
      input: {
        websiteUrl: params.websiteUrl,
        optionalClientBrief: params.clientBriefText?.slice(0, 3000) || '',
        businessOverview: params.businessOverview,
        businessNeeds: params.businessNeeds,
        crawledPages: compactPagesForPrompt(params.crawledPages, 1700),
      },
    });

    const segs = Array.isArray(parsed.segments) ? parsed.segments : [];
    const targetAudience = {
      ...parsed,
      segments: segs.slice(0, 6).map((s, idx) => ({
        ...(s as Record<string, unknown>),
        id: `seg_${idx + 1}`,
      })),
      updatedAtIso: new Date().toISOString(),
    };
    const isPartial = parsed.classification === 'Unable to Verify' || segs.length === 0;
    return {
      status: isPartial ? 'Partially Completed' : 'Completed',
      targetAudience,
      summary: `Classified as ${String(parsed.classification || 'Unable to Verify')} with ${targetAudience.segments.length} evidence-backed audience segment${targetAudience.segments.length === 1 ? '' : 's'}.`,
    };
  } catch (err) {
    throw new Error(formatGroqError(err));
  }
}

// ---- Step 5: AI-Generated SEO Goal Recommendations ----

export async function executeModule1GenerateGoals(
  params: {
    websiteUrl: string;
    businessOverview: Record<string, unknown> | null;
    businessNeeds: Record<string, unknown> | null;
    targetAudience: Record<string, unknown> | null;
    clientBriefText?: string;
  },
  groq: GroqClientConfig | null
) {
  if (!groq?.apiKey) {
    throw new Error('Groq API is not configured on this server (missing GROQ_API_KEY). Add GROQ_API_KEY in Settings > Secrets, then retry this step.');
  }

  try {
    const parsed = await callGroqJson({
      groq,
      systemInstruction:
        'You are a principal SEO strategist recommending tailored, evidence-backed SEO goals for a specific website. ' +
        'STRICT RULES: ' +
        '1. Recommend ONE sharp, tailored Primary SEO Goal and 3 to 5 tailored Secondary SEO Goals directly derived from the business model, offerings, audience, and site structure. Do NOT output a generic cookie-cutter list. ' +
        '2. Explain the concrete reasoning and evidence behind EVERY goal, referencing actual sourceUrls. ' +
        '3. Assign realistic priorities (High / Medium / Low). ' +
        '4. Propose measurable indicators (e.g., Organic clicks, Qualified demo leads, Local pack impressions, Product page clicks) clearly as PROPOSED success metrics — NEVER claim current rankings, traffic numbers, or guaranteed results! ' +
        '5. All AI recommendations remain clearly labeled "AI Recommended" and separate from confirmed client instructions.',
      schemaShape: JSON.stringify({
        primaryGoal: {
          title: 'string',
          category: 'string',
          priority: 'High | Medium | Low',
          reasoning: 'string',
          evidence: 'string',
          sourceUrls: ['string'],
          proposedMetrics: ['string'],
        },
        secondaryGoals: [
          {
            title: 'string',
            category: 'string',
            priority: 'High | Medium | Low',
            reasoning: 'string',
            evidence: 'string',
            sourceUrls: ['string'],
            proposedMetrics: ['string'],
          },
        ],
      }),
      input: {
        websiteUrl: params.websiteUrl,
        optionalClientBrief: params.clientBriefText?.slice(0, 3000) || '',
        businessOverview: params.businessOverview,
        businessNeeds: params.businessNeeds,
        targetAudience: params.targetAudience,
      },
    });

    const primaryRaw = (parsed.primaryGoal || {}) as Record<string, unknown>;
    const secRaw = Array.isArray(parsed.secondaryGoals) ? parsed.secondaryGoals : [];

    const seoGoals = {
      primaryGoal: {
        ...primaryRaw,
        id: 'goal_primary',
        status: 'AI Recommended',
        provenance: 'AI Inferred',
      },
      secondaryGoals: secRaw.slice(0, 5).map((g, idx) => ({
        ...(g as Record<string, unknown>),
        id: `goal_sec_${idx + 1}`,
        status: 'AI Recommended',
        provenance: 'AI Inferred',
      })),
      externalDataNotice:
        'Google Search Console and GA4 are not connected. All listed success metrics are proposed measurement indicators — no current rankings, traffic volumes, or conversions are claimed.',
      updatedAtIso: new Date().toISOString(),
    };

    return {
      status: 'Completed' as const,
      seoGoals,
      summary: `Recommended 1 primary goal and ${seoGoals.secondaryGoals.length} tailored secondary SEO goals (proposed indicators only).`,
    };
  } catch (err) {
    throw new Error(formatGroqError(err));
  }
}

// ---- Step 6: Deterministic Final Report Assembly ----

export function executeModule1BuildReport(params: {
  websiteUrl: string;
  crawledPages: CrawledPageData[];
  businessOverview: Record<string, unknown> | null;
  businessNeeds: Record<string, unknown> | null;
  targetAudience: Record<string, unknown> | null;
  seoGoals: Record<string, unknown> | null;
  clientBriefText?: string;
}) {
  const bo = params.businessOverview as {
    businessName?: { value?: string };
    industry?: { value?: string };
    businessModel?: { value?: string };
    websitePurpose?: { value?: string };
    location?: { value?: string };
    missingDetails?: string[];
    summary?: string;
  } | null;

  const bn = params.businessNeeds as {
    primaryBusinessPurpose?: { statement?: string };
    potentialObjectives?: Array<{ title?: string }>;
    conversionOpportunities?: Array<{ opportunity?: string }>;
    limitations?: string[];
  } | null;

  const ta = params.targetAudience as {
    classification?: string;
    classificationEvidence?: string;
    segments?: Array<{ name?: string; type?: string }>;
    omittedDemographicsNote?: string;
    limitations?: string[];
  } | null;

  const sg = params.seoGoals as {
    primaryGoal?: Record<string, unknown>;
    secondaryGoals?: Array<Record<string, unknown>>;
    externalDataNotice?: string;
  } | null;

  const businessName =
    bo?.businessName?.value && bo.businessName.value !== 'Not Found'
      ? bo.businessName.value
      : 'Not Found';

  const keyInsights: string[] = [];
  if (bo?.businessModel?.value && bo.businessModel.value !== 'Unable to Verify') {
    keyInsights.push(`Operating model identified: ${bo.businessModel.value}${bo.industry?.value && bo.industry.value !== 'Not Found' ? ` (${bo.industry.value})` : ''}.`);
  }
  if (bn?.potentialObjectives?.length) {
    keyInsights.push(`Identified ${bn.potentialObjectives.length} potential business objectives and ${bn.conversionOpportunities?.length || 0} conversion opportunities from live site evidence.`);
  }
  if (ta?.classification && ta.classification !== 'Unable to Verify') {
    keyInsights.push(`Audience classified as ${ta.classification} with ${ta.segments?.length || 0} evidence-backed customer segment(s).`);
  }
  if (sg?.primaryGoal?.title) {
    keyInsights.push(`Recommended primary SEO focus: ${String(sg.primaryGoal.title)}.`);
  }
  if (keyInsights.length === 0) {
    keyInsights.push('Insufficient verified website content was extracted to synthesize high-confidence strategic insights.');
  }

  const missingSet = new Set<string>();
  (bo?.missingDetails || []).forEach((m) => missingSet.add(String(m)));
  (bn?.limitations || []).forEach((m) => missingSet.add(String(m)));
  (ta?.limitations || []).forEach((m) => missingSet.add(String(m)));
  if (!params.clientBriefText?.trim()) {
    missingSet.add('No optional client brief uploaded — objectives and goals are grounded in public website content only.');
  }
  if (ta?.omittedDemographicsNote) {
    missingSet.add(String(ta.omittedDemographicsNote));
  }

  const execParts: string[] = [];
  if (businessName !== 'Not Found') {
    execParts.push(`Analysis completed for ${businessName} (${params.websiteUrl}) across ${params.crawledPages.length} crawled ${params.crawledPages.length === 1 ? 'page' : 'pages'}.`);
  } else {
    execParts.push(`Analysis completed for ${params.websiteUrl} across ${params.crawledPages.length} crawled ${params.crawledPages.length === 1 ? 'page' : 'pages'}.`);
  }
  if (bo?.summary) execParts.push(bo.summary);
  if (sg?.primaryGoal?.title) {
    execParts.push(`Top recommended SEO goal: ${String(sg.primaryGoal.title)}.`);
  }

  const report = {
    id: `m1rep_${Date.now().toString(36)}`,
    generatedAtIso: new Date().toISOString(),
    websiteUrl: params.websiteUrl,
    businessName,
    executiveSummary: execParts.join(' '),
    businessOverviewSummary:
      bo?.summary ||
      `${bo?.businessModel?.value || 'Business model unable to verify'} · Purpose: ${bo?.websitePurpose?.value || 'Not Found'} · Location: ${bo?.location?.value || 'Not Found'}`,
    businessNeedsSummary:
      bn?.primaryBusinessPurpose?.statement ||
      'Business needs and objectives analysis not yet available.',
    targetAudienceSummary: ta
      ? `Classification: ${ta.classification || 'Unable to Verify'}. ${ta.classificationEvidence || ''}`.trim()
      : 'Target audience analysis not yet available.',
    primaryGoal: sg?.primaryGoal || null,
    secondaryGoals: Array.isArray(sg?.secondaryGoals) ? sg.secondaryGoals : [],
    keyInsights,
    missingInformation: Array.from(missingSet).slice(0, 12),
    sourceUrls: params.crawledPages.map((p) => ({
      url: p.url,
      pageType: p.pageType,
      title: p.title || p.url,
    })),
    externalDataNotice:
      sg?.externalDataNotice ||
      'Google Search Console and GA4 are not connected. Success metrics are proposed indicators rather than verified current performance.',
    clientBriefIncluded: Boolean(params.clientBriefText?.trim()),
  };

  return {
    status: 'Completed' as const,
    finalReport: report,
    summary: `Final Client & Goal Understanding report assembled with ${report.sourceUrls.length} verified source URL(s).`,
  };
}
