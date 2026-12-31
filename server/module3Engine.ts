import {
  callGroqJson,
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

// ---- Server-mirrored Module 3 types ----

export type M3Severity = 'Critical' | 'Warning' | 'Info';
export type M3PageState = 'Strong' | 'Needs Refresh' | 'Outdated' | 'Thin' | 'Overlapping';
export type M3PageAction = 'Keep' | 'Update' | 'Expand' | 'Consolidate' | 'Retire';

export interface M3CrawledPage {
  url: string;
  canonicalUrl: string;
  declaredCanonical: string;
  pageType: string;
  httpStatus: number;
  title: string;
  metaDescription: string;
  ogDescription?: string;
  h1s: string[];
  h2s: string[];
  h3s: string[];
  headingOrderIssues: string[];
  imgTotal: number;
  imgMissingAlt: number;
  imgMissingAltSamples: string[];
  internalLinksCount: number;
  internalLinksSample: string[];
  genericAnchors: string[];
  wordCount: number;
  textExcerpt: string;
  staleYears: string[];
  hasContactSignals: boolean;
  hasSchema: boolean;
  schemaTypes: string[];
  noindex: boolean;
}

export interface M3InventoryItem {
  id: string;
  url: string;
  title: string;
  pageType: string;
  httpStatus: number;
  wordCount: number;
  state: M3PageState;
  action: M3PageAction;
  qualityIssuesCount: number;
  onPageIssuesCount: number;
  searchIntent: string;
  intentAlignment: 'Aligned' | 'Partial' | 'Misaligned' | 'Unchecked';
  notes: string;
  workerEdited: boolean;
  titleLength: number;
  metaLength: number;
  h1Count: number;
  imgTotal: number;
  imgMissingAlt: number;
  internalLinksCount: number;
  canonicalStatus: 'Valid Self' | 'Points Elsewhere' | 'Missing' | 'Invalid';
}

export interface M3QualityFinding {
  id: string;
  url: string;
  category:
    | 'Thin Content'
    | 'Duplicate Content'
    | 'Missing Information'
    | 'Outdated Information'
    | 'Search-Intent Relevance';
  severity: M3Severity;
  title: string;
  evidence: string;
  recommendedAction: string;
  source: 'Deterministic' | 'AI Reviewed' | 'Worker Edited';
}

export interface M3OnPageFinding {
  id: string;
  url: string;
  element:
    | 'Title Tag'
    | 'Meta Description'
    | 'Headings'
    | 'Image Alt Text'
    | 'Internal Links'
    | 'Canonical Tag';
  severity: M3Severity;
  title: string;
  evidence: string;
  recommendedAction: string;
  source: 'Deterministic' | 'Worker Edited';
}

export interface M3SummaryData {
  totalPages: number;
  strongPages: number;
  needsRefreshPages: number;
  outdatedOrThinPages: number;
  overlappingPages: number;
  totalQualityFindings: number;
  totalOnPageFindings: number;
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  categoryCounts: Record<string, number>;
  topPriorities: Array<{
    url: string;
    severity: M3Severity;
    issue: string;
    action: string;
  }>;
  aiIntentChecked: boolean;
  aiExecutiveSummary: string;
  aiNote: string;
  generatedAtIso: string;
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
  const unescapeOnce = (s: string) =>
    s
      .replace(/&([a-zA-Z]+);/g, (m, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? m)
      .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
        const n = parseInt(hex, 16);
        return Number.isFinite(n) && n >= 32 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ';
      })
      .replace(/&#(\d+);/g, (_m, code) => {
        const n = Number(code);
        return Number.isFinite(n) && n >= 32 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ';
      });

  // Unescape double-encoded entities such as &amp;amp; -> &amp; -> &
  let out = unescapeOnce(text);
  if (/&(amp|lt|gt|quot|apos|nbsp|#\d+|#x[0-9a-fA-F]+);/i.test(out)) {
    out = unescapeOnce(out);
  }
  return out.replace(/\s+/g, ' ').trim();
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
    `<meta[^>]*${attrName}=["']${attrValue}["'][^>]*content=["']([^"']*)["'][^>]*>`,
    'i'
  );
  const p2 = new RegExp(
    `<meta[^>]*content=["']([^"']*)["'][^>]*${attrName}=["']${attrValue}["'][^>]*>`,
    'i'
  );
  const match = html.match(p1) || html.match(p2);
  return match?.[1] ? decodeEntities(match[1]) : '';
}

