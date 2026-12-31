import {
  callGroqJson,
  compactPagesForPrompt,
  CrawledPageData,
  fetchRobotsInfo,
  formatGroqError,
  GroqClientConfig,
  isPathAllowedByRobots,
  Module1ServerDeps,
  normalizeUrlForDedup,
  RobotsResult,
  SafeFetchResult,
  sleep,
} from './module1Engine';

// ---- Types mirrored safely on server ----

export type Module2Provenance =
  | 'Extracted'
  | 'From Module 1'
  | 'AI Inferred'
  | 'Worker Edited'
  | 'Unavailable';

export interface EvidenceField {
  value: string;
  sourceUrl: string;
  evidence: string;
  provenance: Module2Provenance;
}

export interface ProductServiceItem {
  id: string;
  name: string;
  description: string;
  category: string;
  itemType: 'Product' | 'Service' | 'Category' | 'Offering';
  sourceUrl: string;
  evidence: string;
  provenance: Module2Provenance;
}

export interface CategoryItem {
  id: string;
  name: string;
  description: string;
  sourceUrl: string;
  evidence: string;
  provenance: Module2Provenance;
}

export interface LocationItem {
  id: string;
  location: string;
  role: string;
  sourceUrl: string;
  evidence: string;
  provenance: Module2Provenance;
}

export interface ImportantInfoItem {
  id: string;
  label: string;
  value: string;
  sourceUrl: string;
  evidence: string;
  provenance: Module2Provenance;
}

export interface SourceRecord {
  url: string;
  pageType: string;
  title: string;
  httpStatus: number;
  wordCount: number;
  citationCount: number;
}

export interface BusinessOverviewPayload {
  businessName: EvidenceField;
  industry: EvidenceField;
  businessCategory: EvidenceField;
  businessModel: EvidenceField;
  businessPurpose: EvidenceField;
  targetMarket: EvidenceField;
  operatingLocations: LocationItem[];
  productsServices: ProductServiceItem[];
  categories: CategoryItem[];
  importantInfo: ImportantInfoItem[];
  unavailableDetails: string[];
  updatedAtIso: string;
}

// ---- HTML Parsing Utilities ----

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  trade: '™',
  reg: '®',
  copy: '©',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  bull: '•',
  middot: '·',
};

function decodeEntities(text: string): string {
  return text
    .replace(/&([a-zA-Z]+);/g, (m, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? m)
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) && n >= 32 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ';
    })
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n >= 32 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ';
    })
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
  while ((m = regex.exec(html)) !== null && results.length < 24) {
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
  const source = navBlocks.length ? navBlocks.join(' ') : html.slice(0, 22000);
  const regex = /<a[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(source)) !== null && results.length < 30) {
    const text = stripTags(m[1]);
    if (
      text &&
      text.length >= 2 &&
      text.length <= 44 &&
      !/^(skip to|menu|close|search|login|log in|sign in|sign up|register|cart|bag|wishlist|account|my account|checkout|0|\d+)$/i.test(
        text
      ) &&
      !/^go\s+to\s+/i.test(text) &&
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
  while ((m = regex.exec(html)) !== null && snippets.length < 6) {
    const raw = m[1].trim();
    if (raw && raw.length <= 12000) {
      snippets.push(raw);
    }
  }
  return snippets;
}

function extractVisibleText(html: string, maxChars = 4800): { text: string; wordCount: number } {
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
    const clean = m.replace(/^mailto:/i, '').split('?')[0].trim();
    if (clean && !hints.some((h) => h.includes(clean))) hints.push(`Email: ${clean}`);
  });
  const telMatches = html.match(/tel:([+\d\s().-]{7,20})/gi) || [];
  telMatches.slice(0, 2).forEach((m) => {
    const clean = m.replace(/^tel:/i, '').trim();
    if (clean && !hints.some((h) => h.includes(clean))) hints.push(`Phone: ${clean}`);
  });
  const addrMatch = html.match(/<address[^>]*>([\s\S]*?)<\/address>/i);
  if (addrMatch?.[1]) {
    const cleanAddr = stripTags(addrMatch[1]).slice(0, 200);
    if (cleanAddr) hints.push(`Address: ${cleanAddr}`);
  }
  // Check literal plain-text email if no mailto link found
  if (!hints.some((h) => h.startsWith('Email:'))) {
    const plainMail = visibleText.match(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/);
    if (plainMail?.[1] && !/example\.com|sentry|wixpress/i.test(plainMail[1])) {
      hints.push(`Email: ${plainMail[1]}`);
    }
  }
  // Check literal location cues ONLY if present
  const locRegex =
    /\b(?:headquartered in|located in|based in|serving|shipping across|delivering across|available across)\s+([A-Z][A-Za-z\s,&.-]{2,60}?)(?=[.;|!?]|\s{2,}|$)/i;
  const lm = visibleText.match(locRegex);
  if (lm?.[0]) {
    hints.push(`Location cue: ${lm[0].trim().slice(0, 120)}`);
  }
  return hints.slice(0, 6);
}

export function classifyModule2PageType(urlStr: string, isHomepage: boolean): string {
  if (isHomepage) return 'Homepage';
  try {
    const p = new URL(urlStr).pathname.toLowerCase();
    if (/\/(about|company|who-we-are|our-story|team|mission|brand)/.test(p)) return 'About';
    if (/\/(services|solutions|what-we-do|capabilities|offerings|treatments|consulting)/.test(p)) {
      return 'Service';
    }
    if (/\/(categories|category|collections|collection|departments|browse|catalog)/.test(p)) {
      return 'Category';
    }
    if (/\/(products|product|shop|store|item|items|buy|marketplace)/.test(p)) return 'Product';
    if (/\/(contact|support|help|reach-us|get-in-touch|book|schedule|demo|inquiry|enquiry)/.test(p)) {
      return 'Contact';
    }
    if (/\/(locations|offices|areas-served|find-us|branches|stores|city|cities)/.test(p)) {
      return 'Locations';
    }
    if (/\/(pricing|plans|packages|quote)/.test(p)) return 'Pricing';
    if (/\/(industries|sectors|use-cases|who-we-serve|customers)/.test(p)) return 'Target Market';
    if (/\/(faq|policies|shipping|returns|how-it-works)/.test(p)) return 'Business Info';
    return 'Internal Page';
  } catch {
    return 'Internal Page';
  }
}

