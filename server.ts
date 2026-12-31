import dotenv from 'dotenv';
dotenv.config();

import express, { Request, Response } from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import fs from 'node:fs';
import { GoogleGenAI } from '@google/genai';
import {
  CrawledPageData,
  DEFAULT_GROQ_MODEL,
  executeModule1AnalyzeAudience,
  executeModule1AnalyzeObjectives,
  executeModule1BuildReport,
  executeModule1Crawl,
  executeModule1ExtractBusiness,
  executeModule1GenerateGoals,
  GroqClientConfig,
  SafeFetchResult,
} from './server/module1Engine';
import {
  BusinessOverviewPayload,
  executeModule2AiAnalyze,
  executeModule2Crawl,
  executeModule2ExtractFacts,
  executeModule2Finalize,
} from './server/module2Engine';
import {
  executeModule3ContentQuality,
  executeModule3Crawl,
  executeModule3IntentAndSummary,
  executeModule3OnPageAudit,
  M3CrawledPage,
  M3InventoryItem,
  M3OnPageFinding,
  M3QualityFinding,
} from './server/module3Engine';

function getModule1GroqConfig(): GroqClientConfig | null {
  const apiKey = (process.env.GROQ_API_KEY || '').trim();
  if (!apiKey || /^MY_GROQ_API_KEY$/i.test(apiKey)) return null;
  return {
    apiKey,
    model: (process.env.GROQ_MODEL || '').trim() || DEFAULT_GROQ_MODEL,
  };
}

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Load public Firebase config strictly for verifying caller ID tokens via Identity Toolkit
let firebaseWebApiKey = '';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { apiKey?: string };
    firebaseWebApiKey = raw.apiKey || '';
  }
} catch {
  firebaseWebApiKey = '';
}

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

// ---- Security Helpers: Auth Verification & SSRF Guard ----

async function verifyFirebaseBearerToken(authHeader: string | undefined): Promise<boolean> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) return false;
  if (!firebaseWebApiKey) return false;
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!resp.ok) return false;
    const data = (await resp.json()) as { users?: Array<{ emailVerified?: boolean; localId?: string }> };
    const user = data.users?.[0];
    return Boolean(user?.localId);
  } catch {
    return false;
  }
}

function isPrivateIpAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 0) return true;
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    if (parts[0] >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('fe80')) return true;
    if (lower.startsWith('::ffff:')) {
      return isPrivateIpAddress(lower.slice(7));
    }
    return false;
  }
  return true;
}

async function validatePublicUrl(rawUrl: string): Promise<URL> {
  let normalized = rawUrl.trim();
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error('Please enter a valid website URL (for example, https://example.com).');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS website URLs are supported.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost')
  ) {
    throw new Error('Local or internal hostnames cannot be analyzed.');
  }
  if (net.isIP(hostname) && isPrivateIpAddress(hostname)) {
    throw new Error('Private or loopback IP addresses cannot be analyzed.');
  }
  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records.length) {
      throw new Error('Website domain could not be resolved.');
    }
    for (const rec of records) {
      if (isPrivateIpAddress(rec.address)) {
        throw new Error('Target website resolves to a restricted network address.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('restricted')) throw err;
    throw new Error('Could not resolve this website domain. Please double-check the URL.');
  }
  return parsed;
}

async function safeFetchHtml(
  initialUrl: string,
  timeoutMs = 7000
): Promise<{ finalUrl: string; html: string } | null> {
  let currentUrl = initialUrl;
  const maxBytes = 1_500_000;

  for (let hop = 0; hop < 4; hop++) {
    const validated = await validatePublicUrl(currentUrl);
    const resp = await fetch(validated.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'MeridianSEO-Analyzer/1.0 (+https://example.com)',
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get('location');
      if (!loc) return null;
      currentUrl = new URL(loc, validated.toString()).toString();
      continue;
    }

    if (!resp.ok) return null;
    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
      return null;
    }

    const reader = resp.body?.getReader();
    if (!reader) return null;
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          chunks.push(value.subarray(0, value.byteLength - (total - maxBytes)));
          break;
        }
        chunks.push(value);
      }
    }
    const merged = new Uint8Array(Math.min(total, maxBytes));
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    return {
      finalUrl: validated.toString(),
      html: new TextDecoder('utf-8', { fatal: false }).decode(merged),
    };
  }
  return null;
}

async function safeFetchText(
  initialUrl: string,
  timeoutMs = 7500,
  maxBytes = 1_500_000,
  acceptHeader = 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5'
): Promise<SafeFetchResult | null> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop < 4; hop++) {
    const validated = await validatePublicUrl(currentUrl);
    const resp = await fetch(validated.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'MeridianSEO-Analyzer/1.0 (+https://example.com)',
        Accept: acceptHeader,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get('location');
      if (!loc) return null;
      currentUrl = new URL(loc, validated.toString()).toString();
      continue;
    }

    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    const isReadable =
      contentType.includes('text/html') ||
      contentType.includes('application/xhtml+xml') ||
      contentType.includes('text/plain') ||
      !contentType;

    if (!isReadable) {
      return {
        finalUrl: validated.toString(),
        html: '',
        status: resp.status,
        contentType,
      };
    }

    const reader = resp.body?.getReader();
    if (!reader) {
      return {
        finalUrl: validated.toString(),
        html: '',
        status: resp.status,
        contentType,
      };
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          chunks.push(value.subarray(0, value.byteLength - (total - maxBytes)));
          break;
        }
        chunks.push(value);
      }
    }
    const merged = new Uint8Array(Math.min(total, maxBytes));
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    return {
      finalUrl: validated.toString(),
      html: new TextDecoder('utf-8', { fatal: false }).decode(merged),
      status: resp.status,
      contentType,
    };
  }
  return null;
}