function extractDeclaredCanonical(html: string): string {
  const m1 = html.match(/<link[^>]*rel=["'][^"']*\bcanonical\b[^"']*["'][^>]*href=["']([^"']*)["'][^>]*>/i);
  const m2 = html.match(/<link[^>]*href=["']([^"']*)["'][^>]*rel=["'][^"']*\bcanonical\b[^"']*["'][^>]*>/i);
  return (m1?.[1] || m2?.[1] || '').trim();
}

function extractHeadingsByLevel(html: string): {
  h1s: string[];
  h2s: string[];
  h3s: string[];
  headingOrderIssues: string[];
} {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ');

  const h1s: string[] = [];
  const h2s: string[] = [];
  const h3s: string[] = [];
  const seq: Array<{ level: number; text: string }> = [];
  const regex = /<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(cleaned)) !== null && seq.length < 60) {
    const level = Number(m[1]);
    const text = stripTags(m[2]).slice(0, 140);
    if (!text) continue;
    seq.push({ level, text });
    if (level === 1 && h1s.length < 10) h1s.push(text);
    if (level === 2 && h2s.length < 16) h2s.push(text);
    if (level === 3 && h3s.length < 16) h3s.push(text);
  }

  const issues: string[] = [];
  for (let i = 1; i < seq.length; i++) {
    const prev = seq[i - 1].level;
    const curr = seq[i].level;
    if (curr > prev + 1 && issues.length < 3) {
      issues.push(`H${prev} jumps to H${curr} ("${seq[i].text.slice(0, 55)}")`);
    }
  }
  return { h1s, h2s, h3s, headingOrderIssues: issues };
}

function extractImageStats(html: string): {
  imgTotal: number;
  imgMissingAlt: number;
  imgMissingAltSamples: string[];
} {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ');
  const imgRegex = /<img\b([^>]*)>/gi;
  let m: RegExpExecArray | null;
  let imgTotal = 0;
  let imgMissingAlt = 0;
  const samples: string[] = [];

  while ((m = imgRegex.exec(cleaned)) !== null && imgTotal < 150) {
    const attrs = m[1];
    const srcMatch = attrs.match(/\b(?:src|data-src)=["']([^"']+)["']/i);
    let src = (srcMatch?.[1] || '').trim();
    if (!src) {
      const srcsetMatch = attrs.match(/\b(?:data-srcset|srcset)=["']([^"']+)["']/i);
      if (srcsetMatch?.[1]) {
        src = srcsetMatch[1].split(',')[0].trim().split(/\s+/)[0] || '';
      }
    }
    if (/^data:image\//i.test(src) || /1x1|pixel|spacer/i.test(src)) continue;
    imgTotal += 1;

    const altMatch = attrs.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const altVal = altMatch ? (altMatch[1] ?? altMatch[2] ?? altMatch[3] ?? '').trim() : null;
    if (altVal === null || altVal === '') {
      imgMissingAlt += 1;
      if (samples.length < 4 && src) {
        const fileName = src.split('?')[0].split('/').pop() || src;
        samples.push(fileName.slice(0, 70));
      }
    }
  }

  return { imgTotal, imgMissingAlt, imgMissingAltSamples: samples };
}

function extractInternalLinksStats(
  html: string,
  pageUrl: string
): {
  internalLinksCount: number;
  internalLinksSample: string[];
  genericAnchors: string[];
} {
  const base = new URL(pageUrl);
  // Count internal links from <main>/<article> if available, otherwise body without header/footer
  let scope = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const mainMatch = scope.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (mainMatch?.[1] && mainMatch[1].length > 200) {
    scope = mainMatch[1];
  } else {
    scope = scope
      .replace(/<header\b[^>]*>[\s\S]*?<\/header>/gi, ' ')
      .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, ' ');
  }

  const anchorRegex = /<a\b([^>]*)href=["']([^"'#]+)["']([^>]*)>([\s\S]*?)<\/a>/gi;
  const uniquePaths = new Set<string>();
  const genericAnchors: string[] = [];
  let m: RegExpExecArray | null;
  const pageNorm = normalizeUrlForDedup(pageUrl);

  while ((m = anchorRegex.exec(scope)) !== null) {
    const href = m[2].trim();
    if (!href || /^(mailto:|tel:|javascript:|data:)/i.test(href)) continue;
    try {
      const resolved = new URL(href, base.toString());
      if (resolved.origin !== base.origin) continue;
      const norm = normalizeUrlForDedup(resolved.toString());
      if (norm === pageNorm) continue;
      if (/\.(pdf|jpg|jpeg|png|gif|svg|webp|ico|zip|css|js)$/i.test(resolved.pathname)) continue;
      uniquePaths.add(resolved.pathname);

      const text = stripTags(m[4]).toLowerCase();
      if (
        text &&
        /^(click here|read more|learn more|here|more|view more|details|link|this page)$/i.test(text) &&
        !genericAnchors.includes(text) &&
        genericAnchors.length < 6
      ) {
        genericAnchors.push(text);
      }
    } catch {
      // Ignore malformed link
    }
  }

  const sample = Array.from(uniquePaths).slice(0, 8);
  return {
    internalLinksCount: uniquePaths.size,
    internalLinksSample: sample,
    genericAnchors,
  };
}

function extractMainBodyText(html: string): { text: string; wordCount: number } {
  let cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  const mainMatch = cleaned.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (mainMatch?.[1] && stripTags(mainMatch[1]).split(/\s+/).length >= 15) {
    cleaned = mainMatch[1];
  } else {
    cleaned = cleaned
      .replace(/<header\b[^>]*>[\s\S]*?<\/header>/gi, ' ')
      .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, ' ')
      .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, ' ');
  }

  const full = stripTags(cleaned);
  const words = full ? full.split(/\s+/).filter(Boolean) : [];
  return { text: full.slice(0, 2600), wordCount: words.length };
}

function extractStaleYears(title: string, headings: string[], visibleText: string): string[] {
  const currentYear = new Date().getFullYear();
  const maxStaleYear = currentYear - 2; // e.g., <= 2024 when current year is 2026
  const found: string[] = [];
  const combined = [title, ...headings.slice(0, 6), visibleText.slice(0, 2200)].join(' · ');
  const yearRegex = /(?:©|\bcopyright\b|\bupdated\b|\bguide\b|\bbest\b|\btop\b|\bfor\b|\bin\b)\s*[^.]{0,20}\b(201[5-9]|202[0-9])\b/gi;
  let m: RegExpExecArray | null;
  while ((m = yearRegex.exec(combined)) !== null && found.length < 4) {
    const yr = Number(m[1]);
    if (yr >= 2015 && yr <= maxStaleYear) {
      const snippet = m[0].replace(/\s+/g, ' ').trim().slice(0, 80);
      if (!found.includes(snippet)) found.push(snippet);
    }
  }
  return found;
}

function extractSchemaTypes(html: string): { hasSchema: boolean; schemaTypes: string[] } {
  const types = new Set<string>();
  const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  const visit = (item: unknown) => {
    if (!item || typeof item !== 'object') return;
    if (Array.isArray(item)) {
      item.forEach(visit);
      return;
    }
    const obj = item as Record<string, unknown>;
    const t = obj['@type'];
    if (typeof t === 'string') types.add(t);
    if (Array.isArray(t)) t.forEach((x) => typeof x === 'string' && types.add(x));
    if (Array.isArray(obj['@graph'])) visit(obj['@graph']);
  };
  while ((m = regex.exec(html)) !== null) {
    try {
      visit(JSON.parse(m[1].trim()));
    } catch {
      // Skip invalid JSON-LD
    }
  }
  return { hasSchema: types.size > 0, schemaTypes: Array.from(types).slice(0, 8) };
}

export function classifyModule3PageType(urlStr: string, isHomepage: boolean): string {
  if (isHomepage) return 'Homepage';
  try {
    const p = new URL(urlStr).pathname.toLowerCase();
    if (/\/(blog|blogs|news|articles|article|guides|guide|insights|resources|journal)/.test(p)) {
      return 'Blog';
    }
    if (/\/(about|company|who-we-are|our-story|team|mission|brand)/.test(p)) return 'About';
    if (/\/(services|service|solutions|what-we-do|capabilities|offerings|treatments|consulting)/.test(p)) {
      return 'Service';
    }
    if (/\/(categories|category|collections|collection|departments|browse|catalog)/.test(p)) {
      return 'Category';
    }
    if (/\/(products|product|shop|store|item|items|buy)/.test(p)) return 'Product';
    if (/\/(contact|support|help|reach-us|get-in-touch|book|schedule|demo|inquiry)/.test(p)) {
      return 'Contact';
    }
    if (/\/(locations|offices|areas-served|find-us|branches|stores)/.test(p)) return 'Location';
    if (/\/(pricing|plans|packages|quote)/.test(p)) return 'Pricing';
    if (/\/(policy|policies|shipping|return|refund|faq|terms|privacy)/.test(p)) return 'Policy';
    return 'Internal Page';
  } catch {
    return 'Internal Page';
  }
}