function summarizePageForModule2(
  url: string,
  html: string,
  status: number,
  isHomepage: boolean
): CrawledPageData {
  const { text, wordCount } = extractVisibleText(html, 4600);
  return {
    url,
    canonicalUrl: extractCanonicalUrl(html, url),
    pageType: classifyModule2PageType(url, isHomepage),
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

// Balanced multi-type link discovery so Homepage + About + Product + Category + Service + Contact are prioritized
function discoverModule2Pages(
  html: string,
  baseUrl: string,
  robots: RobotsResult,
  allowedRules: string[],
  maxCandidates = 9
): { candidates: string[]; duplicatesSkipped: number; blockedByRobots: number } {
  const base = new URL(baseUrl);
  const seen = new Set<string>([normalizeUrlForDedup(baseUrl)]);
  const buckets: Record<string, string[]> = {
    About: [],
    Service: [],
    Category: [],
    Product: [],
    Contact: [],
    Locations: [],
    'Target Market': [],
    'Business Info': [],
    Other: [],
  };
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
        /\.(pdf|jpg|jpeg|png|gif|svg|webp|ico|zip|css|js|xml|json|mp4|mp3|woff2?|ttf)$/i.test(
          resolved.pathname
        )
      ) {
        continue;
      }
      if (
        /\/(login|signin|sign-in|signup|sign-up|register|cart|checkout|account|my-account|wishlist|wish-list|wish-lists|customer_authentication|compare|wp-admin|wp-json|privacy|terms|cookie|refund-policy)/i.test(
          resolved.pathname
        )
      ) {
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
        !isPathAllowedByRobots(
          resolved.pathname + resolved.search,
          robots.disallowedPaths,
          allowedRules
        )
      ) {
        blockedByRobots += 1;
        continue;
      }

      const depth = resolved.pathname.split('/').filter(Boolean).length;
      if (depth > 4) continue;

      const pageType = classifyModule2PageType(resolved.toString(), false);
      const bucketKey = buckets[pageType] ? pageType : 'Other';
      if (buckets[bucketKey].length < 4) {
        buckets[bucketKey].push(resolved.toString());
      }
    } catch {
      // Skip malformed link
    }
  }

  // Round-robin pick across key business page types first
  const priorityOrder = [
    'About',
    'Service',
    'Category',
    'Product',
    'Contact',
    'Locations',
    'Target Market',
    'Business Info',
    'Other',
  ];
  const selected: string[] = [];
  for (let round = 0; round < 4 && selected.length < maxCandidates; round++) {
    for (const key of priorityOrder) {
      if (selected.length >= maxCandidates) break;
      const url = buckets[key][round];
      if (url && !selected.includes(url)) {
        selected.push(url);
      }
    }
  }

  return { candidates: selected, duplicatesSkipped, blockedByRobots };
}

// ---- Step 1: Real Polite Website Crawl for Module 2 ----

