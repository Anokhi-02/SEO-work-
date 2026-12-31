import { jsPDF } from 'jspdf';
import {
  Module1AnalysisState,
  Module1FinalReport,
  Module1StepId,
  Module1StepState,
  Project,
} from '../types/seo';

export const MODULE1_STEPS_META: Array<{
  stepId: Module1StepId;
  order: number;
  label: string;
  description: string;
}> = [
  {
    stepId: 'crawl',
    order: 1,
    label: 'Crawling website pages',
    description: 'Check robots.txt, fetch homepage, and discover unique internal pages',
  },
  {
    stepId: 'extract_business',
    order: 2,
    label: 'Extracting business information',
    description: 'Identify brand name, industry, business model, offerings, location, and key pages',
  },
  {
    stepId: 'analyze_objectives',
    order: 3,
    label: 'Analyzing business objectives',
    description: 'Infer website purpose, growth objectives, and conversion opportunities',
  },
  {
    stepId: 'analyze_audience',
    order: 4,
    label: 'Researching target audience',
    description: 'Identify evidence-backed customer segments, locations, and search intent signals',
  },
  {
    stepId: 'generate_goals',
    order: 5,
    label: 'Generating SEO goals',
    description: 'Recommend tailored primary/secondary SEO goals, priorities, and proposed metrics',
  },
  {
    stepId: 'build_report',
    order: 6,
    label: 'Preparing final report',
    description: 'Compile complete Client & Goal Understanding report with sources and limitations',
  },
];

export const MODULE1_STEP_IDS: Module1StepId[] = MODULE1_STEPS_META.map((s) => s.stepId);