function summarizePageForModule3(
  url: string,
  html: string,
  status: number,
  isHomepage: boolean
): M3CrawledPage {
  const title = extractTagContent(html, /<title[^>]*>([\s\S]*?)<\/title>/i);
  const metaDescription = extractMetaContent(html, 'name', 'description');
  const ogDescription = extractMetaContent(html, 'property', 'og:description');
  const declaredCanonical = extractDeclaredCanonical(html);
  let canonicalUrl = url;
  if (declaredCanonical) {
    try {
      canonicalUrl = new URL(declaredCanonical, url).toString();
    } catch {
      canonicalUrl = '';
    }
  }
  const robotsMeta = extractMetaContent(html, 'name', 'robots').toLowerCase();
  const { h1s, h2s, h3s, headingOrderIssues } = extractHeadingsByLevel(html);
  const { imgTotal, imgMissingAlt, imgMissingAltSamples } = extractImageStats(html);
  const { internalLinksCount, internalLinksSample, genericAnchors } = extractInternalLinksStats(
    html,
    url
  );
  const { text, wordCount } = extractMainBodyText(html);
  const staleYears = extractStaleYears(title, [...h1s, ...h2s], text);
  const { hasSchema, schemaTypes } = extractSchemaTypes(html);

  const hasContactSignals =
    /mailto:|tel:|<address\b/i.test(html) ||
    /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/.test(text);

  return {
    url,
    canonicalUrl,
    declaredCanonical,
    pageType: classifyModule3PageType(url, isHomepage),
    httpStatus: status,
    title,
    metaDescription,
    ...(ogDescription ? { ogDescription } : {}),
    h1s,
    h2s,
    h3s,
    headingOrderIssues,
    imgTotal,
    imgMissingAlt,
    imgMissingAltSamples,
    internalLinksCount,
    internalLinksSample,
    genericAnchors,
    wordCount,
    textExcerpt: text.slice(0, 2200),
    staleYears,
    hasContactSignals,
    hasSchema,
    schemaTypes,
    noindex: robotsMeta.includes('noindex'),
  };
}

function discoverModule3Pages(
  html: string,
  baseUrl: string,
  robots: RobotsResult,
  allowedRules: string[],
  maxCandidates = 11
): { candidates: string[]; duplicatesSkipped: number; blockedByRobots: number } {
  const base = new URL(baseUrl);
  const seen = new Set<string>([normalizeUrlForDedup(baseUrl)]);
  const buckets: Record<string, string[]> = {
    About: [],
    Service: [],
    Category: [],
    Product: [],
    Blog: [],
    Contact: [],
    Location: [],
    Pricing: [],
    Policy: [],
    Other: [],
  };
  let duplicatesSkipped = 0;
  let blockedByRobots = 0;

  const regex = /<a[^>]*href=["']([^"'#]+)["'][^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(html)) !== null) {
    const href = m[1].trim();
    if (!href || /^(mailto:|tel:|javascript:|data:)/i.test(href)) continue;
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
        /\/(login|signin|sign-in|signup|sign-up|register|cart|checkout|account|my-account|wishlist|wish-list|wish-lists|customer_authentication|compare|wp-admin|wp-json|cookie)/i.test(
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

      const pageType = classifyModule3PageType(resolved.toString(), false);
      const bucketKey = buckets[pageType] ? pageType : 'Other';
      if (buckets[bucketKey].length < 4) {
        buckets[bucketKey].push(resolved.toString());
      }
    } catch {
      // Ignore malformed link
    }
  }

  const priorityOrder = [
    'About',
    'Service',
    'Category',
    'Product',
    'Blog',
    'Contact',
    'Location',
    'Pricing',
    'Policy',
    'Other',
  ];
  const selected: string[] = [];
  for (let round = 0; round < 4 && selected.length < maxCandidates; round++) {
    for (const key of priorityOrder) {
      if (selected.length >= maxCandidates) break;
      const url = buckets[key][round];
      if (url && !selected.includes(url)) selected.push(url);
    }
  }
  return { candidates: selected, duplicatesSkipped, blockedByRobots };
}

function getCanonicalStatus(
  page: M3CrawledPage
): 'Valid Self' | 'Points Elsewhere' | 'Missing' | 'Invalid' {
  if (!page.declaredCanonical) return 'Missing';
  if (!page.canonicalUrl) return 'Invalid';
  try {
    const cNorm = normalizeUrlForDedup(page.canonicalUrl);
    const pNorm = normalizeUrlForDedup(page.url);
    return cNorm === pNorm ? 'Valid Self' : 'Points Elsewhere';
  } catch {
    return 'Invalid';
  }
}

function buildInitialInventory(pages: M3CrawledPage[]): M3InventoryItem[] {
  return pages.map((p, idx) => ({
    id: `inv_${idx + 1}`,
    url: p.url,
    title: p.title || 'Untitled page',
    pageType: p.pageType,
    httpStatus: p.httpStatus,
    wordCount: p.wordCount,
    state: 'Needs Refresh',
    action: 'Update',
    qualityIssuesCount: 0,
    onPageIssuesCount: 0,
    searchIntent: '',
    intentAlignment: 'Unchecked',
    notes: '',
    workerEdited: false,
    titleLength: p.title.trim().length,
    metaLength: p.metaDescription.trim().length,
    h1Count: p.h1s.length,
    imgTotal: p.imgTotal,
    imgMissingAlt: p.imgMissingAlt,
    internalLinksCount: p.internalLinksCount,
    canonicalStatus: getCanonicalStatus(p),
  }));
}

// ---- Step 1: Real Website Crawl & SEO Signal Extraction ----