// ---- Lightweight HTML Metadata & Content Extraction ----

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTagContent(html: string, regex: RegExp): string {
  const match = html.match(regex);
  return match?.[1] ? decodeEntities(match[1].replace(/<[^>]+>/g, ' ')) : '';
}

function extractMetaContent(html: string, attrName: string, attrValue: string): string {
  const pattern = new RegExp(
    `<meta[^>]*${attrName}=["']${attrValue}["'][^>]*content=["']([^"']+)["'][^>]*>`,
    'i'
  );
  const reverse = new RegExp(
    `<meta[^>]*content=["']([^"']+)["'][^>]*${attrName}=["']${attrValue}["'][^>]*>`,
    'i'
  );
  const match = html.match(pattern) || html.match(reverse);
  return match?.[1] ? decodeEntities(match[1]) : '';
}

function extractJsonLdSnippets(html: string): string[] {
  const snippets: string[] = [];
  const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(html)) !== null && snippets.length < 4) {
    const raw = m[1].trim();
    if (raw && raw.length <= 4000) {
      snippets.push(raw);
    }
  }
  return snippets;
}

function extractVisibleText(html: string, maxChars = 4000): string {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(header|footer|nav|aside)[\s\S]*?<\/\1>/gi, (match) =>
      match.length > 2500 ? ' ' : match
    )
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(cleaned).slice(0, maxChars);
}

function extractHeadings(html: string): string[] {
  const results: string[] = [];
  const regex = /<h[12][^>]*>([\s\S]*?)<\/h[12]>/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(html)) !== null && results.length < 15) {
    const text = decodeEntities(m[1].replace(/<[^>]+>/g, ' '));
    if (text && text.length >= 2 && text.length <= 160 && !results.includes(text)) {
      results.push(text);
    }
  }
  return results;
}

