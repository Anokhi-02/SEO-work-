import {
  Module3AnalysisState,
  Module3InventoryItem,
  Module3StepId,
  Module3StepState,
  Module3SummaryData,
} from '../types/seo';

export const MODULE3_STEPS_META: Array<{
  stepId: Module3StepId;
  order: number;
  label: string;
  description: string;
}> = [
  {
    stepId: 'crawl',
    order: 1,
    label: 'Crawling website pages',
    description:
      'Respect robots.txt, discover real internal pages, and extract titles, metas, headings, images, links, canonicals, and body text',
  },
  {
    stepId: 'content_quality',
    order: 2,
    label: 'Auditing content quality',
    description:
      'Detect thin content, duplicate/overlapping copy, missing page info, and outdated year references using real extracted text',
  },
  {
    stepId: 'onpage_seo',
    order: 3,
    label: 'Auditing on-page SEO',
    description:
      'Audit title tags, meta descriptions, heading hierarchy, image alt text, internal linking, and canonical tags with evidence',
  },
  {
    stepId: 'intent_summary',
    order: 4,
    label: 'Search-intent review & summary',
    description:
      'Evaluate search-intent relevance via Groq AI (when configured) and finalize the honest Content Review Summary',
  },
];

export const MODULE3_STEP_IDS: Module3StepId[] = MODULE3_STEPS_META.map((s) => s.stepId);