export async function executeModule3Crawl(
  rawUrl: string,
  deps: Module1ServerDeps
): Promise<{
  status: 'Completed' | 'Partially Completed' | 'Failed';
  normalizedUrl: string;
  robotsInfo: RobotsResult;
  crawledPages: M3CrawledPage[];
  inventory: M3InventoryItem[];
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
      inventory: [],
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
      inventory: [],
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
      inventory: [],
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
      inventory: [],
      duplicatePagesSkipped: 0,
      warnings: [],
      summary: '',
      error:
        'Unable to retrieve readable HTML from this URL (the site may block automated requests or require login).',
    };
  }
  if (homeRes.status >= 400) {
    return {
      status: 'Failed',
      normalizedUrl: homeRes.finalUrl,
      robotsInfo,
      crawledPages: [],
      inventory: [],
      duplicatePagesSkipped: 0,
      warnings: [],
      summary: '',
      error: `Website returned HTTP ${homeRes.status} and could not be audited.`,
    };
  }

  const homePage = summarizePageForModule3(homeRes.finalUrl, homeRes.html, homeRes.status, true);
  if (homePage.wordCount < 25) {
    warnings.push(
      'Homepage returned minimal readable HTML text (it may rely heavily on client-side JavaScript).'
    );
  }

  const discovered = discoverModule3Pages(
    homeRes.html,
    homeRes.finalUrl,
    robotsInfo,
    allowedRules,
    11
  );
  let duplicatePagesSkipped = discovered.duplicatesSkipped;
  if (discovered.blockedByRobots > 0) {
    warnings.push(`Skipped ${discovered.blockedByRobots} internal link(s) disallowed by robots.txt.`);
  }

  const seenCanonicals = new Set<string>([normalizeUrlForDedup(homePage.url)]);
  const pages: M3CrawledPage[] = [homePage];

  for (const linkUrl of discovered.candidates) {
    await sleep(160);
    try {
      const subRes = await deps.safeFetchText(
        linkUrl,
        7500,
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
      const normFinal = normalizeUrlForDedup(subRes.finalUrl);
      if (seenCanonicals.has(normFinal)) {
        duplicatePagesSkipped += 1;
        continue;
      }
      seenCanonicals.add(normFinal);
      pages.push(summarizePageForModule3(subRes.finalUrl, subRes.html, subRes.status, false));
    } catch {
      warnings.push(`Could not fetch internal page: ${linkUrl}`);
    }
  }

  const inventory = buildInitialInventory(pages);
  return {
    status: homePage.wordCount < 25 && pages.length === 1 ? 'Partially Completed' : 'Completed',
    normalizedUrl: homeRes.finalUrl,
    robotsInfo,
    crawledPages: pages,
    inventory,
    duplicatePagesSkipped,
    warnings,
    summary: `Discovered & audited ${pages.length} unique live page${pages.length === 1 ? '' : 's'}${
      duplicatePagesSkipped > 0 ? ` (${duplicatePagesSkipped} duplicate links consolidated)` : ''
    }.`,
  };
}

// ---- Similarity Helper for Real Duplicate Content Detection ----

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'her', 'was', 'one', 'our',
  'out', 'with', 'this', 'that', 'from', 'have', 'your', 'will', 'more', 'about', 'into', 'than',
  'then', 'some', 'when', 'what', 'which', 'their', 'they', 'been', 'also', 'just', 'like',
  'only', 'over', 'such', 'most', 'very', 'here', 'there', 'each', 'make', 'made', 'using',
]);

function tokenSetForSimilarity(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
  return new Set(words);
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size < 18 || b.size < 18) return 0;
  let intersect = 0;
  for (const w of a) {
    if (b.has(w)) intersect += 1;
  }
  const union = a.size + b.size - intersect;
  return union > 0 ? intersect / union : 0;
}

// ---- Step 2: Deterministic Content Quality Review ----

function thinThresholdsForType(pageType: string): { critical: number; warning: number } {
  switch (pageType) {
    case 'Blog':
      return { critical: 200, warning: 450 };
    case 'Service':
    case 'About':
      return { critical: 100, warning: 250 };
    case 'Homepage':
      return { critical: 80, warning: 200 };
    case 'Product':
      return { critical: 45, warning: 120 };
    case 'Category':
      return { critical: 30, warning: 90 };
    case 'Contact':
    case 'Policy':
      return { critical: 20, warning: 50 };
    default:
      return { critical: 60, warning: 150 };
  }
}

function classifyPageStateFromFindings(
  page: M3CrawledPage,
  qFindings: M3QualityFinding[],
  oFindings: M3OnPageFinding[]
): { state: M3PageState; action: M3PageAction } {
  const hasThinCritical = qFindings.some((f) => f.category === 'Thin Content' && f.severity === 'Critical');
  const hasThinWarn = qFindings.some((f) => f.category === 'Thin Content');
  const hasOutdated = qFindings.some((f) => f.category === 'Outdated Information');
  const hasOverlap = qFindings.some(
    (f) => f.category === 'Duplicate Content' && /overlapping|duplicate body/i.test(f.title)
  );
  const criticalCount =
    qFindings.filter((f) => f.severity === 'Critical').length +
    oFindings.filter((f) => f.severity === 'Critical').length;
  const warningCount =
    qFindings.filter((f) => f.severity === 'Warning').length +
    oFindings.filter((f) => f.severity === 'Warning').length;

  if (hasThinCritical) return { state: 'Thin', action: 'Expand' };
  if (hasOutdated) return { state: 'Outdated', action: 'Update' };
  if (hasOverlap) return { state: 'Overlapping', action: 'Consolidate' };
  if (hasThinWarn) return { state: 'Thin', action: 'Expand' };
  if (criticalCount > 0 || warningCount >= 2 || page.noindex) {
    return { state: 'Needs Refresh', action: 'Update' };
  }
  return { state: 'Strong', action: 'Keep' };
}