function discoverKeyInternalLinks(html: string, baseUrl: string): string[] {
  const base = new URL(baseUrl);
  const scored: Array<{ url: string; score: number }> = [];
  const seen = new Set<string>([base.toString().replace(/\/$/, '')]);
  const regex = /<a[^>]*href=["']([^"'#]+)["'][^>]*>/gi;
  let m: RegExpExecArray | null;

  while ((m = regex.exec(html)) !== null) {
    const href = m[1].trim();
    if (!href || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) {
      continue;
    }
    try {
      const resolved = new URL(href, base.toString());
      if (resolved.origin !== base.origin) continue;
      if (/\.(pdf|jpg|jpeg|png|gif|svg|webp|zip|css|js)$/i.test(resolved.pathname)) continue;
      const cleanStr = resolved.toString().replace(/\/$/, '');
      if (seen.has(cleanStr)) continue;
      seen.add(cleanStr);

      const p = resolved.pathname.toLowerCase();
      let score = 0;
      if (/\/(about|company|who-we-are|our-story)/.test(p)) score = 10;
      else if (/\/(services|solutions|products|offerings|what-we-do|treatments)/.test(p)) score = 9;
      else if (/\/(contact|locations|offices|find-us|areas-served)/.test(p)) score = 8;
      if (score > 0 && p.split('/').filter(Boolean).length <= 3) {
        scored.push({ url: resolved.toString(), score });
      }
    } catch {
      // Skip malformed href
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 3).map((item) => item.url);
}

interface PageSummary {
  url: string;
  title: string;
  metaDescription: string;
  ogSiteName: string;
  headings: string[];
  jsonLd: string[];
  textExcerpt: string;
}

function summarizePage(url: string, html: string): PageSummary {
  return {
    url,
    title: extractTagContent(html, /<title[^>]*>([\s\S]*?)<\/title>/i),
    metaDescription:
      extractMetaContent(html, 'name', 'description') ||
      extractMetaContent(html, 'property', 'og:description'),
    ogSiteName: extractMetaContent(html, 'property', 'og:site_name'),
    headings: extractHeadings(html),
    jsonLd: extractJsonLdSnippets(html),
    textExcerpt: extractVisibleText(html, 3500),
  };
}

// ---- Express App ----

const app = express();
app.use(express.json({ limit: '900kb' }));

app.post('/api/analyze-website', async (req: Request, res: Response) => {
  // 1. Verify authenticated user token
  const isAuth = await verifyFirebaseBearerToken(req.headers.authorization);
  if (!isAuth) {
    res.status(401).json({
      analysisStatus: 'failed',
      error: 'Please sign in before analyzing a website.',
    });
    return;
  }

  const rawUrl = typeof req.body?.websiteUrl === 'string' ? req.body.websiteUrl : '';
  const projectName = typeof req.body?.projectName === 'string' ? req.body.projectName.trim().slice(0, 120) : '';
  if (!rawUrl.trim()) {
    res.status(400).json({
      analysisStatus: 'failed',
      error: 'Website URL is required.',
    });
    return;
  }

  // 2. Validate & fetch homepage + key accessible internal pages
  let validatedHomepage: URL;
  try {
    validatedHomepage = await validatePublicUrl(rawUrl);
  } catch (err) {
    res.status(400).json({
      analysisStatus: 'failed',
      error: err instanceof Error ? err.message : 'Invalid website URL.',
    });
    return;
  }

  let homeResult: { finalUrl: string; html: string } | null = null;
  try {
    homeResult = await safeFetchHtml(validatedHomepage.toString(), 7500);
  } catch {
    homeResult = null;
  }

  if (!homeResult) {
    res.status(200).json({
      analysisStatus: 'failed',
      normalizedUrl: validatedHomepage.toString(),
      pagesAnalyzed: [],
      error:
        'This website could not be fetched directly (it may block automated access, require JavaScript rendering, or be unreachable). You can enter the project details manually below.',
    });
    return;
  }

  const homeSummary = summarizePage(homeResult.finalUrl, homeResult.html);
  const internalUrls = discoverKeyInternalLinks(homeResult.html, homeResult.finalUrl);

  const subResults = await Promise.all(
    internalUrls.map(async (u) => {
      try {
        const fetched = await safeFetchHtml(u, 5000);
        if (!fetched) return null;
        return summarizePage(fetched.finalUrl, fetched.html);
      } catch {
        return null;
      }
    })
  );

  const allPages = [homeSummary, ...subResults.filter((p): p is PageSummary => p !== null)];

  const websiteInfoFallback = [
    homeSummary.title ? `Title: ${homeSummary.title}` : '',
    homeSummary.metaDescription ? `Meta: ${homeSummary.metaDescription}` : '',
    homeSummary.headings.length ? `Headings: ${homeSummary.headings.slice(0, 6).join(' · ')}` : '',
    `Pages checked: ${allPages.map((p) => {
      try {
        const pathPart = new URL(p.url).pathname;
        return pathPart && pathPart !== '/' ? pathPart : 'Homepage';
      } catch {
        return p.url;
      }
    }).join(', ')}`,
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 1500);

  // 3. If Gemini is unavailable, return honest HTML-only extraction without inventing anything
  if (!ai) {
    res.status(200).json({
      analysisStatus: 'partial',
      normalizedUrl: homeResult.finalUrl,
      pagesAnalyzed: allPages.map((p) => p.url),
      warning: 'AI extraction is unavailable; basic website metadata was extracted directly from HTML.',
      extracted: {
        businessName: homeSummary.ogSiteName || homeSummary.title.split(/[|\-–—]/)[0]?.trim() || projectName,
        businessCategory: '',
        businessDescription: homeSummary.metaDescription,
        productsServices: '',
        websiteInfo: websiteInfoFallback,
        availableLocations: '',
      },
      suggestions: {
        targetAudience: '',
        seoGoals: '',
      },
      notes: 'Confirm extracted fields and fill in any missing details manually.',
    });
    return;
  }

  // 4. Structured grounded extraction + separated AI suggestions via Gemini Interactions API
  const contextPayload = allPages.map((p) => ({
    url: p.url,
    title: p.title,
    metaDescription: p.metaDescription,
    ogSiteName: p.ogSiteName,
    headings: p.headings.slice(0, 10),
    jsonLd: p.jsonLd.slice(0, 2),
    textExcerpt: p.textExcerpt.slice(0, 2500),
  }));

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You are an SEO onboarding analyst extracting factual business information ONLY from the supplied website page snapshots. ' +
        'CRITICAL RULES: ' +
        '1. Never invent, guess, or fabricate facts, addresses, cities, products, or metrics. ' +
        '2. For "extracted" fields, return an empty string "" whenever the supplied text does not clearly support that field. ' +
        '3. Keep "suggestions" clearly separate and grounded in the extracted offerings; label targetAudience and seoGoals as practical starting suggestions the user must confirm. ' +
        '4. Write concise, plain-language business summaries with no marketing hype.',
      input: `Project Name supplied by user: ${projectName || '(not provided)'}\nWebsite URL: ${homeResult.finalUrl}\n\nAccessible page snapshots:\n${JSON.stringify(contextPayload)}`,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            extracted: {
              type: 'object',
              properties: {
                businessName: { type: 'string', description: 'Exact business or brand name found on the site, or empty string.' },
                businessCategory: { type: 'string', description: 'Concise industry or business category supported by site content, or empty string.' },
                businessDescription: { type: 'string', description: 'Factual 1-3 sentence description of the business based strictly on site text, or empty string.' },
                productsServices: { type: 'string', description: 'Comma-separated list of products or services explicitly named on the site, or empty string.' },
                websiteInfo: { type: 'string', description: 'Concise factual overview of site structure, main sections, page types, and homepage positioning.' },
                availableLocations: { type: 'string', description: 'Explicit cities, regions, countries, or office addresses found on the site; empty string if none are stated.' },
              },
              required: [
                'businessName',
                'businessCategory',
                'businessDescription',
                'productsServices',
                'websiteInfo',
                'availableLocations',
              ],
            },
            suggestions: {
              type: 'object',
              properties: {
                targetAudience: { type: 'string', description: 'Suggested primary target audience inferred from the offerings, framed clearly as a suggestion to confirm.' },
                seoGoals: { type: 'string', description: '2-3 practical suggested SEO goals tailored to the site type for the user to confirm or edit.' },
              },
              required: ['targetAudience', 'seoGoals'],
            },
            uncertainFields: {
              type: 'array',
              items: { type: 'string' },
              description: 'List of field keys that were missing or uncertain on the analyzed pages.',
            },
            notes: {
              type: 'string',
              description: 'Short plain-language note summarizing what could and could not be determined from the pages.',
            },
          },
          required: ['extracted', 'suggestions', 'uncertainFields', 'notes'],
        },
      },
    });

    const rawJson = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(rawJson) as {
      extracted?: Partial<Record<string, string>>;
      suggestions?: Partial<Record<string, string>>;
      uncertainFields?: string[];
      notes?: string;
    };

    res.status(200).json({
      analysisStatus: 'success',
      normalizedUrl: homeResult.finalUrl,
      pagesAnalyzed: allPages.map((p) => p.url),
      extracted: {
        businessName: String(parsed.extracted?.businessName || '').slice(0, 140),
        businessCategory: String(parsed.extracted?.businessCategory || '').slice(0, 120),
        businessDescription: String(parsed.extracted?.businessDescription || '').slice(0, 1500),
        productsServices: String(parsed.extracted?.productsServices || '').slice(0, 1500),
        websiteInfo: String(parsed.extracted?.websiteInfo || websiteInfoFallback).slice(0, 1500),
        availableLocations: String(parsed.extracted?.availableLocations || '').slice(0, 500),
      },
      suggestions: {
        targetAudience: String(parsed.suggestions?.targetAudience || '').slice(0, 1000),
        seoGoals: String(parsed.suggestions?.seoGoals || '').slice(0, 1500),
      },
      uncertainFields: Array.isArray(parsed.uncertainFields)
        ? parsed.uncertainFields.map((s) => String(s)).slice(0, 10)
        : [],
      notes: String(parsed.notes || '').slice(0, 400),
    });
  } catch (err) {
    console.error('Website analysis AI error:', err);
    res.status(200).json({
      analysisStatus: 'partial',
      normalizedUrl: homeResult.finalUrl,
      pagesAnalyzed: allPages.map((p) => p.url),
      warning:
        'Website pages were read, but automated summarization was unavailable. Basic page metadata has been pre-filled for your review.',
      extracted: {
        businessName: homeSummary.ogSiteName || homeSummary.title.split(/[|\-–—]/)[0]?.trim() || projectName,
        businessCategory: '',
        businessDescription: homeSummary.metaDescription,
        productsServices: '',
        websiteInfo: websiteInfoFallback,
        availableLocations: '',
      },
      suggestions: {
        targetAudience: '',
        seoGoals: '',
      },
      uncertainFields: ['businessCategory', 'productsServices', 'availableLocations', 'targetAudience', 'seoGoals'],
      notes: 'Review the extracted metadata and enter any missing project details manually.',
    });
  }
});