export function makeInitialModule1Steps(): Record<Module1StepId, Module1StepState> {
  const now = new Date().toISOString();
  const out = {} as Record<Module1StepId, Module1StepState>;
  MODULE1_STEPS_META.forEach((meta) => {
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

export function makeInitialModule1State(
  ownerId: string,
  projectId: string,
  websiteUrl: string
): Module1AnalysisState {
  return {
    ownerId,
    projectId,
    websiteUrl,
    overallStatus: 'Idle',
    currentStepId: '',
    currentTaskLabel: 'Ready to analyze website',
    progressPercent: 0,
    lastUpdatedIso: new Date().toISOString(),
    clientBriefText: '',
    clientBriefFileName: '',
    robotsInfo: null,
    duplicatePagesSkipped: 0,
    crawlWarnings: [],
    crawledPages: [],
    steps: makeInitialModule1Steps(),
    businessOverview: null,
    businessNeeds: null,
    targetAudience: null,
    seoGoals: null,
    finalReport: null,
  };
}

export function computeModule1Progress(steps: Record<Module1StepId, Module1StepState>): {
  completed: number;
  failed: number;
  pending: number;
  percent: number;
} {
  let completed = 0;
  let failed = 0;
  let pending = 0;
  MODULE1_STEP_IDS.forEach((id) => {
    const st = steps[id]?.status;
    if (st === 'Completed' || st === 'Partially Completed' || st === 'Awaiting External Data') {
      completed += 1;
    } else if (st === 'Failed') {
      failed += 1;
    } else {
      pending += 1;
    }
  });
  const percent = Math.round((completed / MODULE1_STEP_IDS.length) * 100);
  return { completed, failed, pending, percent };
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'meridian-seo-report'
  );
}

export function exportModule1ReportPdf(
  project: Project,
  state: Module1AnalysisState,
  reportOverride?: Module1FinalReport
) {
  const report = reportOverride || state.finalReport;
  if (!report) return;

  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let y = 52;

  const ensureSpace = (needed = 40) => {
    if (y + needed > pageHeight - 48) {
      pdf.addPage();
      y = 48;
    }
  };

  const writeHeading = (text: string) => {
    ensureSpace(34);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.setTextColor(21, 27, 51);
    pdf.text(text, margin, y);
    y += 5;
    pdf.setDrawColor(220, 226, 250);
    pdf.line(margin, y, pageWidth - margin, y);
    y += 14;
  };

  const writeParagraph = (text: string, fontSize = 9.5, color: [number, number, number] = [51, 65, 85]) => {
    if (!text) return;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(fontSize);
    pdf.setTextColor(color[0], color[1], color[2]);
    const lines = pdf.splitTextToSize(text, maxWidth) as string[];
    lines.forEach((line) => {
      ensureSpace(16);
      pdf.text(line, margin, y);
      y += 13;
    });
    y += 4;
  };

  const writeBullet = (label: string, body: string) => {
    ensureSpace(22);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.setTextColor(21, 27, 51);
    const full = label ? `${label}: ${body}` : `• ${body}`;
    const lines = pdf.splitTextToSize(full, maxWidth - 10) as string[];
    lines.forEach((line, idx) => {
      ensureSpace(15);
      pdf.setFont('helvetica', idx === 0 && label ? 'bold' : 'normal');
      pdf.text(idx === 0 && !label ? line : `  ${line}`, margin + (idx === 0 ? 0 : 4), y);
      y += 13;
    });
    y += 2;
  };

  // Header Banner
  pdf.setFillColor(21, 27, 51);
  pdf.rect(0, 0, pageWidth, 88, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(17);
  pdf.text('Client & Goal Understanding Report', margin, 38);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.setTextColor(200, 210, 255);
  pdf.text(`${project.name}  |  ${report.websiteUrl}`, margin, 58);
  pdf.text(
    `Generated: ${new Date(report.generatedAtIso).toLocaleString()}  |  Meridian SEO — Module 01`,
    margin,
    73
  );
  y = 112;

  // Executive Summary
  writeHeading('Executive Summary');
  writeParagraph(report.executiveSummary);

  // 1. Business Overview
  writeHeading('1. Business Overview');
  if (state.businessOverview && !reportOverride) {
    const bo = state.businessOverview;
    writeBullet('Business Name', `${bo.businessName.value} (${bo.businessName.provenance})`);
    writeBullet('Industry / Category', `${bo.industry.value} · ${bo.businessCategory.value}`);
    writeBullet('Business Model', `${bo.businessModel.value} — ${bo.businessModel.evidence}`);
    writeBullet('Website Purpose', bo.websitePurpose.value);
    writeBullet('Location', bo.location.value);
    if (bo.productsServices.length > 0) {
      writeBullet(
        'Products & Services',
        bo.productsServices.slice(0, 8).map((p) => p.name).join(', ')
      );
    }
  } else {
    writeParagraph(report.businessOverviewSummary);
  }

  // 2. Business Needs & Objectives
  writeHeading('2. Business Needs & Objectives');
  writeParagraph(report.businessNeedsSummary);
  if (state.businessNeeds && !reportOverride) {
    state.businessNeeds.potentialObjectives.slice(0, 5).forEach((o) => {
      writeBullet(`${o.title} (${o.provenance})`, `${o.description} — Why: ${o.whyIdentified}`);
    });
  }

  // 3. Target Audience Analysis
  writeHeading('3. Target Audience Analysis');
  writeParagraph(report.targetAudienceSummary);
  if (state.targetAudience && !reportOverride) {
    state.targetAudience.segments.slice(0, 5).forEach((s) => {
      writeBullet(`${s.name} [${s.type} · ${s.provenance}]`, `${s.description} (Evidence: ${s.evidence})`);
    });
    if (state.targetAudience.omittedDemographicsNote) {
      writeParagraph(`Limitation: ${state.targetAudience.omittedDemographicsNote}`, 8.5, [100, 116, 139]);
    }
  }

  // 4. Primary SEO Goal
  writeHeading('4. Primary SEO Goal');
  if (report.primaryGoal) {
    const pg = report.primaryGoal;
    writeBullet(`${pg.title} [${pg.priority} · ${pg.status}]`, pg.reasoning);
    writeBullet('Evidence', pg.evidence);
    if (pg.proposedMetrics?.length) {
      writeBullet('Proposed Success Metrics (Not Current Performance)', pg.proposedMetrics.join(', '));
    }
  } else {
    writeParagraph('No primary SEO goal generated yet.');
  }

  // 5 & 6. Secondary SEO Goals & Priorities
  writeHeading('5. Secondary SEO Goals & Priorities');
  if (report.secondaryGoals.length > 0) {
    report.secondaryGoals.forEach((g, idx) => {
      writeBullet(
        `${idx + 1}. ${g.title} [${g.priority} · ${g.status}]`,
        `${g.reasoning} | Metrics (proposed): ${(g.proposedMetrics || []).join(', ')}`
      );
    });
  } else {
    writeParagraph('No secondary SEO goals generated yet.');
  }

  // 7. Data Honesty Notice
  writeHeading('6. Measurement Indicators & External Data Notice');
  writeParagraph(report.externalDataNotice, 9, [146, 64, 14]);

  // 8. Key Business Insights
  writeHeading('7. Key Business Insights');
  report.keyInsights.forEach((ins) => writeBullet('', ins));

  // 9. Missing Information & Limitations
  writeHeading('8. Missing Information & Limitations');
  if (report.missingInformation.length > 0) {
    report.missingInformation.forEach((m) => writeBullet('', m));
  } else {
    writeParagraph('No major limitations recorded.');
  }

  // 10. Source URLs & Evidence
  writeHeading('9. Source URLs & Evidence');
  if (report.sourceUrls.length > 0) {
    report.sourceUrls.forEach((s) => writeBullet(s.pageType, `${s.title} — ${s.url}`));
  } else {
    writeParagraph('No live pages crawled.');
  }

  const filename = `${slugify(project.name)}-module1-client-goal-report.pdf`;
  pdf.save(filename);
}

export function exportModule1ReportMarkdown(
  project: Project,
  state: Module1AnalysisState,
  reportOverride?: Module1FinalReport
) {
  const report = reportOverride || state.finalReport;
  if (!report) return;
  const lines: string[] = [
    `# Module 01: Client & Goal Understanding Report — ${project.name}`,
    `**Website:** ${report.websiteUrl}`,
    `**Business Name:** ${report.businessName}`,
    `**Generated:** ${new Date(report.generatedAtIso).toISOString()}`,
    '',
    '## Executive Summary',
    report.executiveSummary,
    '',
    '## 1. Business Overview',
    report.businessOverviewSummary,
    '',
    '## 2. Business Needs & Objectives',
    report.businessNeedsSummary,
    '',
    '## 3. Target Audience Analysis',
    report.targetAudienceSummary,
    '',
    '## 4. Primary SEO Goal',
    report.primaryGoal
      ? `**${report.primaryGoal.title}** (${report.primaryGoal.priority} · ${report.primaryGoal.status})\n- Reasoning: ${report.primaryGoal.reasoning}\n- Evidence: ${report.primaryGoal.evidence}\n- Proposed Metrics: ${(report.primaryGoal.proposedMetrics || []).join(', ')}`
      : '_Not generated yet._',
    '',
    '## 5. Secondary SEO Goals',
    ...(report.secondaryGoals.length
      ? report.secondaryGoals.map(
          (g, i) =>
            `${i + 1}. **${g.title}** (${g.priority} · ${g.status}) — ${g.reasoning} | Proposed metrics: ${(g.proposedMetrics || []).join(', ')}`
        )
      : ['_None generated yet._']),
    '',
    '## 6. External Data Notice',
    report.externalDataNotice,
    '',
    '## 7. Key Business Insights',
    ...report.keyInsights.map((i) => `- ${i}`),
    '',
    '## 8. Missing Information & Limitations',
    ...report.missingInformation.map((m) => `- ${m}`),
    '',
    '## 9. Source URLs',
    ...report.sourceUrls.map((s) => `- **${s.pageType}**: [${s.title}](${s.url})`),
    '',
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slugify(project.name)}-module1-client-goal-report.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