export function executeModule3ContentQuality(params: {
  crawledPages: M3CrawledPage[];
  inventory?: M3InventoryItem[];
  onPageFindings?: M3OnPageFinding[];
}): {
  status: 'Completed' | 'Partially Completed' | 'Failed';
  qualityFindings: M3QualityFinding[];
  inventory: M3InventoryItem[];
  summary: string;
} {
  const pages = params.crawledPages || [];
  if (pages.length === 0) {
    return {
      status: 'Failed',
      qualityFindings: [],
      inventory: [],
      summary: 'No crawled pages available for content quality review.',
    };
  }

  const findings: M3QualityFinding[] = [];
  const pushFinding = (f: Omit<M3QualityFinding, 'id'>) => {
    if (findings.length >= 120) return;
    findings.push({
      ...f,
      id: `qf_${findings.length + 1}`,
      title: f.title.slice(0, 140),
      evidence: f.evidence.slice(0, 320),
      recommendedAction: f.recommendedAction.slice(0, 260),
    });
  };

  // Duplicate maps (title, meta, h1)
  const titleMap = new Map<string, string[]>();
  const metaMap = new Map<string, string[]>();
  const h1Map = new Map<string, string[]>();

  for (const p of pages) {
    const tKey = p.title.trim().toLowerCase();
    if (tKey) titleMap.set(tKey, [...(titleMap.get(tKey) || []), p.url]);
    const mKey = p.metaDescription.trim().toLowerCase();
    if (mKey) metaMap.set(mKey, [...(metaMap.get(mKey) || []), p.url]);
    const hKey = (p.h1s[0] || '').trim().toLowerCase();
    if (hKey) h1Map.set(hKey, [...(h1Map.get(hKey) || []), p.url]);
  }

  // Per-page Thin, Missing Info, Outdated
  for (const p of pages) {
    // 1. Thin content
    const thresh = thinThresholdsForType(p.pageType);
    if (p.wordCount < thresh.critical) {
      pushFinding({
        url: p.url,
        category: 'Thin Content',
        severity: 'Critical',
        title: `Very low body word count (${p.wordCount} words)`,
        evidence: `${p.pageType} page contains only ${p.wordCount} readable main-content words (recommended minimum ~${thresh.warning} words).`,
        recommendedAction: `Expand this ${p.pageType.toLowerCase()} page with helpful details, FAQs, proof points, and clear value copy.`,
        source: 'Deterministic',
      });
    } else if (p.wordCount < thresh.warning) {
      pushFinding({
        url: p.url,
        category: 'Thin Content',
        severity: 'Warning',
        title: `Below-target content depth (${p.wordCount} words)`,
        evidence: `${p.pageType} page has ${p.wordCount} readable words, below the typical ${thresh.warning}+ word baseline for this page type.`,
        recommendedAction: `Add practical details, use cases, or buyer guidance to improve topical completeness.`,
        source: 'Deterministic',
      });
    }

    // 2. Missing Information (Title/Meta/H1 missing live canonically in On-Page SEO Review to avoid duplicates)
    if (p.pageType === 'Contact' && !p.hasContactSignals) {
      pushFinding({
        url: p.url,
        category: 'Missing Information',
        severity: 'Warning',
        title: 'Contact details not visible in HTML',
        evidence: 'Contact page lacks a detectable email address, phone link, or <address> block.',
        recommendedAction: 'Display verifiable business contact info (email, phone, address, or hours) in readable HTML.',
        source: 'Deterministic',
      });
    }
    if (p.pageType === 'Product' && !p.schemaTypes.some((s) => /Product/i.test(s))) {
      pushFinding({
        url: p.url,
        category: 'Missing Information',
        severity: 'Info',
        title: 'No structured Product schema detected',
        evidence: `JSON-LD types detected: ${p.schemaTypes.length ? p.schemaTypes.join(', ') : 'none'}.`,
        recommendedAction: 'Add valid Product structured data (name, description, price, availability).',
        source: 'Deterministic',
      });
    }
    if (p.noindex) {
      pushFinding({
        url: p.url,
        category: 'Missing Information',
        severity: 'Critical',
        title: 'Page marked noindex',
        evidence: 'Meta robots tag contains "noindex", preventing search engines from indexing this page.',
        recommendedAction: 'Confirm whether this page should stay hidden or remove noindex if it should rank.',
        source: 'Deterministic',
      });
    }

    // 3. Outdated Information
    if (p.staleYears.length > 0) {
      pushFinding({
        url: p.url,
        category: 'Outdated Information',
        severity: 'Warning',
        title: `Older year reference detected (${p.staleYears.length})`,
        evidence: `Literal text: "${p.staleYears.join(' | ')}" (current year: ${new Date().getFullYear()}).`,
        recommendedAction: 'Verify whether facts, policies, dates, or offers need updating for the current year.',
        source: 'Deterministic',
      });
    }
  }

  // 4. Duplicate Content (title / meta / H1 / body overlap)
  for (const [val, urls] of titleMap.entries()) {
    if (urls.length >= 2) {
      urls.forEach((u) => {
        const others = urls.filter((x) => x !== u).map((x) => x.replace(/^https?:\/\/[^/]+/, '') || '/');
        pushFinding({
          url: u,
          category: 'Duplicate Content',
          severity: 'Warning',
          title: 'Duplicate page title across multiple URLs',
          evidence: `Title "${val.slice(0, 75)}" also appears on: ${others.slice(0, 3).join(', ')}.`,
          recommendedAction: 'Give each page a unique, topic-specific title tag to prevent cannibalization.',
          source: 'Deterministic',
        });
      });
    }
  }

  for (const [val, urls] of metaMap.entries()) {
    if (urls.length >= 2) {
      urls.forEach((u) => {
        const others = urls.filter((x) => x !== u).map((x) => x.replace(/^https?:\/\/[^/]+/, '') || '/');
        pushFinding({
          url: u,
          category: 'Duplicate Content',
          severity: 'Warning',
          title: 'Duplicate meta description across multiple URLs',
          evidence: `Meta description "${val.slice(0, 75)}…" also used on: ${others.slice(0, 3).join(', ')}.`,
          recommendedAction: 'Write distinct meta descriptions matching the intent of each individual page.',
          source: 'Deterministic',
        });
      });
    }
  }

  for (const [val, urls] of h1Map.entries()) {
    if (urls.length >= 2) {
      urls.forEach((u) => {
        const others = urls.filter((x) => x !== u).map((x) => x.replace(/^https?:\/\/[^/]+/, '') || '/');
        pushFinding({
          url: u,
          category: 'Duplicate Content',
          severity: 'Info',
          title: 'Duplicate primary H1 heading',
          evidence: `H1 "${val.slice(0, 75)}" is shared with: ${others.slice(0, 3).join(', ')}.`,
          recommendedAction: 'Differentiate the primary H1 heading so visitors and crawlers distinguish page focus.',
          source: 'Deterministic',
        });
      });
    }
  }

  // Body similarity check (Jaccard on non-stopword tokens)
  const tokenSets = pages.map((p) => tokenSetForSimilarity(p.textExcerpt));
  const flaggedPairs = new Set<string>();
  for (let i = 0; i < pages.length; i++) {
    for (let j = i + 1; j < pages.length; j++) {
      const sim = jaccardSimilarity(tokenSets[i], tokenSets[j]);
      if (sim >= 0.65) {
        const pct = Math.round(sim * 100);
        const key = `${i}-${j}`;
        if (flaggedPairs.has(key)) continue;
        flaggedPairs.add(key);
        pushFinding({
          url: pages[i].url,
          category: 'Duplicate Content',
          severity: sim >= 0.8 ? 'Critical' : 'Warning',
          title: `Overlapping body copy (${pct}% token match)`,
          evidence: `Main content shares ${pct}% unique keyword overlap with ${pages[j].url}.`,
          recommendedAction: 'Consolidate overlapping pages or rewrite sections so each URL targets unique intent.',
          source: 'Deterministic',
        });
        pushFinding({
          url: pages[j].url,
          category: 'Duplicate Content',
          severity: sim >= 0.8 ? 'Critical' : 'Warning',
          title: `Overlapping body copy (${pct}% token match)`,
          evidence: `Main content shares ${pct}% unique keyword overlap with ${pages[i].url}.`,
          recommendedAction: 'Consolidate overlapping pages or rewrite sections so each URL targets unique intent.',
          source: 'Deterministic',
        });
      }
    }
  }

  // Update inventory counts & states honestly
  const baseInv =
    params.inventory && params.inventory.length > 0
      ? params.inventory
      : buildInitialInventory(pages);

  const existingOnPage = params.onPageFindings || [];
  const updatedInv = baseInv.map((item) => {
    const page = pages.find((p) => p.url === item.url);
    const pageQ = findings.filter((f) => f.url === item.url);
    const pageO = existingOnPage.filter((f) => f.url === item.url);
    if (!page || item.workerEdited) {
      return { ...item, qualityIssuesCount: pageQ.length };
    }
    const { state, action } = classifyPageStateFromFindings(page, pageQ, pageO);
    return {
      ...item,
      qualityIssuesCount: pageQ.length,
      state,
      action,
    };
  });

  const critical = findings.filter((f) => f.severity === 'Critical').length;
  const warnings = findings.filter((f) => f.severity === 'Warning').length;
  return {
    status: 'Completed',
    qualityFindings: findings,
    inventory: updatedInv,
    summary: `Found ${findings.length} content quality finding(s) across ${pages.length} pages (${critical} Critical, ${warnings} Warning).`,
  };
}