// ---- AI-Assisted Module Workspace Endpoint (All 12 Independent Modules) ----

const VALID_MODULE_IDS = new Set([
  '01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12',
]);

app.post('/api/assist-module', async (req: Request, res: Response) => {
  const isAuth = await verifyFirebaseBearerToken(req.headers.authorization);
  if (!isAuth) {
    res.status(401).json({
      status: 'error',
      error: 'Please sign in before running workspace assistance.',
    });
    return;
  }

  if (!ai) {
    res.status(503).json({
      status: 'error',
      error: 'AI assistance is not configured on this server. You can continue working manually.',
    });
    return;
  }

  const moduleId = typeof req.body?.moduleId === 'string' ? req.body.moduleId.trim() : '';
  const moduleTitle = typeof req.body?.moduleTitle === 'string' ? req.body.moduleTitle.slice(0, 100) : '';
  const assistGoal = typeof req.body?.assistGoal === 'string' ? req.body.assistGoal.slice(0, 600) : '';
  const userPrompt = typeof req.body?.userPrompt === 'string' ? req.body.userPrompt.slice(0, 1000) : '';
  const projectProfile = req.body?.projectProfile && typeof req.body.projectProfile === 'object'
    ? req.body.projectProfile
    : {};
  const upstreamContext = Array.isArray(req.body?.upstreamContext)
    ? req.body.upstreamContext.slice(0, 6)
    : [];
  const currentInputs = req.body?.currentInputs && typeof req.body.currentInputs === 'object'
    ? req.body.currentInputs
    : {};
  const inputFieldKeys = Array.isArray(req.body?.inputFieldKeys)
    ? req.body.inputFieldKeys.slice(0, 12)
    : [];
  const columnKeys = Array.isArray(req.body?.columnKeys)
    ? req.body.columnKeys.slice(0, 8)
    : [];
  const existingEntriesCount = Number(req.body?.existingEntriesCount) || 0;
  const maxNewRows = Math.max(0, Math.min(8, 40 - existingEntriesCount));

  if (!VALID_MODULE_IDS.has(moduleId)) {
    res.status(400).json({ status: 'error', error: 'Invalid SEO module identifier.' });
    return;
  }

  // Optional live public website fetch for research/review/on-page modules (02, 03, 09)
  const pagesFetched: Array<{ url: string; title: string; metaDescription: string; headings: string[]; textExcerpt: string }> = [];
  const candidateUrls: string[] = [];
  if (typeof req.body?.targetUrl === 'string' && req.body.targetUrl.trim()) {
    candidateUrls.push(req.body.targetUrl.trim());
  }
  const projectUrl =
    typeof (projectProfile as Record<string, unknown>)?.websiteUrl === 'string'
      ? String((projectProfile as Record<string, unknown>).websiteUrl)
      : '';

  if (['02', '03', '09'].includes(moduleId)) {
    const firstUrl = candidateUrls[0] || projectUrl;
    if (firstUrl) {
      try {
        const fetched = await safeFetchHtml(firstUrl, 6500);
        if (fetched) {
          const summary = summarizePage(fetched.finalUrl, fetched.html);
          pagesFetched.push({
            url: summary.url,
            title: summary.title,
            metaDescription: summary.metaDescription,
            headings: summary.headings.slice(0, 10),
            textExcerpt: summary.textExcerpt.slice(0, 2000),
          });
          if (['02', '03'].includes(moduleId)) {
            const extras = discoverKeyInternalLinks(fetched.html, fetched.finalUrl).slice(0, 2);
            const subPages = await Promise.all(
              extras.map(async (u) => {
                try {
                  const sub = await safeFetchHtml(u, 4500);
                  if (!sub) return null;
                  const s = summarizePage(sub.finalUrl, sub.html);
                  return {
                    url: s.url,
                    title: s.title,
                    metaDescription: s.metaDescription,
                    headings: s.headings.slice(0, 8),
                    textExcerpt: s.textExcerpt.slice(0, 1400),
                  };
                } catch {
                  return null;
                }
              })
            );
            subPages.forEach((sp) => {
              if (sp) pagesFetched.push(sp);
            });
          }
        }
      } catch {
        // Non-blocking: still assist from confirmed profile & upstream context
      }
    }
  }

  const inputSchemaNote = inputFieldKeys
    .map((f: { key?: string; label?: string; options?: string[] }) =>
      `- "${f.key}" (${f.label || f.key}${f.options?.length ? `; allowed values: ${f.options.join(', ')}` : ''})`
    )
    .join('\n');

  const columnSchemaNote = columnKeys
    .map((c: { key?: string; label?: string; options?: string[] }) =>
      `- "${c.key}" (${c.label || c.key}${c.options?.length ? `; allowed values: ${c.options.join(', ')}` : ''})`
    )
    .join('\n');

  const promptPayload = {
    module: { id: moduleId, title: moduleTitle, goal: assistGoal },
    confirmedProjectProfile: projectProfile,
    upstreamModuleContext: upstreamContext,
    currentModuleInputs: currentInputs,
    livePagesFetched: pagesFetched,
    additionalWorkerRequest: userPrompt || '(none — use standard best-practice structure for this module)',
    requestedMaxTableRows: maxNewRows,
  };

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You are a senior SEO operations assistant working strictly inside one independent module of Meridian SEO. ' +
        'CRITICAL GROUNDING & HONESTY RULES: ' +
        '1. Use ONLY the confirmedProjectProfile, upstreamModuleContext, livePagesFetched, currentModuleInputs, and additionalWorkerRequest. ' +
        '2. NEVER fabricate quantitative SEO metrics (search volume, keyword difficulty, traffic, rankings, domain authority, clicks, conversions). Whenever a column expects a numeric metric like "volume", "baseline", or "current" and it was NOT supplied, output "—". ' +
        '3. Do NOT mix responsibilities from other SEO modules. Stay strictly inside the requested module. ' +
        '4. For Module 09 (On-Page SEO), keep titleTag <= 60 characters and metaDescription <= 160 characters when drafted. ' +
        '5. Use only the exact input keys and table column keys listed in the prompt. Use allowed select option strings verbatim when specified. ' +
        '6. Write crisp, practical, agency-grade outputs in plain professional language.',
      input:
        `Prepare structured draft work for Module ${moduleId}: ${moduleTitle}.\n\n` +
        `Input keys to populate (return a JSON object array of { key, value } pairs ONLY for keys where you have a useful draft):\n${inputSchemaNote}\n\n` +
        `Table row column keys (return up to ${maxNewRows} rows; each row is an array of { key, value } pairs):\n${columnSchemaNote}\n\n` +
        `Workspace context:\n${JSON.stringify(promptPayload)}`,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            suggestedInputs: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  key: { type: 'string' },
                  value: { type: 'string' },
                },
                required: ['key', 'value'],
              },
            },
            suggestedRows: {
              type: 'array',
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    key: { type: 'string' },
                    value: { type: 'string' },
                  },
                  required: ['key', 'value'],
                },
              },
            },
            suggestedWorkingNotes: { type: 'string' },
            suggestedResultsSummary: { type: 'string' },
            rationale: { type: 'string', description: 'Short 1-2 sentence explanation of how these drafts were grounded and what the SEO worker should verify.' },
          },
          required: ['suggestedInputs', 'suggestedRows', 'suggestedWorkingNotes', 'suggestedResultsSummary', 'rationale'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
      suggestedInputs?: Array<{ key: string; value: string }>;
      suggestedRows?: Array<Array<{ key: string; value: string }>>;
      suggestedWorkingNotes?: string;
      suggestedResultsSummary?: string;
      rationale?: string;
    };

    const allowedInputKeys = new Set<string>(
      inputFieldKeys.map((f: { key?: string }) => String(f.key || '')).filter(Boolean)
    );
    const allowedColKeys = new Set<string>(
      columnKeys.map((c: { key?: string }) => String(c.key || '')).filter(Boolean)
    );

    const inputsMap: Record<string, string> = {};
    (parsed.suggestedInputs || []).forEach((pair) => {
      if (pair?.key && allowedInputKeys.has(pair.key) && typeof pair.value === 'string') {
        inputsMap[pair.key] = pair.value.slice(0, 1500);
      }
    });

    const entriesList = (parsed.suggestedRows || [])
      .slice(0, maxNewRows)
      .map((rowPairs, idx) => {
        const entry: Record<string, string> = {
          id: `ai_${Date.now().toString(36)}_${idx}`,
        };
        allowedColKeys.forEach((ck) => {
          entry[ck] = '';
        });
        (rowPairs || []).forEach((pair) => {
          if (pair?.key && allowedColKeys.has(pair.key) && typeof pair.value === 'string') {
            entry[pair.key] = pair.value.slice(0, 300);
          }
        });
        return entry;
      })
      .filter((entry) =>
        Object.entries(entry).some(([k, v]) => k !== 'id' && v.trim().length > 0)
      );

    res.status(200).json({
      status: 'success',
      pagesFetched: pagesFetched.map((p) => p.url),
      suggestedInputs: inputsMap,
      suggestedEntries: entriesList,
      suggestedWorkingNotes: String(parsed.suggestedWorkingNotes || '').slice(0, 4000),
      suggestedResultsSummary: String(parsed.suggestedResultsSummary || '').slice(0, 2000),
      rationale: String(parsed.rationale || '').slice(0, 400),
    });
  } catch (err) {
    console.error('Module assist AI error:', err);
    res.status(502).json({
      status: 'error',
      error: 'Could not generate structured assistance right now. Please try again shortly.',
    });
  }
});

