import {
  Module2AnalysisState,
  Module2BusinessOverviewData,
  Module2StepId,
  Module2StepState,
} from '../types/seo';

export const MODULE2_STEPS_META: Array<{
  stepId: Module2StepId;
  order: number;
  label: string;
  description: string;
}> = [
  {
    stepId: 'crawl',
    order: 1,
    label: 'Crawling website pages',
    description: 'Check robots.txt and discover homepage, About, product, category, service, and contact pages',
  },
  {
    stepId: 'extract_facts',
    order: 2,
    label: 'Extracting verified facts',
    description: 'Read JSON-LD, meta tags, headings, contact info, and saved Module 1 findings with source URLs',
  },
  {
    stepId: 'ai_analyze',
    order: 3,
    label: 'Analyzing business overview',
    description: 'Classify industry, business model, purpose, offerings, categories, and locations using Groq AI',
  },
  {
    stepId: 'finalize',
    order: 4,
    label: 'Verifying sources & saving',
    description: 'Index cited source URLs, record unavailable fields, and save final status honestly',
  },
];

export const MODULE2_STEP_IDS: Module2StepId[] = MODULE2_STEPS_META.map((s) => s.stepId);

export function makeInitialModule2Steps(): Record<Module2StepId, Module2StepState> {
  const now = new Date().toISOString();
  const out = {} as Record<Module2StepId, Module2StepState>;
  MODULE2_STEPS_META.forEach((meta) => {
    out[meta.stepId] = {
      stepId: meta.stepId,
      order: meta.order,
      label: meta.label,
      description: meta.description,
      status: 'Pending',
      summary: '',
      error: '',
      attempts: 0,
      updatedAtIso: now,
    };
  });
  return out;
}

export function makeInitialModule2State(
  ownerId: string,
  projectId: string,
  websiteUrl: string
): Module2AnalysisState {
  return {
    ownerId,
    projectId,
    websiteUrl,
    overallStatus: 'Idle',
    currentStepId: '',
    currentTaskLabel: 'Ready to analyze business overview',
    progressPercent: 0,
    lastAnalysisIso: '',
    lastUpdatedIso: new Date().toISOString(),
    module1Used: false,
    module1BusinessName: '',
    robotsInfo: null,
    duplicatePagesSkipped: 0,
    crawlWarnings: [],
    crawledPages: [],
    steps: makeInitialModule2Steps(),
    overview: null,
    sources: [],
  };
}

export function computeModule2Progress(steps: Record<Module2StepId, Module2StepState>): {
  percent: number;
  completed: number;
  pending: number;
  failed: number;
  running: number;
} {
  let completed = 0;
  let pending = 0;
  let failed = 0;
  let running = 0;
  let score = 0;
  const total = MODULE2_STEP_IDS.length;

  MODULE2_STEP_IDS.forEach((id) => {
    const st = steps[id]?.status || 'Pending';
    if (st === 'Completed') {
      completed += 1;
      score += 1;
    } else if (st === 'Partially Completed') {
      completed += 1;
      score += 0.75;
    } else if (st === 'Failed') {
      failed += 1;
    } else if (st === 'Running') {
      running += 1;
      score += 0.25;
    } else {
      pending += 1;
    }
  });

  return {
    percent: Math.min(100, Math.round((score / total) * 100)),
    completed,
    pending,
    failed,
    running,
  };
}

export function isOverviewFieldUnavailable(value?: string): boolean {
  if (!value) return true;
  const t = value.trim().toLowerCase();
  return (
    !t ||
    t === 'unavailable' ||
    t === 'not found' ||
    t === 'unable to verify' ||
    t === 'unknown' ||
    t === 'n/a'
  );
}

export function summarizeModule2ForProfile(overview: Module2BusinessOverviewData): string {
  const parts: string[] = [];
  if (!isOverviewFieldUnavailable(overview.businessName.value)) {
    parts.push(`Business: ${overview.businessName.value}`);
  }
  if (!isOverviewFieldUnavailable(overview.industry.value)) {
    parts.push(`Industry: ${overview.industry.value}`);
  }
  if (!isOverviewFieldUnavailable(overview.businessModel.value)) {
    parts.push(`Model: ${overview.businessModel.value}`);
  }
  if (!isOverviewFieldUnavailable(overview.businessPurpose.value)) {
    parts.push(`Purpose: ${overview.businessPurpose.value}`);
  }
  if (overview.productsServices.length > 0) {
    parts.push(
      `Offerings: ${overview.productsServices
        .slice(0, 6)
        .map((p) => p.name)
        .join(', ')}`
    );
  }
  if (overview.categories.length > 0) {
    parts.push(
      `Categories: ${overview.categories
        .slice(0, 6)
        .map((c) => c.name)
        .join(', ')}`
    );
  }
  return parts.join('\n').slice(0, 3800);
}