// ---- Step 3: Deterministic On-Page SEO Audit ----

export function executeModule3OnPageAudit(params: {
  crawledPages: M3CrawledPage[];
  inventory?: M3InventoryItem[];
  qualityFindings?: M3QualityFinding[];
}): {
  status: 'Completed' | 'Partially Completed' | 'Failed';
  onPageFindings: M3OnPageFinding[];
  inventory: M3InventoryItem[];
  summary: string;
} {
  const pages = params.crawledPages || [];
  if (pages.length === 0) {
    return {
      status: 'Failed',
      onPageFindings: [],
      inventory: [],
      summary: 'No crawled pages available for on-page SEO audit.',
    };
  }

  const findings: M3OnPageFinding[] = [];
  const push = (f: Omit<M3OnPageFinding, 'id'>) => {
    if (findings.length >= 140) return;
    findings.push({
      ...f,
      id: `op_${findings.length + 1}`,
      title: f.title.slice(0, 140),
      evidence: f.evidence.slice(0, 320),
      recommendedAction: f.recommendedAction.slice(0, 260),
    });
  };

  for (const p of pages) {
    // 1. Title Tag
    const tLen = p.title.trim().length;
    if (tLen === 0) {
      push({
        url: p.url,
        element: 'Title Tag',
        severity: 'Critical',
        title: 'Title tag is missing',
        evidence: 'HTML <title> element is absent or empty.',
        recommendedAction: 'Add a unique descriptive title tag between 30 and 60 characters.',
        source: 'Deterministic',
      });
    } else if (tLen < 30) {
      push({
        url: p.url,
        element: 'Title Tag',
        severity: 'Warning',
        title: `Title tag is short (${tLen} chars)`,
        evidence: `Current title: "${p.title}" (${tLen} chars; recommended 30–60).`,
        recommendedAction: 'Expand the title with relevant product/service or intent modifiers while staying ≤60 chars.',
        source: 'Deterministic',
      });
    } else if (tLen > 60) {
      push({
        url: p.url,
        element: 'Title Tag',
        severity: 'Warning',
        title: `Title tag exceeds 60 chars (${tLen} chars)`,
        evidence: `Current title: "${p.title.slice(0, 120)}${tLen > 120 ? '…' : ''}" (${tLen} chars).`,
        recommendedAction: 'Shorten the title toward 50–60 characters to reduce truncation in search snippets.',
        source: 'Deterministic',
      });
    }

    // 2. Meta Description
    const mLen = p.metaDescription.trim().length;
    if (mLen === 0) {
      const ogNote = p.ogDescription?.trim()
        ? ` Only og:description is set ("${p.ogDescription.trim().slice(0, 70)}"), which does not replace <meta name="description"> for search snippets.`
        : '';
      push({
        url: p.url,
        element: 'Meta Description',
        severity: p.pageType === 'Homepage' || p.pageType === 'Product' || p.pageType === 'Service' ? 'Critical' : 'Warning',
        title: 'Meta description is missing',
        evidence: `No <meta name="description"> tag found in page head.${ogNote}`,
        recommendedAction: 'Write a concise, compelling <meta name="description"> (120–160 characters).',
        source: 'Deterministic',
      });
    } else if (mLen < 70) {
      push({
        url: p.url,
        element: 'Meta Description',
        severity: 'Warning',
        title: `Meta description is short (${mLen} chars)`,
        evidence: `Current meta: "${p.metaDescription}" (${mLen} chars; recommended 70–160).`,
        recommendedAction: 'Elaborate on the page benefit and key offering to improve click-through clarity.',
        source: 'Deterministic',
      });
    } else if (mLen > 160) {
      push({
        url: p.url,
        element: 'Meta Description',
        severity: 'Warning',
        title: `Meta description exceeds 160 chars (${mLen} chars)`,
        evidence: `Current meta: "${p.metaDescription.slice(0, 130)}…" (${mLen} chars).`,
        recommendedAction: 'Trim the meta description under 160 characters so key messaging stays visible.',
        source: 'Deterministic',
      });
    }

    // 3. Headings
    if (p.h1s.length === 0) {
      push({
        url: p.url,
        element: 'Headings',
        severity: 'Critical',
        title: 'No H1 heading found',
        evidence: 'No non-empty <h1> heading detected in the page markup.',
        recommendedAction: 'Add one clear H1 heading aligned with the page’s primary topic.',
        source: 'Deterministic',
      });
    } else if (p.h1s.length > 1) {
      push({
        url: p.url,
        element: 'Headings',
        severity: 'Warning',
        title: `Multiple H1 headings detected (${p.h1s.length})`,
        evidence: `H1s: ${p.h1s.slice(0, 3).map((h) => `"${h.slice(0, 45)}"`).join(', ')}.`,
        recommendedAction: 'Keep a single primary H1 and convert secondary banners/titles to H2 or styled text.',
        source: 'Deterministic',
      });
    }
    if (p.headingOrderIssues.length > 0) {
      push({
        url: p.url,
        element: 'Headings',
        severity: 'Info',
        title: 'Skipped heading hierarchy level',
        evidence: p.headingOrderIssues.join(' | '),
        recommendedAction: 'Adjust heading levels so subheadings follow sequential order (H1 → H2 → H3).',
        source: 'Deterministic',
      });
    }

    // 4. Image Alt Text
    if (p.imgTotal > 0 && p.imgMissingAlt > 0) {
      const ratio = p.imgMissingAlt / p.imgTotal;
      push({
        url: p.url,
        element: 'Image Alt Text',
        severity: ratio >= 0.5 && p.imgMissingAlt >= 2 ? 'Critical' : 'Warning',
        title: `${p.imgMissingAlt} of ${p.imgTotal} image(s) missing alt text`,
        evidence: p.imgMissingAltSamples.length
          ? `Sample missing-alt files: ${p.imgMissingAltSamples.join(', ')}.`
          : `${p.imgMissingAlt} image tag(s) have empty or missing alt attributes.`,
        recommendedAction: 'Add concise, descriptive alt text describing each meaningful image.',
        source: 'Deterministic',
      });
    }

    // 5. Internal Links
    if (p.internalLinksCount === 0) {
      push({
        url: p.url,
        element: 'Internal Links',
        severity: 'Critical',
        title: 'No main-content internal links found',
        evidence: 'Zero internal <a> links detected inside the primary page content area.',
        recommendedAction: 'Add contextual internal links pointing to related categories, services, or guides.',
        source: 'Deterministic',
      });
    } else if (p.internalLinksCount < 2 && p.pageType !== 'Policy' && p.pageType !== 'Contact') {
      push({
        url: p.url,
        element: 'Internal Links',
        severity: 'Warning',
        title: `Low internal linking (${p.internalLinksCount} link)`,
        evidence: `Only ${p.internalLinksCount} unique internal link found in main content (${p.internalLinksSample.join(', ')}).`,
        recommendedAction: 'Link naturally to 2–5 relevant products, categories, or supporting articles.',
        source: 'Deterministic',
      });
    }
    if (p.genericAnchors.length > 0) {
      push({
        url: p.url,
        element: 'Internal Links',
        severity: 'Info',
        title: 'Generic internal link anchor text',
        evidence: `Found generic anchors: ${p.genericAnchors.map((a) => `"${a}"`).join(', ')}.`,
        recommendedAction: 'Replace generic wording with descriptive anchor text explaining the target page.',
        source: 'Deterministic',
      });
    }

    // 6. Canonical Tag
    const canonStatus = getCanonicalStatus(p);
    if (canonStatus === 'Missing') {
      push({
        url: p.url,
        element: 'Canonical Tag',
        severity: 'Warning',
        title: 'Canonical tag is missing',
        evidence: `No <link rel="canonical"> found on ${p.url}.`,
        recommendedAction: 'Add a self-referencing canonical link tag to prevent duplicate-URL indexing issues.',
        source: 'Deterministic',
      });
    } else if (canonStatus === 'Invalid') {
      push({
        url: p.url,
        element: 'Canonical Tag',
        severity: 'Critical',
        title: 'Invalid canonical tag URL',
        evidence: `Declared canonical "${p.declaredCanonical}" could not be parsed as a valid URL.`,
        recommendedAction: 'Replace with a clean absolute HTTPS canonical URL.',
        source: 'Deterministic',
      });
    } else if (canonStatus === 'Points Elsewhere') {
      push({
        url: p.url,
        element: 'Canonical Tag',
        severity: 'Warning',
        title: 'Canonical points to a different URL',
        evidence: `Page URL: ${p.url} → Canonical: ${p.canonicalUrl}.`,
        recommendedAction: 'Verify whether this URL is intentionally canonicalized elsewhere; otherwise set self-canonical.',
        source: 'Deterministic',
      });
    }
  }

  const baseInv =
    params.inventory && params.inventory.length > 0
      ? params.inventory
      : buildInitialInventory(pages);
  const qFindings = params.qualityFindings || [];

  const updatedInv = baseInv.map((item) => {
    const page = pages.find((p) => p.url === item.url);
    const pageQ = qFindings.filter((f) => f.url === item.url);
    const pageO = findings.filter((f) => f.url === item.url);
    if (!page) {
      return { ...item, onPageIssuesCount: pageO.length };
    }
    if (item.workerEdited) {
      return {
        ...item,
        onPageIssuesCount: pageO.length,
        canonicalStatus: getCanonicalStatus(page),
      };
    }
    const { state, action } = classifyPageStateFromFindings(page, pageQ, pageO);
    return {
      ...item,
      onPageIssuesCount: pageO.length,
      canonicalStatus: getCanonicalStatus(page),
      state,
      action,
    };
  });

  const critical = findings.filter((f) => f.severity === 'Critical').length;
  const warnings = findings.filter((f) => f.severity === 'Warning').length;
  return {
    status: 'Completed',
    onPageFindings: findings,
    inventory: updatedInv,
    summary: `Audited 6 on-page SEO checks across ${pages.length} pages (${findings.length} findings: ${critical} Critical, ${warnings} Warning).`,
  };
}