// ---- Module 1: Automated Business Understanding & SEO Goal Analysis Engine ----

const VALID_M1_STEPS = new Set([
  'crawl',
  'extract_business',
  'analyze_objectives',
  'analyze_audience',
  'generate_goals',
  'build_report',
]);

app.post('/api/module1/run-step', async (req: Request, res: Response) => {
  const isAuth = await verifyFirebaseBearerToken(req.headers.authorization);
  if (!isAuth) {
    res.status(401).json({
      status: 'Failed',
      error: 'Please sign in before running Module 1 analysis.',
    });
    return;
  }

  const stepId = typeof req.body?.stepId === 'string' ? req.body.stepId.trim() : '';
  const websiteUrl = typeof req.body?.websiteUrl === 'string' ? req.body.websiteUrl.trim().slice(0, 300) : '';
  const clientBriefText =
    typeof req.body?.clientBriefText === 'string' ? req.body.clientBriefText.slice(0, 6000) : '';
  const crawledPages = Array.isArray(req.body?.crawledPages)
    ? (req.body.crawledPages.slice(0, 8) as CrawledPageData[])
    : [];
  const businessOverview =
    req.body?.businessOverview && typeof req.body.businessOverview === 'object'
      ? (req.body.businessOverview as Record<string, unknown>)
      : null;
  const businessNeeds =
    req.body?.businessNeeds && typeof req.body.businessNeeds === 'object'
      ? (req.body.businessNeeds as Record<string, unknown>)
      : null;
  const targetAudience =
    req.body?.targetAudience && typeof req.body.targetAudience === 'object'
      ? (req.body.targetAudience as Record<string, unknown>)
      : null;
  const seoGoals =
    req.body?.seoGoals && typeof req.body.seoGoals === 'object'
      ? (req.body.seoGoals as Record<string, unknown>)
      : null;

  if (!VALID_M1_STEPS.has(stepId)) {
    res.status(400).json({ status: 'Failed', error: 'Invalid Module 1 analysis step.' });
    return;
  }
  if (!websiteUrl) {
    res.status(400).json({ status: 'Failed', error: 'Project website URL is required.' });
    return;
  }

  try {
    if (stepId === 'crawl') {
      const result = await executeModule1Crawl(websiteUrl, {
        validatePublicUrl,
        safeFetchText,
      });
      res.status(200).json(result);
      return;
    }

    const groqConfig = getModule1GroqConfig();

    if (stepId === 'extract_business') {
      const result = await executeModule1ExtractBusiness(
        { websiteUrl, crawledPages, clientBriefText },
        groqConfig
      );
      res.status(200).json(result);
      return;
    }

    if (stepId === 'analyze_objectives') {
      const result = await executeModule1AnalyzeObjectives(
        { websiteUrl, crawledPages, businessOverview, clientBriefText },
        groqConfig
      );
      res.status(200).json(result);
      return;
    }

    if (stepId === 'analyze_audience') {
      const result = await executeModule1AnalyzeAudience(
        { websiteUrl, crawledPages, businessOverview, businessNeeds, clientBriefText },
        groqConfig
      );
      res.status(200).json(result);
      return;
    }

    if (stepId === 'generate_goals') {
      const result = await executeModule1GenerateGoals(
        { websiteUrl, businessOverview, businessNeeds, targetAudience, clientBriefText },
        groqConfig
      );
      res.status(200).json(result);
      return;
    }

    const result = executeModule1BuildReport({
      websiteUrl,
      crawledPages,
      businessOverview,
      businessNeeds,
      targetAudience,
      seoGoals,
      clientBriefText,
    });
    res.status(200).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : `Step "${stepId}" failed unexpectedly.`;
    if (/missing GROQ_API_KEY|Groq API is not configured/i.test(message)) {
      console.warn(`Module 1 step "${stepId}" paused: GROQ_API_KEY not configured.`);
      res.status(503).json({
        status: 'Failed',
        errorCode: 'GROQ_MISSING_KEY',
        error: message,
      });
      return;
    }
    if (/Groq API key was rejected/i.test(message)) {
      console.warn(`Module 1 step "${stepId}" paused: Groq API key rejected.`);
      res.status(401).json({
        status: 'Failed',
        errorCode: 'GROQ_AUTH_ERROR',
        error: message,
      });
      return;
    }
    if (/Groq API rate limit|quota reached/i.test(message)) {
      console.warn(`Module 1 step "${stepId}" paused: Groq API rate limit or quota reached.`);
      res.status(429).json({
        status: 'Failed',
        errorCode: 'GROQ_QUOTA_EXCEEDED',
        error: message,
      });
      return;
    }
    if (/Groq model is unavailable/i.test(message)) {
      console.warn(`Module 1 step "${stepId}" paused: configured Groq model unavailable.`);
      res.status(400).json({
        status: 'Failed',
        errorCode: 'GROQ_MODEL_ERROR',
        error: message,
      });
      return;
    }
    console.error(`Module 1 step "${stepId}" error:`, err);
    res.status(502).json({
      status: 'Failed',
      error: message,
    });
  }
});