export function makeInitialModule3Steps(): Record<Module3StepId, Module3StepState> {
  const now = new Date().toISOString();
  const out = {} as Record<Module3StepId, Module3StepState>;
  MODULE3_STEPS_META.forEach((meta) => {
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

export function makeInitialModule3State(
  ownerId: string,
  projectId: string,
  websiteUrl: string
): Module3AnalysisState {
  return {
    ownerId,
    projectId,
    websiteUrl,
    overallStatus: 'Idle',
    currentStepId: '',
    currentTaskLabel: 'Ready to audit website content & on-page SEO',
    progressPercent: 0,
    completedSteps: 0,
    totalSteps: MODULE3_STEP_IDS.length,
    lastAnalysisIso: '',
    lastUpdatedIso: new Date().toISOString(),
    robotsInfo: null,
    duplicatePagesSkipped: 0,
    crawlWarnings: [],
    crawledPages: [],
    inventory: [],
    qualityFindings: [],
    onPageFindings: [],
    summary: null,
    steps: makeInitialModule3Steps(),
  };
}

export function computeModule3Progress(steps: Record<Module3StepId, Module3StepState>): {
  percent: number;
  completed: number;
  partial: number;
  pending: number;
  failed: number;
  running: number;
  total: number;
} {
  let completed = 0;
  let partial = 0;
  let pending = 0;
  let failed = 0;
  let running = 0;
  let score = 0;
  const total = MODULE3_STEP_IDS.length;

  MODULE3_STEP_IDS.forEach((id) => {
    const st = steps[id]?.status || 'Pending';
    if (st === 'Completed') {
      completed += 1;
      score += 1;
    } else if (st === 'Partially Completed') {
      partial += 1;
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
    partial,
    pending,
    failed,
    running,
    total,
  };
}

export function recomputeModule3Summary(
  state: Pick<
    Module3AnalysisState,
    'inventory' | 'qualityFindings' | 'onPageFindings' | 'summary'
  >
): Module3SummaryData {
  const inv = state.inventory || [];
  const q = state.qualityFindings || [];
  const o = state.onPageFindings || [];
  const all = [...q, ...o];

  const strongPages = inv.filter((p) => p.state === 'Strong').length;
  const outdatedOrThinPages = inv.filter(
    (p) => p.state === 'Outdated' || p.state === 'Thin'
  ).length;
  const overlappingPages = inv.filter((p) => p.state === 'Overlapping').length;
  const needsRefreshPages = inv.filter(
    (p) => p.state === 'Needs Refresh' || p.state === 'Overlapping'
  ).length;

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

  const severityRank: Record<'Critical' | 'Warning' | 'Info', number> = {
    Critical: 0,
    Warning: 1,
    Info: 2,
  };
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
    aiIntentChecked: Boolean(state.summary?.aiIntentChecked),
    aiExecutiveSummary: state.summary?.aiExecutiveSummary || '',
    aiNote: state.summary?.aiNote || '',
    generatedAtIso: new Date().toISOString(),
  };
}

export function computeModule3CardCounts(inventory: Module3InventoryItem[]): {
  outdatedOrThin: number;
  needsRefresh: number;
  strongPages: number;
  overlappingPages: number;
  total: number;
} {
  let outdatedOrThin = 0;
  let needsRefresh = 0;
  let strongPages = 0;
  let overlappingPages = 0;

  for (const item of inventory) {
    if (item.state === 'Strong') {
      strongPages += 1;
    } else if (item.state === 'Outdated' || item.state === 'Thin') {
      outdatedOrThin += 1;
    } else if (item.state === 'Needs Refresh') {
      needsRefresh += 1;
    } else if (item.state === 'Overlapping') {
      needsRefresh += 1;
      overlappingPages += 1;
    }
  }

  return {
    outdatedOrThin,
    needsRefresh,
    strongPages,
    overlappingPages,
    total: inventory.length,
  };
}

export function buildModule3SummaryText(summary: Module3SummaryData | null): string {
  if (!summary) return '';
  const parts = [
    `Audited ${summary.totalPages} live page${summary.totalPages === 1 ? '' : 's'}: ${summary.strongPages} Strong, ${summary.needsRefreshPages} Needs Refresh, ${summary.outdatedOrThinPages} Outdated/Thin.`,
    `Findings: ${summary.criticalCount} Critical, ${summary.warningCount} Warning, ${summary.infoCount} Info (${summary.totalQualityFindings} content quality, ${summary.totalOnPageFindings} on-page SEO).`,
  ];
  if (summary.aiExecutiveSummary?.trim()) {
    parts.push(summary.aiExecutiveSummary.trim());
  } else if (summary.aiNote?.trim()) {
    parts.push(summary.aiNote.trim());
  }
  return parts.join('\n').slice(0, 3800);
}

export function exportModule3Markdown(
  projectName: string,
  state: Module3AnalysisState
): void {
  const s = state.summary;
  const lines: string[] = [
    `# Module 3: Current SEO & Content Review — ${projectName}`,
    '',
    `- **Website:** ${state.websiteUrl || 'Not set'}`,
    `- **Status:** ${state.overallStatus} (${state.completedSteps}/${state.totalSteps} steps completed)`,
    `- **Last Analyzed:** ${state.lastAnalysisIso ? new Date(state.lastAnalysisIso).toLocaleString() : 'Not analyzed yet'}`,
    '',
  ];
  if (s) {
    lines.push(
      '## 1. Content Review Summary',
      '',
      `- Pages Audited: ${s.totalPages}`,
      `- Strong Pages: ${s.strongPages}`,
      `- Needs Refresh: ${s.needsRefreshPages}`,
      `- Outdated / Thin: ${s.outdatedOrThinPages}`,
      `- Findings: ${s.criticalCount} Critical, ${s.warningCount} Warning, ${s.infoCount} Info`,
      ''
    );
    if (s.aiExecutiveSummary) {
      lines.push(s.aiExecutiveSummary, '');
    } else if (s.aiNote) {
      lines.push(`> Note: ${s.aiNote}`, '');
    }
  }
  lines.push('## 2. Website Content Inventory', '');
  if (state.inventory.length === 0) {
    lines.push('_No pages crawled yet._', '');
  } else {
    lines.push(
      '| URL | Type | Words | Status | Action | Quality Issues | On-Page Issues |',
      '| --- | --- | ---: | --- | --- | ---: | ---: |'
    );
    state.inventory.forEach((p) => {
      lines.push(
        `| ${p.url} | ${p.pageType} | ${p.wordCount} | ${p.state} | ${p.action} | ${p.qualityIssuesCount} | ${p.onPageIssuesCount} |`
      );
    });
    lines.push('');
  }

  lines.push('## 3. Content Quality Findings', '');
  if (state.qualityFindings.length === 0) {
    lines.push('_No content quality findings logged._', '');
  } else {
    state.qualityFindings.forEach((f) => {
      lines.push(
        `- **[${f.severity}] ${f.category}** — ${f.title}`,
        `  - URL: ${f.url}`,
        `  - Evidence: ${f.evidence}`,
        `  - Action: ${f.recommendedAction}`,
        `  - Source: ${f.source}`
      );
    });
    lines.push('');
  }

  lines.push('## 4. On-Page SEO Findings', '');
  if (state.onPageFindings.length === 0) {
    lines.push('_No on-page SEO findings logged._', '');
  } else {
    state.onPageFindings.forEach((f) => {
      lines.push(
        `- **[${f.severity}] ${f.element}** — ${f.title}`,
        `  - URL: ${f.url}`,
        `  - Evidence: ${f.evidence}`,
        `  - Action: ${f.recommendedAction}`
      );
    });
    lines.push('');
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `module-03-content-review-${projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportModule3Csv(
  projectName: string,
  state: Module3AnalysisState
): void {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows: string[] = [
    ['Section', 'URL', 'Category / Element', 'Severity', 'Title', 'Evidence', 'Recommended Action', 'Source']
      .map(esc)
      .join(','),
  ];
  state.qualityFindings.forEach((f) => {
    rows.push(
      ['Content Quality', f.url, f.category, f.severity, f.title, f.evidence, f.recommendedAction, f.source]
        .map(esc)
        .join(',')
    );
  });
  state.onPageFindings.forEach((f) => {
    rows.push(
      ['On-Page SEO', f.url, f.element, f.severity, f.title, f.evidence, f.recommendedAction, f.source]
        .map(esc)
        .join(',')
    );
  });
  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `module-03-findings-${projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