// ---- Step 4: Search-Intent Relevance Review (Groq AI) & Content Review Summary ----

export function buildDeterministicSummary(params: {
  inventory: M3InventoryItem[];
  qualityFindings: M3QualityFinding[];
  onPageFindings: M3OnPageFinding[];
  aiIntentChecked?: boolean;
  aiExecutiveSummary?: string;
  aiNote?: string;
}): M3SummaryData {
  const inv = params.inventory || [];
  const q = params.qualityFindings || [];
  const o = params.onPageFindings || [];
  const all = [...q, ...o];

  const strongPages = inv.filter((p) => p.state === 'Strong').length;
  const outdatedOrThinPages = inv.filter((p) => p.state === 'Outdated' || p.state === 'Thin').length;
  const overlappingPages = inv.filter((p) => p.state === 'Overlapping').length;
  const needsRefreshPages = inv.filter((p) => p.state === 'Needs Refresh' || p.state === 'Overlapping').length;

  const criticalCount = all.filter((f) => f.severity === 'Critical').length;
  const warningCount = all.filter((f) => f.severity === 'Warning').length;
  const infoCount = all.filter((f) => f.severity === 'Info').length;

  const categoryCounts: Record<string, number> = {};
  q.forEach((f) => {
    categoryCounts[f.category] = (categoryCounts[f.category] || 0) + 1;
  });
  o.forEach((f) => {
    categoryCounts[f.element] = (categoryCounts[f.element] || 0) + 1;
  });

  const severityRank: Record<M3Severity, number> = { Critical: 0, Warning: 1, Info: 2 };
  const topPriorities = [...all]
    .sort((a, b) => severityRank[a.severity] - severityRank[b.severity])
    .slice(0, 8)
    .map((f) => ({
      url: f.url,
      severity: f.severity,
      issue: f.title,
      action: f.recommendedAction,
    }));

  return {
    totalPages: inv.length,
    strongPages,
    needsRefreshPages,
    outdatedOrThinPages,
    overlappingPages,
    totalQualityFindings: q.length,
    totalOnPageFindings: o.length,
    criticalCount,
    warningCount,
    infoCount,
    categoryCounts,
    topPriorities,
    aiIntentChecked: Boolean(params.aiIntentChecked),
    aiExecutiveSummary: params.aiExecutiveSummary || '',
    aiNote: params.aiNote || '',
    generatedAtIso: new Date().toISOString(),
  };
}