// ---- Module 2: Dedicated Business Overview Workflow Step Endpoint ----

const VALID_M2_STEPS = new Set(['crawl', 'extract_facts', 'ai_analyze', 'finalize']);

app.post('/api/module2/run-step', async (req: Request, res: Response) => {
  const isAuth = await verifyFirebaseBearerToken(req.headers.authorization);
  if (!isAuth) {
    res.status(401).json({ status: 'Failed', error: 'Authentication required.' });
    return;
  }
  const stepId = String(req.body?.stepId || '').trim();
  const websiteUrl = String(req.body?.websiteUrl || '').trim();
  const crawledPages = Array.isArray(req.body?.crawledPages)
    ? (req.body.crawledPages as CrawledPageData[]).slice(0, 12)
    : [];
  const module1Overview =
    req.body?.module1Overview && typeof req.body.module1Overview === 'object'
      ? (req.body.module1Overview as Record<string, unknown>)
      : null;
  const extractedOverview =
    req.body?.extractedOverview && typeof req.body.extractedOverview === 'object'
      ? (req.body.extractedOverview as BusinessOverviewPayload)
      : null;
  const aiSucceeded = Boolean(req.body?.aiSucceeded);
  const warnings = Array.isArray(req.body?.warnings)
    ? (req.body.warnings as unknown[]).map((w) => String(w || '')).filter(Boolean).slice(0, 20)
    : [];

  if (!VALID_M2_STEPS.has(stepId)) {
    res.status(400).json({ status: 'Failed', error: 'Invalid Module 2 Business Overview step.' });
    return;
  }
  if (!websiteUrl) {
    res.status(400).json({ status: 'Failed', error: 'Project website URL is required.' });
    return;
  }

  try {
    if (stepId === 'crawl') {
      const result = await executeModule2Crawl(websiteUrl, {
        validatePublicUrl,
        safeFetchText,
      });
      res.status(200).json(result);
      return;
    }

    if (stepId === 'extract_facts') {
      const result = executeModule2ExtractFacts({
        websiteUrl,
        crawledPages,
        module1Overview,
      });
      res.status(200).json(result);
      return;
    }

    if (stepId === 'ai_analyze') {
      const groqConfig = getModule1GroqConfig();
      const result = await executeModule2AiAnalyze({
        websiteUrl,
        crawledPages,
        extractedOverview,
        module1Overview,
        groq: groqConfig,
      });
      res.status(200).json(result);
      return;
    }

    const result = executeModule2Finalize({
      crawledPages,
      overview: extractedOverview,
      aiSucceeded,
      warnings,
    });
    res.status(200).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : `Step "${stepId}" failed unexpectedly.`;
    if (/missing GROQ_API_KEY|Groq API is not configured/i.test(message)) {
      console.warn(`Module 2 step "${stepId}" paused: GROQ_API_KEY not configured.`);
      res.status(503).json({
        status: 'Failed',
        errorCode: 'GROQ_MISSING_KEY',
        error: message,
      });
      return;
    }
    if (/Groq API key was rejected/i.test(message)) {
      console.warn(`Module 2 step "${stepId}" paused: Groq API key rejected.`);
      res.status(401).json({
        status: 'Failed',
        errorCode: 'GROQ_AUTH_ERROR',
        error: message,
      });
      return;
    }
    if (/Groq API rate limit|quota reached/i.test(message)) {
      console.warn(`Module 2 step "${stepId}" paused: Groq API rate limit or quota reached.`);
      res.status(429).json({
        status: 'Failed',
        errorCode: 'GROQ_QUOTA_EXCEEDED',
        error: message,
      });
      return;
    }
    if (/Groq model is unavailable/i.test(message)) {
      console.warn(`Module 2 step "${stepId}" paused: configured Groq model unavailable.`);
      res.status(400).json({
        status: 'Failed',
        errorCode: 'GROQ_MODEL_ERROR',
        error: message,
      });
      return;
    }
    console.error(`Module 2 step "${stepId}" error:`, err);
    res.status(502).json({
      status: 'Failed',
      error: message,
    });
  }
});