export async function executeModule2Crawl(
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
      error: 'This website restricts automated crawling via robots.txt.',
    };
  }

  let homeRes: SafeFetchResult | null = null;
  try {
    homeRes = await deps.safeFetchText(
      validated.toString(),
      10_000,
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
        ? 'The website timed out before returning content. Please retry.'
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

  const homePage = summarizePageForModule2(homeRes.finalUrl, homeRes.html, homeRes.status, true);
  if (homePage.wordCount < 25 && !homePage.metaDescription && homePage.headings.length === 0) {
    warnings.push(
      'Homepage returned minimal readable HTML text (it may rely heavily on client-side JavaScript rendering).'
    );
  }

  const discovered = discoverModule2Pages(
    homeRes.html,
    homeRes.finalUrl,
    robotsInfo,
    allowedRules,
    9
  );
  let duplicatePagesSkipped = discovered.duplicatesSkipped;
  if (discovered.blockedByRobots > 0) {
    warnings.push(`Skipped ${discovered.blockedByRobots} internal link(s) disallowed by robots.txt.`);
  }

  const seenCanonicals = new Set<string>([normalizeUrlForDedup(homePage.canonicalUrl)]);
  const pages: CrawledPageData[] = [homePage];

  for (const linkUrl of discovered.candidates) {
    await sleep(180);
    try {
      const subRes = await deps.safeFetchText(
        linkUrl,
        7000,
        1_200_000,
        'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5'
      );
      if (!subRes || subRes.status >= 400 || !subRes.html) {
        if (subRes && subRes.status >= 400) {
          warnings.push(`Skipped ${linkUrl} (HTTP ${subRes.status}).`);
        }
        continue;
      }
      if (
        !subRes.contentType.includes('text/html') &&
        !subRes.contentType.includes('application/xhtml+xml')
      ) {
        continue;
      }
      const summary = summarizePageForModule2(subRes.finalUrl, subRes.html, subRes.status, false);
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

  const typeCounts: Record<string, number> = {};
  pages.forEach((p) => {
    typeCounts[p.pageType] = (typeCounts[p.pageType] || 0) + 1;
  });
  const typeLabel = Object.entries(typeCounts)
    .map(([k, v]) => `${v} ${k}`)
    .join(', ');

  const isPartial = homePage.wordCount < 25 && pages.length === 1;
  return {
    status: isPartial ? 'Partially Completed' : 'Completed',
    normalizedUrl: homeRes.finalUrl,
    robotsInfo,
    crawledPages: pages,
    duplicatePagesSkipped,
    warnings,
    summary: `Crawled ${pages.length} unique page${pages.length === 1 ? '' : 's'} (${typeLabel})${
      duplicatePagesSkipped > 0 ? `; consolidated ${duplicatePagesSkipped} duplicate link(s)` : ''
    }.`,
  };
}

// ---- JSON-LD & Deterministic Fact Extraction Helpers ----

function flattenJsonLdNodes(rawSnippets: string[]): Array<Record<string, unknown>> {
  const nodes: Array<Record<string, unknown>> = [];
  const visit = (item: unknown) => {
    if (!item || typeof item !== 'object') return;
    if (Array.isArray(item)) {
      item.forEach(visit);
      return;
    }
    const obj = item as Record<string, unknown>;
    nodes.push(obj);
    if (Array.isArray(obj['@graph'])) {
      obj['@graph'].forEach(visit);
    }
  };

  for (const snippet of rawSnippets) {
    try {
      visit(JSON.parse(snippet));
    } catch {
      // Ignore malformed JSON-LD block
    }
  }
  return nodes;
}

function getTypeMatches(node: Record<string, unknown>, pattern: RegExp): boolean {
  const t = node['@type'];
  if (typeof t === 'string') return pattern.test(t);
  if (Array.isArray(t)) return t.some((x) => typeof x === 'string' && pattern.test(x));
  return false;
}

function cleanStr(val: unknown, maxLen = 360): string {
  if (typeof val !== 'string') return '';
  return decodeEntities(val).slice(0, maxLen).trim();
}

function isUnavailableText(val: unknown): boolean {
  if (typeof val !== 'string') return true;
  const t = val.trim().toLowerCase();
  return (
    !t ||
    t === 'unavailable' ||
    t === 'not found' ||
    t === 'unable to verify' ||
    t === 'unknown' ||
    t === 'n/a'
  );
}

function unavailableField(reason = 'No supporting evidence found on crawled pages'): EvidenceField {
  return {
    value: 'Unavailable',
    sourceUrl: '',
    evidence: reason,
    provenance: 'Unavailable',
  };
}

function hostnameBare(urlStr: string): string {
  try {
    return new URL(urlStr).hostname.replace(/^www\./i, '').split('.')[0].toLowerCase();
  } catch {
    return '';
  }
}

function pickFromModule1Field(
  field: unknown
): { value: string; sourceUrl: string } | null {
  if (!field || typeof field !== 'object') return null;
  const f = field as { value?: unknown; sourceUrl?: unknown };
  const val = cleanStr(f.value, 500);
  if (isUnavailableText(val)) return null;
  return { value: val, sourceUrl: cleanStr(f.sourceUrl, 400) };
}

function cleanPageTitleLabel(title: string, businessName: string): string {
  let t = decodeEntities(title).trim();
  if (!t) return '';
  const bizLower = businessName.toLowerCase();
  // Only split on spaced separators (or pipes) so hyphenated names like "V-Shape" stay intact
  const parts = t.split(/\s*(?:\||(?:\s+[–—-]\s+))\s*/).map((s) => s.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const filtered = parts.filter((p) => !bizLower || p.toLowerCase() !== bizLower);
    t = filtered.length > 0 ? filtered.join(' – ') : parts[0];
  }
  return t.slice(0, 140);
}

// ---- Step 2: Deterministic Real Fact Extraction (Zero Fabrication, No LLM) ----

export function executeModule2ExtractFacts(params: {
  websiteUrl: string;
  crawledPages: CrawledPageData[];
  module1Overview?: Record<string, unknown> | null;
}): {
  status: 'Completed' | 'Partially Completed' | 'Failed';
  overview: BusinessOverviewPayload;
  summary: string;
} {
  const pages = params.crawledPages || [];
  const m1 = params.module1Overview || null;
  const home = pages.find((p) => p.pageType === 'Homepage') || pages[0];
  const bareHost = hostnameBare(params.websiteUrl);

  if (pages.length === 0) {
    const nowIso = new Date().toISOString();
    return {
      status: 'Failed',
      overview: {
        businessName: unavailableField('No pages could be crawled.'),
        industry: unavailableField('No pages could be crawled.'),
        businessCategory: unavailableField('No pages could be crawled.'),
        businessModel: unavailableField('No pages could be crawled.'),
        businessPurpose: unavailableField('No pages could be crawled.'),
        targetMarket: unavailableField('No pages could be crawled.'),
        operatingLocations: [],
        productsServices: [],
        categories: [],
        importantInfo: [],
        unavailableDetails: ['Website pages could not be crawled'],
        updatedAtIso: nowIso,
      },
      summary: 'No crawled pages available for deterministic fact extraction.',
    };
  }

  // 1. Business Name (strictly JSON-LD / og:site_name / verified Module 1 — NEVER domain fallback)
  let businessName: EvidenceField = unavailableField();
  for (const page of pages) {
    const nodes = flattenJsonLdNodes(page.jsonLd);
    const orgNode = nodes.find(
      (n) =>
        getTypeMatches(n, /(Organization|LocalBusiness|Store|Brand|Corporation|WebSite)/i) &&
        cleanStr(n.name, 140)
    );
    if (orgNode) {
      const nVal = cleanStr(orgNode.name, 140);
      if (nVal && nVal.toLowerCase() !== bareHost) {
        businessName = {
          value: nVal,
          sourceUrl: page.url,
          evidence: `JSON-LD ${String(orgNode['@type'])} name: "${nVal}"`,
          provenance: 'Extracted',
        };
        break;
      }
    }
    if (page.ogSiteName && page.ogSiteName.toLowerCase() !== bareHost) {
      businessName = {
        value: cleanStr(page.ogSiteName, 140),
        sourceUrl: page.url,
        evidence: `Meta og:site_name: "${page.ogSiteName}"`,
        provenance: 'Extracted',
      };
      break;
    }
  }
  if (businessName.provenance === 'Unavailable' && m1) {
    const m1Name = pickFromModule1Field(m1.businessName);
    if (m1Name && m1Name.value.toLowerCase() !== bareHost) {
      businessName = {
        value: m1Name.value,
        sourceUrl: m1Name.sourceUrl || home.url,
        evidence: `Saved from Module 1 Business Overview: "${m1Name.value}"`,
        provenance: 'From Module 1',
      };
    }
  }

  // 2. Business Purpose (literal homepage meta description or Module 1)
  let businessPurpose: EvidenceField = unavailableField();
  if (home.metaDescription && home.metaDescription.length >= 20) {
    businessPurpose = {
      value: cleanStr(home.metaDescription, 420),
      sourceUrl: home.url,
      evidence: `Meta description: "${cleanStr(home.metaDescription, 240)}"`,
      provenance: 'Extracted',
    };
  } else if (m1) {
    const m1Purp = pickFromModule1Field(m1.websitePurpose);
    if (m1Purp) {
      businessPurpose = {
        value: m1Purp.value,
        sourceUrl: m1Purp.sourceUrl || home.url,
        evidence: `Saved from Module 1 Website Purpose: "${m1Purp.value.slice(0, 220)}"`,
        provenance: 'From Module 1',
      };
    }
  }

  // 3. Industry / Business Category / Business Model (ONLY from verified Module 1 until AI runs)
  let industry: EvidenceField = unavailableField('Pending AI classification (no explicit structured field in HTML).');
  let businessCategory: EvidenceField = unavailableField('Pending AI classification (no explicit structured field in HTML).');
  let businessModel: EvidenceField = unavailableField('Pending AI classification (no explicit structured field in HTML).');
  let targetMarket: EvidenceField = unavailableField('No explicit target market stated in structured metadata.');

  if (m1) {
    const m1Ind = pickFromModule1Field(m1.industry);
    if (m1Ind) {
      industry = {
        value: m1Ind.value,
        sourceUrl: m1Ind.sourceUrl || home.url,
        evidence: `Saved from Module 1 Industry: "${m1Ind.value}"`,
        provenance: 'From Module 1',
      };
    }
    const m1Cat = pickFromModule1Field(m1.businessCategory);
    if (m1Cat) {
      businessCategory = {
        value: m1Cat.value,
        sourceUrl: m1Cat.sourceUrl || home.url,
        evidence: `Saved from Module 1 Category: "${m1Cat.value}"`,
        provenance: 'From Module 1',
      };
    }
    const m1Mod = pickFromModule1Field(m1.businessModel);
    if (m1Mod) {
      const m1ModEvidence = cleanStr(
        (m1.businessModel as Record<string, unknown> | undefined)?.evidence,
        240
      );
      businessModel = {
        value: m1Mod.value,
        sourceUrl: m1Mod.sourceUrl || home.url,
        evidence: m1ModEvidence || `Saved from Module 1 Business Model: "${m1Mod.value}"`,
        provenance: 'From Module 1',
      };
    }
  }

  // 4. Products & Services (JSON-LD Product/Service + crawled Product/Service pages + Module 1 offerings)
  const productsServices: ProductServiceItem[] = [];
  const seenProdKeys = new Set<string>();
  const addProd = (item: Omit<ProductServiceItem, 'id'>) => {
    const key = item.name.toLowerCase().trim();
    if (!key || key.length < 2 || seenProdKeys.has(key) || productsServices.length >= 24) return;
    seenProdKeys.add(key);
    productsServices.push({ ...item, id: `ps_${productsServices.length + 1}` });
  };

  for (const page of pages) {
    const nodes = flattenJsonLdNodes(page.jsonLd);
    let foundProductOnPage = false;
    for (const node of nodes) {
      if (getTypeMatches(node, /^(Product|Service)$/i)) {
        const name = cleanStr(node.name, 140);
        if (!name) continue;
        const itemType = getTypeMatches(node, /Service/i) ? 'Service' : 'Product';
        addProd({
          name,
          description: cleanStr(node.description, 260) || cleanStr(page.metaDescription, 220) || 'No description listed in page metadata.',
          category: cleanStr(node.category, 80) || page.pageType,
          itemType,
          sourceUrl: page.url,
          evidence: `JSON-LD ${itemType}: "${name}"`,
          provenance: 'Extracted',
        });
        foundProductOnPage = true;
      }
    }
    if (!foundProductOnPage && (page.pageType === 'Product' || page.pageType === 'Service')) {
      const label = cleanPageTitleLabel(page.headings[0] || page.title || '', businessName.value);
      if (label && label.length >= 3) {
        addProd({
          name: label,
          description: cleanStr(page.metaDescription, 240) || cleanStr(page.headings[1], 180) || 'Page discovered during crawl.',
          category: page.pageType,
          itemType: page.pageType === 'Service' ? 'Service' : 'Product',
          sourceUrl: page.url,
          evidence: `${page.pageType} page title: "${cleanStr(page.title, 160)}"`,
          provenance: 'Extracted',
        });
      }
    }
  }

  if (m1 && Array.isArray(m1.productsServices)) {
    for (const raw of m1.productsServices) {
      const r = raw as Record<string, unknown>;
      const name = cleanStr(r.name, 120);
      if (!name) continue;
      addProd({
        name,
        description: cleanStr(r.description, 240) || 'Inherited from Module 1.',
        category: cleanStr(r.category, 80) || 'General',
        itemType: 'Offering',
        sourceUrl: cleanStr(r.sourceUrl, 400) || home.url,
        evidence: `Saved from Module 1 Business Overview: "${name}"`,
        provenance: 'From Module 1',
      });
    }
  }

  // 5. Categories (Category pages + JSON-LD BreadcrumbList + clean nav category labels + Module 1)
  const categories: CategoryItem[] = [];
  const seenCatKeys = new Set<string>();
  const addCat = (item: Omit<CategoryItem, 'id'>) => {
    const cleanName = item.name.trim();
    const key = cleanName.toLowerCase().replace(/\s*&\s*/g, ' and ').replace(/\s+/g, ' ');
    if (
      !cleanName ||
      cleanName.length < 2 ||
      cleanName.length > 52 ||
      seenCatKeys.has(key) ||
      categories.length >= 18 ||
      /^(home|about|about us|contact|contact us|faq|faqs|blog|news|privacy|terms|support|help|careers|team|press|login|log in|sign in|sign up|cart|bag|wishlist|wish list|wish lists|account|my account|search|menu|close|shipping policy|refund policy|returns|track order)$/i.test(
        cleanName
      ) ||
      /^go\s+to\s+/i.test(cleanName) ||
      /\b(items?\s*cart|sign\s*in|log\s*in|my\s*account|wish\s*lists?|checkout|register|currency|country)\b/i.test(
        cleanName
      ) ||
      /^\d+\s/.test(cleanName) ||
      cleanName.toLowerCase() === businessName.value.toLowerCase()
    ) {
      return;
    }
    seenCatKeys.add(key);
    categories.push({ ...item, name: cleanName, id: `cat_${categories.length + 1}` });
  };

  for (const page of pages) {
    if (page.pageType === 'Category') {
      const label = cleanPageTitleLabel(page.title || page.headings[0] || '', businessName.value);
      addCat({
        name: label,
        description: cleanStr(page.metaDescription, 200) || 'Category/collection page discovered on website.',
        sourceUrl: page.url,
        evidence: `Category page title: "${cleanStr(page.title, 160)}"`,
        provenance: 'Extracted',
      });
    }
    // Only pull BreadcrumbList categories from non-product pages (to avoid listing product names as categories)
    if (page.pageType === 'Category' || page.pageType === 'Homepage') {
      const nodes = flattenJsonLdNodes(page.jsonLd);
      for (const node of nodes) {
        if (getTypeMatches(node, /BreadcrumbList/i) && Array.isArray(node.itemListElement)) {
          for (const el of node.itemListElement as Array<Record<string, unknown>>) {
            const itemObj = (el.item || {}) as Record<string, unknown>;
            const bName = cleanStr(el.name || itemObj.name, 52);
            if (bName) {
              addCat({
                name: bName,
                description: 'Listed in site breadcrumb hierarchy.',
                sourceUrl: cleanStr(itemObj['@id'], 400) || page.url,
                evidence: `JSON-LD BreadcrumbList item: "${bName}"`,
                provenance: 'Extracted',
              });
            }
          }
        }
      }
    }
  }

  for (const navLabel of home.navLinks) {
    addCat({
      name: navLabel,
      description: 'Top-level website navigation label.',
      sourceUrl: home.url,
      evidence: `Header/navigation link text: "${navLabel}"`,
      provenance: 'Extracted',
    });
  }

  if (m1 && Array.isArray(m1.mainCategories)) {
    for (const rawCat of m1.mainCategories) {
      if (typeof rawCat === 'string') {
        addCat({
          name: rawCat,
          description: 'Inherited from Module 1.',
          sourceUrl: home.url,
          evidence: `Saved from Module 1 main categories: "${rawCat}"`,
          provenance: 'From Module 1',
        });
      }
    }
  }

  // 6. Operating Locations (STRICTLY literal JSON-LD PostalAddress / areaServed / <address> / explicit cue)
  const operatingLocations: LocationItem[] = [];
  const seenLocKeys = new Set<string>();
  const addLoc = (item: Omit<LocationItem, 'id'>) => {
    const key = item.location.toLowerCase().trim();
    if (!key || key.length < 2 || seenLocKeys.has(key) || operatingLocations.length >= 12) return;
    seenLocKeys.add(key);
    operatingLocations.push({ ...item, id: `loc_${operatingLocations.length + 1}` });
  };

  for (const page of pages) {
    const nodes = flattenJsonLdNodes(page.jsonLd);
    for (const node of nodes) {
      const addr = node.address as Record<string, unknown> | string | undefined;
      if (addr && typeof addr === 'object') {
        const parts = [
          cleanStr(addr.streetAddress, 100),
          cleanStr(addr.addressLocality, 80),
          cleanStr(addr.addressRegion, 80),
          cleanStr(addr.postalCode, 30),
          cleanStr(addr.addressCountry, 60),
        ].filter(Boolean);
        if (parts.length > 0) {
          addLoc({
            location: parts.join(', '),
            role: 'Structured Address',
            sourceUrl: page.url,
            evidence: `JSON-LD PostalAddress: "${parts.join(', ')}"`,
            provenance: 'Extracted',
          });
        }
      } else if (typeof addr === 'string' && addr.trim()) {
        addLoc({
          location: cleanStr(addr, 180),
          role: 'Structured Address',
          sourceUrl: page.url,
          evidence: `JSON-LD address: "${cleanStr(addr, 180)}"`,
          provenance: 'Extracted',
        });
      }
      const area = node.areaServed;
      if (typeof area === 'string' && area.trim()) {
        addLoc({
          location: cleanStr(area, 120),
          role: 'Area Served',
          sourceUrl: page.url,
          evidence: `JSON-LD areaServed: "${cleanStr(area, 120)}"`,
          provenance: 'Extracted',
        });
      } else if (area && typeof area === 'object' && !Array.isArray(area)) {
        const aName = cleanStr((area as Record<string, unknown>).name, 120);
        if (aName) {
          addLoc({
            location: aName,
            role: 'Area Served',
            sourceUrl: page.url,
            evidence: `JSON-LD areaServed: "${aName}"`,
            provenance: 'Extracted',
          });
        }
      }
    }

    for (const hint of page.contactHints) {
      if (hint.startsWith('Address:')) {
        const val = hint.replace(/^Address:\s*/i, '').trim();
        addLoc({
          location: val,
          role: 'Listed Address',
          sourceUrl: page.url,
          evidence: `HTML <address>: "${val}"`,
          provenance: 'Extracted',
        });
      } else if (hint.startsWith('Location cue:')) {
        const val = hint.replace(/^Location cue:\s*/i, '').trim();
        addLoc({
          location: val,
          role: 'Text Mention',
          sourceUrl: page.url,
          evidence: `Visible page text: "${val}"`,
          provenance: 'Extracted',
        });
      }
    }
  }

  if (operatingLocations.length === 0 && m1) {
    const m1Loc = pickFromModule1Field(m1.location);
    if (m1Loc) {
      addLoc({
        location: m1Loc.value,
        role: 'Saved Location',
        sourceUrl: m1Loc.sourceUrl || home.url,
        evidence: `Saved from Module 1 Location: "${m1Loc.value}"`,
        provenance: 'From Module 1',
      });
    }
  }

  // 7. Important Business Info (Email, Phone, Founding Date, Official Profiles, Pages Discovered)
  const importantInfo: ImportantInfoItem[] = [];
  const seenInfoKeys = new Set<string>();
  const addInfo = (item: Omit<ImportantInfoItem, 'id'>) => {
    const key = `${item.label.toLowerCase()}:${item.value.toLowerCase()}`;
    if (!item.value.trim() || seenInfoKeys.has(key) || importantInfo.length >= 16) return;
    seenInfoKeys.add(key);
    importantInfo.push({ ...item, id: `info_${importantInfo.length + 1}` });
  };

  for (const page of pages) {
    for (const hint of page.contactHints) {
      if (hint.startsWith('Email:')) {
        const val = hint.replace(/^Email:\s*/i, '').trim();
        addInfo({
          label: 'Contact Email',
          value: val,
          sourceUrl: page.url,
          evidence: `Found on ${page.pageType} page: "${val}"`,
          provenance: 'Extracted',
        });
      } else if (hint.startsWith('Phone:')) {
        const val = hint.replace(/^Phone:\s*/i, '').trim();
        addInfo({
          label: 'Contact Phone',
          value: val,
          sourceUrl: page.url,
          evidence: `Found on ${page.pageType} page: "${val}"`,
          provenance: 'Extracted',
        });
      }
    }
    const nodes = flattenJsonLdNodes(page.jsonLd);
    for (const node of nodes) {
      if (typeof node.foundingDate === 'string' && node.foundingDate.trim()) {
        addInfo({
          label: 'Founded',
          value: cleanStr(node.foundingDate, 40),
          sourceUrl: page.url,
          evidence: `JSON-LD foundingDate: "${cleanStr(node.foundingDate, 40)}"`,
          provenance: 'Extracted',
        });
      }
      if (Array.isArray(node.sameAs)) {
        const socials = node.sameAs
          .filter((x): x is string => typeof x === 'string' && /^https?:\/\//i.test(x))
          .slice(0, 4);
        if (socials.length > 0) {
          addInfo({
            label: 'Official Profiles',
            value: socials.join(', '),
            sourceUrl: page.url,
            evidence: `JSON-LD sameAs links (${socials.length})`,
            provenance: 'Extracted',
          });
        }
      }
    }
  }

  const unavailableDetails: string[] = [];
  if (businessName.provenance === 'Unavailable') unavailableDetails.push('Verified business name');
  if (industry.provenance === 'Unavailable') unavailableDetails.push('Industry');
  if (businessCategory.provenance === 'Unavailable') unavailableDetails.push('Business category');
  if (businessModel.provenance === 'Unavailable') unavailableDetails.push('Business model');
  if (businessPurpose.provenance === 'Unavailable') unavailableDetails.push('Business purpose');
  if (targetMarket.provenance === 'Unavailable') unavailableDetails.push('Target market');
  if (operatingLocations.length === 0) unavailableDetails.push('Operating locations');
  if (productsServices.length === 0) unavailableDetails.push('Products and services');

  const extractedCount =
    (businessName.provenance !== 'Unavailable' ? 1 : 0) +
    (businessPurpose.provenance !== 'Unavailable' ? 1 : 0) +
    productsServices.length +
    categories.length +
    operatingLocations.length +
    importantInfo.length;

  return {
    status: extractedCount > 0 ? 'Completed' : 'Partially Completed',
    overview: {
      businessName,
      industry,
      businessCategory,
      businessModel,
      businessPurpose,
      targetMarket,
      operatingLocations,
      productsServices,
      categories,
      importantInfo,
      unavailableDetails,
      updatedAtIso: new Date().toISOString(),
    },
    summary: `Extracted ${extractedCount} literal finding(s) across ${pages.length} crawled page(s)${
      m1 ? ' + saved Module 1 context' : ''
    }.`,
  };
}

// ---- Step 3: Real Groq AI Synthesis & Classification (Strict Anti-Fabrication) ----

function normalizeEvidenceField(raw: unknown, fallback: EvidenceField): EvidenceField {
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;
  const val = cleanStr(obj.value, 600);
  if (isUnavailableText(val)) {
    return unavailableField(cleanStr(obj.evidence, 240) || 'No supporting evidence found on crawled pages.');
  }
  const provRaw = cleanStr(obj.provenance, 40);
  const provenance: Module2Provenance =
    provRaw === 'Extracted' ||
    provRaw === 'From Module 1' ||
    provRaw === 'AI Inferred' ||
    provRaw === 'Worker Edited'
      ? provRaw
      : 'AI Inferred';
  return {
    value: val,
    sourceUrl: cleanStr(obj.sourceUrl, 400) || fallback.sourceUrl,
    evidence: cleanStr(obj.evidence, 320) || fallback.evidence,
    provenance,
  };
}

export async function executeModule2AiAnalyze(params: {
  websiteUrl: string;
  crawledPages: CrawledPageData[];
  extractedOverview: BusinessOverviewPayload | null;
  module1Overview?: Record<string, unknown> | null;
  groq: GroqClientConfig | null;
}): Promise<{
  status: 'Completed' | 'Partially Completed';
  overview: BusinessOverviewPayload;
  summary: string;
}> {
  if (!params.groq?.apiKey) {
    throw new Error(
      'Groq API is not configured on this server (missing GROQ_API_KEY). Add GROQ_API_KEY in Settings > Secrets, then retry this step.'
    );
  }
  if (!params.crawledPages || params.crawledPages.length === 0) {
    throw new Error('No crawled website content available for Business Overview analysis.');
  }

  try {
    const parsed = await callGroqJson({
      groq: params.groq,
      systemInstruction:
        'You are a factual SEO business analyst building Module 2: Business Overview. ' +
        'Analyze ONLY the provided crawled website pages, deterministic extracted facts, and optional saved Module 1 business info. ' +
        'STRICT ANTI-FABRICATION RULES: ' +
        '1. NEVER invent business names (never just copy the domain name), locations, products, services, categories, target markets, or facts not evidenced in the pages or Module 1. ' +
        '2. If a field has no evidence, set value to "Unavailable" and provenance to "Unavailable". ' +
        '3. If no operating locations are explicitly supported by evidence, return operatingLocations as []. ' +
        '4. For EVERY finding, include the exact sourceUrl from crawledPages and a short verbatim or concrete supporting evidence quote. ' +
        '5. Clearly distinguish provenance: use "Extracted" for facts directly stated on the page, "From Module 1" for facts inherited from saved Module 1 context, "AI Inferred" for logical classifications (e.g., B2B/B2C/Marketplace/Industry inferred from offerings & copy), and "Unavailable" when unsupported. ' +
        '6. Stay strictly inside Business Overview scope — DO NOT invent Value Propositions, Revenue Streams, Keyword Lists, or Competitor analyses.',
      schemaShape: JSON.stringify({
        businessName: { value: 'string', sourceUrl: 'string', evidence: 'string', provenance: 'Extracted | From Module 1 | AI Inferred | Unavailable' },
        industry: { value: 'string', sourceUrl: 'string', evidence: 'string', provenance: 'Extracted | From Module 1 | AI Inferred | Unavailable' },
        businessCategory: { value: 'string', sourceUrl: 'string', evidence: 'string', provenance: 'Extracted | From Module 1 | AI Inferred | Unavailable' },
        businessModel: { value: 'string (e.g. B2B, B2C, Marketplace, E-commerce, Service Provider)', sourceUrl: 'string', evidence: 'string', provenance: 'Extracted | From Module 1 | AI Inferred | Unavailable' },
        businessPurpose: { value: 'string', sourceUrl: 'string', evidence: 'string', provenance: 'Extracted | From Module 1 | AI Inferred | Unavailable' },
        targetMarket: { value: 'string', sourceUrl: 'string', evidence: 'string', provenance: 'Extracted | From Module 1 | AI Inferred | Unavailable' },
        operatingLocations: [{ location: 'string', role: 'string (Headquarters | Office | Area Served | Listed Address | Text Mention)', sourceUrl: 'string', evidence: 'string', provenance: 'Extracted | From Module 1 | AI Inferred' }],
        productsServices: [{ name: 'string', description: 'string', category: 'string', itemType: 'Product | Service | Category | Offering', sourceUrl: 'string', evidence: 'string', provenance: 'Extracted | From Module 1 | AI Inferred' }],
        categories: [{ name: 'string', description: 'string', sourceUrl: 'string', evidence: 'string', provenance: 'Extracted | From Module 1 | AI Inferred' }],
        importantInfo: [{ label: 'string', value: 'string', sourceUrl: 'string', evidence: 'string', provenance: 'Extracted | From Module 1 | AI Inferred' }],
        unavailableDetails: ['string'],
      }),
      input: {
        websiteUrl: params.websiteUrl,
        module1SavedOverview: params.module1Overview || null,
        deterministicExtractedFacts: params.extractedOverview || null,
        crawledPages: compactPagesForPrompt(params.crawledPages, 1700, 10),
      },
      maxTokens: 4096,
    });

    const base = params.extractedOverview || executeModule2ExtractFacts({
      websiteUrl: params.websiteUrl,
      crawledPages: params.crawledPages,
      module1Overview: params.module1Overview,
    }).overview;

    const toItems = <T extends Record<string, unknown>>(raw: unknown): T[] =>
      Array.isArray(raw) ? (raw.filter((x) => x && typeof x === 'object') as T[]) : [];

    const aiProducts = toItems(parsed.productsServices)
      .slice(0, 24)
      .map((p, idx) => ({
        id: `ps_${idx + 1}`,
        name: cleanStr(p.name, 120),
        description: cleanStr(p.description, 280),
        category: cleanStr(p.category, 80) || 'General',
        itemType: (
          ['Product', 'Service', 'Category', 'Offering'].includes(String(p.itemType))
            ? String(p.itemType)
            : 'Offering'
        ) as ProductServiceItem['itemType'],
        sourceUrl: cleanStr(p.sourceUrl, 400),
        evidence: cleanStr(p.evidence, 280),
        provenance: (
          ['Extracted', 'From Module 1', 'AI Inferred'].includes(String(p.provenance))
            ? String(p.provenance)
            : 'AI Inferred'
        ) as Module2Provenance,
      }))
      .filter((p) => p.name);

    const aiCategories = toItems(parsed.categories)
      .slice(0, 20)
      .map((c, idx) => ({
        id: `cat_${idx + 1}`,
        name: cleanStr(c.name, 90),
        description: cleanStr(c.description, 240),
        sourceUrl: cleanStr(c.sourceUrl, 400),
        evidence: cleanStr(c.evidence, 260),
        provenance: (
          ['Extracted', 'From Module 1', 'AI Inferred'].includes(String(c.provenance))
            ? String(c.provenance)
            : 'AI Inferred'
        ) as Module2Provenance,
      }))
      .filter((c) => c.name);

    const aiLocations = toItems(parsed.operatingLocations)
      .slice(0, 12)
      .map((l, idx) => ({
        id: `loc_${idx + 1}`,
        location: cleanStr(l.location, 180),
        role: cleanStr(l.role, 60) || 'Location',
        sourceUrl: cleanStr(l.sourceUrl, 400),
        evidence: cleanStr(l.evidence, 260),
        provenance: (
          ['Extracted', 'From Module 1', 'AI Inferred'].includes(String(l.provenance))
            ? String(l.provenance)
            : 'AI Inferred'
        ) as Module2Provenance,
      }))
      .filter((l) => l.location && !isUnavailableText(l.location));

    const aiInfo = toItems(parsed.importantInfo)
      .slice(0, 16)
      .map((info, idx) => ({
        id: `info_${idx + 1}`,
        label: cleanStr(info.label, 80),
        value: cleanStr(info.value, 320),
        sourceUrl: cleanStr(info.sourceUrl, 400),
        evidence: cleanStr(info.evidence, 260),
        provenance: (
          ['Extracted', 'From Module 1', 'AI Inferred'].includes(String(info.provenance))
            ? String(info.provenance)
            : 'AI Inferred'
        ) as Module2Provenance,
      }))
      .filter((i) => i.label && i.value && !isUnavailableText(i.value));

    const businessName = normalizeEvidenceField(parsed.businessName, base.businessName);
    const industry = normalizeEvidenceField(parsed.industry, base.industry);
    const businessCategory = normalizeEvidenceField(parsed.businessCategory, base.businessCategory);
    const businessModel = normalizeEvidenceField(parsed.businessModel, base.businessModel);
    const businessPurpose = normalizeEvidenceField(parsed.businessPurpose, base.businessPurpose);
    const targetMarket = normalizeEvidenceField(parsed.targetMarket, base.targetMarket);

    const mergedProducts = aiProducts.length > 0 ? aiProducts : base.productsServices;
    const mergedCategories = aiCategories.length > 0 ? aiCategories : base.categories;
    const mergedLocations = aiLocations.length > 0 ? aiLocations : base.operatingLocations;
    const mergedInfo = aiInfo.length > 0 ? aiInfo : base.importantInfo;

    const unavailableSet = new Set<string>(
      Array.isArray(parsed.unavailableDetails)
        ? parsed.unavailableDetails.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        : []
    );
    if (businessName.provenance === 'Unavailable') unavailableSet.add('Verified business name');
    if (industry.provenance === 'Unavailable') unavailableSet.add('Industry');
    if (businessCategory.provenance === 'Unavailable') unavailableSet.add('Business category');
    if (businessModel.provenance === 'Unavailable') unavailableSet.add('Business model');
    if (businessPurpose.provenance === 'Unavailable') unavailableSet.add('Business purpose');
    if (targetMarket.provenance === 'Unavailable') unavailableSet.add('Target market');
    if (mergedLocations.length === 0) unavailableSet.add('Operating locations');

    const overview: BusinessOverviewPayload = {
      businessName,
      industry,
      businessCategory,
      businessModel,
      businessPurpose,
      targetMarket,
      operatingLocations: mergedLocations,
      productsServices: mergedProducts,
      categories: mergedCategories,
      importantInfo: mergedInfo,
      unavailableDetails: Array.from(unavailableSet).slice(0, 14),
      updatedAtIso: new Date().toISOString(),
    };

    const filledCore = [
      businessName,
      industry,
      businessModel,
      businessPurpose,
      targetMarket,
    ].filter((f) => f.provenance !== 'Unavailable').length;

    return {
      status: filledCore >= 3 ? 'Completed' : 'Partially Completed',
      overview,
      summary: `Synthesized Business Overview (${filledCore}/5 core fields verified, ${mergedProducts.length} offering(s), ${mergedCategories.length} categor${mergedCategories.length === 1 ? 'y' : 'ies'}).`,
    };
  } catch (err) {
    throw new Error(formatGroqError(err));
  }
}

// ---- Step 4: Finalize Evidence Index & Honest Status ----

export function executeModule2Finalize(params: {
  crawledPages: CrawledPageData[];
  overview: BusinessOverviewPayload | null;
  aiSucceeded: boolean;
  warnings?: string[];
}): {
  status: 'Completed' | 'Partially Completed' | 'Failed';
  sources: SourceRecord[];
  unavailableDetails: string[];
  summary: string;
} {
  const pages = params.crawledPages || [];
  if (pages.length === 0 || !params.overview) {
    return {
      status: 'Failed',
      sources: [],
      unavailableDetails: ['Crawled website content unavailable'],
      summary: 'Final verification failed because no website data could be collected.',
    };
  }

  // Count how many findings cite each crawled URL
  const citationCounts = new Map<string, number>();
  const bump = (url?: string) => {
    if (!url) return;
    const key = normalizeUrlForDedup(url);
    citationCounts.set(key, (citationCounts.get(key) || 0) + 1);
  };
  const ov = params.overview;
  bump(ov.businessName.sourceUrl);
  bump(ov.industry.sourceUrl);
  bump(ov.businessCategory.sourceUrl);
  bump(ov.businessModel.sourceUrl);
  bump(ov.businessPurpose.sourceUrl);
  bump(ov.targetMarket.sourceUrl);
  ov.operatingLocations.forEach((l) => bump(l.sourceUrl));
  ov.productsServices.forEach((p) => bump(p.sourceUrl));
  ov.categories.forEach((c) => bump(c.sourceUrl));
  ov.importantInfo.forEach((i) => bump(i.sourceUrl));

  const sources: SourceRecord[] = pages.map((p) => ({
    url: p.url,
    pageType: p.pageType,
    title: p.title || 'Untitled page',
    httpStatus: p.httpStatus,
    wordCount: p.wordCount,
    citationCount: citationCounts.get(normalizeUrlForDedup(p.url)) || 0,
  }));

  const unavailable: string[] = [...(ov.unavailableDetails || [])];
  if (!params.aiSucceeded && !unavailable.some((u) => /AI classification|Groq/i.test(u))) {
    unavailable.push('AI classification & synthesis incomplete (configure GROQ_API_KEY to complete)');
  }

  const isPartial = !params.aiSucceeded || (params.warnings?.length || 0) > 0;
  return {
    status: isPartial ? 'Partially Completed' : 'Completed',
    sources,
    unavailableDetails: Array.from(new Set(unavailable)).slice(0, 16),
    summary: isPartial
      ? `Saved ${sources.length} source URLs and extracted facts (AI analysis pending or warnings noted).`
      : `Verified ${sources.length} source URLs with full Business Overview evidence trail.`,
  };
}