export async function executeModule3IntentAndSummary(params: {
  websiteUrl: string;
  projectProfile: Record<string, string> | null;
  crawledPages: M3CrawledPage[];
  inventory: M3InventoryItem[];
  qualityFindings: M3QualityFinding[];
  onPageFindings: M3OnPageFinding[];
  groq: GroqClientConfig | null;
}): Promise<{
  status: 'Completed' | 'Partially Completed';
  inventory: M3InventoryItem[];
  qualityFindings: M3QualityFinding[];
  summary: M3SummaryData;
  aiError?: string;
  aiErrorCode?: string;
  summaryText: string;
}> {
  // Always remove prior AI-reviewed search-intent findings before re-running so retries never duplicate
  const baseQuality = (params.qualityFindings || []).filter(
    (f) => !(f.category === 'Search-Intent Relevance' && f.source === 'AI Reviewed')
  );
  const baseInv = (params.inventory || []).map((item) => ({ ...item }));

  if (!params.groq?.apiKey) {
    const aiNote =
      'Search-intent relevance review requires GROQ_API_KEY in Settings > Secrets. All deterministic content quality and on-page SEO audits are saved.';
    const summaryData = buildDeterministicSummary({
      inventory: baseInv,
      qualityFindings: baseQuality,
      onPageFindings: params.onPageFindings,
      aiIntentChecked: false,
      aiNote,
    });
    return {
      status: 'Partially Completed',
      inventory: baseInv,
      qualityFindings: baseQuality,
      summary: summaryData,
      aiError: aiNote,
      aiErrorCode: 'GROQ_MISSING_KEY',
      summaryText: `Saved deterministic summary for ${summaryData.totalPages} pages (${summaryData.criticalCount} Critical, ${summaryData.warningCount} Warning). AI search-intent review pending GROQ_API_KEY.`,
    };
  }

  try {
    const parsed = await callGroqJson({
      groq: params.groq,
      systemInstruction:
        'You are a factual SEO content auditor running Module 3: Search-Intent Relevance Review. ' +
        'Evaluate ONLY the real crawled pages and Central Project Profile provided. ' +
        'STRICT RULES: ' +
        '1. Never invent pages, metrics, traffic, rankings, or backlinks. ' +
        '2. For each crawled page, infer its likely primary search intent (Informational, Commercial, Transactional, Navigational, or Support/Policy) and rate alignment ("Aligned" | "Partial" | "Misaligned") against the page content and business profile. ' +
        '3. Quote concise evidence from the page title, headings, or excerpt. ' +
        '4. Provide a concise factual executiveSummary (2-4 sentences) referencing only real audited counts and issues.',
      schemaShape: JSON.stringify({
        pageIntents: [
          {
            url: 'string (exact URL from input)',
            searchIntent: 'Informational | Commercial | Transactional | Navigational | Support/Policy',
            alignment: 'Aligned | Partial | Misaligned',
            evidence: 'string',
            issueTitle: 'string (only if Partial or Misaligned, else empty)',
            recommendedAction: 'string',
          },
        ],
        executiveSummary: 'string',
      }),
      input: {
        websiteUrl: params.websiteUrl,
        projectProfile: params.projectProfile || {},
        counts: {
          totalPages: baseInv.length,
          deterministicQualityIssues: baseQuality.length,
          onPageIssues: params.onPageFindings.length,
        },
        pages: params.crawledPages.slice(0, 12).map((p) => ({
          url: p.url,
          pageType: p.pageType,
          title: p.title,
          metaDescription: p.metaDescription,
          h1: p.h1s[0] || '',
          h2s: p.h2s.slice(0, 5),
          wordCount: p.wordCount,
          excerpt: p.textExcerpt.slice(0, 650),
        })),
      },
      maxTokens: 3200,
    });

    const intentList = Array.isArray(parsed.pageIntents)
      ? (parsed.pageIntents as Array<Record<string, unknown>>)
      : [];
    const intentByNorm = new Map<string, Record<string, unknown>>();
    intentList.forEach((row) => {
      if (typeof row.url === 'string' && row.url.trim()) {
        intentByNorm.set(normalizeUrlForDedup(row.url), row);
      }
    });

    const nextQuality = [...baseQuality];
    const nextInv = baseInv.map((item) => {
      const match = intentByNorm.get(normalizeUrlForDedup(item.url));
      if (!match) return item;
      const intent = typeof match.searchIntent === 'string' ? match.searchIntent.slice(0, 40) : '';
      const rawAlign = typeof match.alignment === 'string' ? match.alignment : '';
      const alignment: 'Aligned' | 'Partial' | 'Misaligned' | 'Unchecked' =
        rawAlign === 'Aligned' || rawAlign === 'Partial' || rawAlign === 'Misaligned'
          ? rawAlign
          : 'Unchecked';
      const evidence = typeof match.evidence === 'string' ? match.evidence.slice(0, 300) : '';
      const rec =
        typeof match.recommendedAction === 'string'
          ? match.recommendedAction.slice(0, 260)
          : 'Align page copy and headings with the primary visitor search intent.';

      if (alignment === 'Partial' || alignment === 'Misaligned') {
        nextQuality.push({
          id: `qf_ai_${nextQuality.length + 1}`,
          url: item.url,
          category: 'Search-Intent Relevance',
          severity: alignment === 'Misaligned' ? 'Warning' : 'Info',
          title:
            (typeof match.issueTitle === 'string' && match.issueTitle.trim()
              ? match.issueTitle.trim()
              : `${alignment} ${intent || 'search'} intent match`
            ).slice(0, 140),
          evidence: evidence || `Evaluated ${item.pageType} content against target ${intent} intent.`,
          recommendedAction: rec,
          source: 'AI Reviewed',
        });
      }

      const pageQCount = nextQuality.filter((f) => f.url === item.url).length;
      return {
        ...item,
        searchIntent: intent,
        intentAlignment: alignment,
        qualityIssuesCount: pageQCount,
      };
    });

    const execSummary =
      typeof parsed.executiveSummary === 'string' ? parsed.executiveSummary.trim().slice(0, 1000) : '';
    const summaryData = buildDeterministicSummary({
      inventory: nextInv,
      qualityFindings: nextQuality,
      onPageFindings: params.onPageFindings,
      aiIntentChecked: true,
      aiExecutiveSummary: execSummary,
    });

    return {
      status: 'Completed',
      inventory: nextInv,
      qualityFindings: nextQuality,
      summary: summaryData,
      summaryText: `Completed full review for ${summaryData.totalPages} pages with AI search-intent relevance (${summaryData.criticalCount} Critical, ${summaryData.warningCount} Warning).`,
    };
  } catch (err) {
    const formatted = formatGroqError(err);
    let errorCode = 'GROQ_ERROR';
    if (/missing GROQ_API_KEY|not configured/i.test(formatted)) errorCode = 'GROQ_MISSING_KEY';
    else if (/rejected/i.test(formatted)) errorCode = 'GROQ_AUTH_ERROR';
    else if (/rate limit|quota/i.test(formatted)) errorCode = 'GROQ_QUOTA_EXCEEDED';
    else if (/model is unavailable/i.test(formatted)) errorCode = 'GROQ_MODEL_ERROR';

    const summaryData = buildDeterministicSummary({
      inventory: baseInv,
      qualityFindings: baseQuality,
      onPageFindings: params.onPageFindings,
      aiIntentChecked: false,
      aiNote: formatted,
    });
    return {
      status: 'Partially Completed',
      inventory: baseInv,
      qualityFindings: baseQuality,
      summary: summaryData,
      aiError: formatted,
      aiErrorCode: errorCode,
      summaryText: `Saved deterministic summary for ${summaryData.totalPages} pages; AI search-intent step paused: ${formatted}`,
    };
  }
}