// ---- Module 3: Dedicated Content Review & On-Page SEO Audit Step Endpoint ----

const VALID_M3_STEPS = new Set(['crawl', 'content_quality', 'onpage_seo', 'intent_summary']);

app.post('/api/module3/run-step', async (req: Request, res: Response) => {
  const isAuth = await verifyFirebaseBearerToken(req.headers.authorization);
  if (!isAuth) {
    res.status(401).json({ status: 'Failed', error: 'Authentication required.' });
    return;
  }

  const stepId = String(req.body?.stepId || '').trim();
  const websiteUrl = String(req.body?.websiteUrl || '').trim();
  const crawledPages = Array.isArray(req.body?.crawledPages)
    ? (req.body.crawledPages as M3CrawledPage[]).slice(0, 12)
    : [];
  const inventory = Array.isArray(req.body?.inventory)
    ? (req.body.inventory as M3InventoryItem[]).slice(0, 15)
    : [];
  const qualityFindings = Array.isArray(req.body?.qualityFindings)
    ? (req.body.qualityFindings as M3QualityFinding[]).slice(0, 120)
    : [];
  const onPageFindings = Array.isArray(req.body?.onPageFindings)
    ? (req.body.onPageFindings as M3OnPageFinding[]).slice(0, 140)
    : [];
  const projectProfile =
    req.body?.projectProfile && typeof req.body.projectProfile === 'object'
      ? (req.body.projectProfile as Record<string, string>)
      : null;

  if (!VALID_M3_STEPS.has(stepId)) {
    res.status(400).json({ status: 'Failed', error: 'Invalid Module 3 audit step.' });
    return;
  }
  if (!websiteUrl) {
    res.status(400).json({ status: 'Failed', error: 'Project website URL is required.' });
    return;
  }

  try {
    if (stepId === 'crawl') {
      const result = await executeModule3Crawl(websiteUrl, {
        validatePublicUrl,
        safeFetchText,
      });
      res.status(200).json(result);
      return;
    }

    if (stepId === 'content_quality') {
      const result = executeModule3ContentQuality({
        crawledPages,
        inventory,
        onPageFindings,
      });
      res.status(200).json(result);
      return;
    }

    if (stepId === 'onpage_seo') {
      const result = executeModule3OnPageAudit({
        crawledPages,
        inventory,
        qualityFindings,
      });
      res.status(200).json(result);
      return;
    }

    const groqConfig = getModule1GroqConfig();
    const result = await executeModule3IntentAndSummary({
      websiteUrl,
      projectProfile,
      crawledPages,
      inventory,
      qualityFindings,
      onPageFindings,
      groq: groqConfig,
    });
    res.status(200).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : `Module 3 step "${stepId}" failed unexpectedly.`;
    console.error(`Module 3 step "${stepId}" error:`, err);
    res.status(502).json({
      status: 'Failed',
      error: message,
    });
  }
});

// ---- Serve Frontend (Vite middleware in dev, dist/ in prod) ----

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian SEO server running on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
