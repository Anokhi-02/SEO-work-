import {
  ModuleEntry,
  ModuleWorkspaceData,
  Project,
  SeoModuleDefinition,
} from '../types/seo';

function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function slugifyFile(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'export';
}

export function buildModuleMarkdown(
  project: Project,
  moduleDef: SeoModuleDefinition,
  data: ModuleWorkspaceData
): string {
  const lines: string[] = [];
  lines.push(`# Module ${moduleDef.id}: ${moduleDef.title}`);
  lines.push(`**Client Project:** ${project.name}`);
  lines.push(`**Business:** ${project.businessName}`);
  lines.push(`**Website:** ${project.websiteUrl}`);
  lines.push(`**Status:** ${data.status}`);
  lines.push('');
  lines.push(`## Module Overview`);
  lines.push(moduleDef.overview);
  lines.push('');

  lines.push(`## Project Context`);
  if (project.businessCategory) lines.push(`- **Category:** ${project.businessCategory}`);
  if (project.targetLocations) lines.push(`- **Locations:** ${project.targetLocations}`);
  if (project.targetAudience) lines.push(`- **Target Audience:** ${project.targetAudience}`);
  if (project.productsServices) lines.push(`- **Products / Services:** ${project.productsServices}`);
  if (project.seoGoals) lines.push(`- **SEO Goals:** ${project.seoGoals}`);
  lines.push('');

  lines.push(`## Task Checklist`);
  moduleDef.tasks.forEach((task) => {
    const done = data.taskStates[task.id] ? 'x' : ' ';
    lines.push(`- [${done}] ${task.label}`);
  });
  lines.push('');

  lines.push(`## Inputs`);
  moduleDef.inputFields.forEach((field) => {
    const val = data.inputs[field.key]?.trim();
    lines.push(`### ${field.label}`);
    lines.push(val || '_Not entered_');
    lines.push('');
  });

  lines.push(`## ${moduleDef.tableTitle}`);
  if (data.entries.length === 0) {
    lines.push('_No entries recorded yet._');
  } else {
    const header = moduleDef.columns.map((c) => c.label).join(' | ');
    const divider = moduleDef.columns.map(() => '---').join(' | ');
    lines.push(`| ${header} |`);
    lines.push(`| ${divider} |`);
    data.entries.forEach((entry) => {
      const row = moduleDef.columns
        .map((c) => (entry[c.key] || '—').replace(/\|/g, '\\|').replace(/\n/g, ' '))
        .join(' | ');
      lines.push(`| ${row} |`);
    });
  }
  lines.push('');

  lines.push(`## Working Notes`);
  lines.push(data.workingNotes.trim() || '_No working notes recorded._');
  lines.push('');

  lines.push(`## Results Summary`);
  lines.push(data.resultsSummary.trim() || '_No summary recorded._');
  lines.push('');
  return lines.join('\n');
}

export function exportModuleMarkdown(
  project: Project,
  moduleDef: SeoModuleDefinition,
  data: ModuleWorkspaceData
) {
  const md = buildModuleMarkdown(project, moduleDef, data);
  const name = `${slugifyFile(project.name)}-module-${moduleDef.id}-${moduleDef.slug}.md`;
  downloadBlob(md, name, 'text/markdown;charset=utf-8');
}

function escapeCsvCell(value: string): string {
  const cleaned = value.replace(/\r?\n/g, ' ');
  if (cleaned.includes(',') || cleaned.includes('"')) {
    return `"${cleaned.replace(/"/g, '""')}"`;
  }
  return cleaned;
}

export function exportEntriesCsv(
  project: Project,
  moduleDef: SeoModuleDefinition,
  entries: ModuleEntry[]
) {
  const header = moduleDef.columns.map((c) => escapeCsvCell(c.label)).join(',');
  const rows = entries.map((entry) =>
    moduleDef.columns.map((c) => escapeCsvCell(entry[c.key] || '')).join(',')
  );
  const csv = [header, ...rows].join('\n');
  const name = `${slugifyFile(project.name)}-module-${moduleDef.id}-entries.csv`;
  downloadBlob(csv, name, 'text/csv;charset=utf-8');
}

export function exportModuleJson(
  project: Project,
  moduleDef: SeoModuleDefinition,
  data: ModuleWorkspaceData
) {
  const payload = {
    exportedAt: new Date().toISOString(),
    project: {
      id: project.id,
      name: project.name,
      businessName: project.businessName,
      websiteUrl: project.websiteUrl,
      businessCategory: project.businessCategory,
      targetLocations: project.targetLocations,
    },
    module: {
      id: moduleDef.id,
      title: moduleDef.title,
      phase: moduleDef.phase,
    },
    status: data.status,
    taskStates: data.taskStates,
    inputs: data.inputs,
    entries: data.entries,
    workingNotes: data.workingNotes,
    resultsSummary: data.resultsSummary,
  };
  const name = `${slugifyFile(project.name)}-module-${moduleDef.id}.json`;
  downloadBlob(JSON.stringify(payload, null, 2), name, 'application/json;charset=utf-8');
}

export function exportProjectReportMarkdown(project: Project, moduleSummaryLines: string[]) {
  const lines = [
    `# SEO Workspace Report — ${project.name}`,
    `**Business:** ${project.businessName}`,
    `**Website:** ${project.websiteUrl}`,
    `**Category:** ${project.businessCategory || '—'}`,
    `**Target Locations:** ${project.targetLocations || '—'}`,
    `**Completed Modules:** ${project.completedModulesCount} / 12`,
    `**Generated:** ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`,
    '',
    `## Shared Project Information`,
    project.description || '_No description added._',
    '',
    `**Products / Services:** ${project.productsServices || '—'}`,
    `**Target Audience:** ${project.targetAudience || '—'}`,
    `**SEO Goals:** ${project.seoGoals || '—'}`,
    '',
    `## 12-Module Progress Overview`,
    ...moduleSummaryLines,
    '',
  ];
  const name = `${slugifyFile(project.name)}-workspace-overview.md`;
  downloadBlob(lines.join('\n'), name, 'text/markdown;charset=utf-8');
}

export interface FullClientReportPayload {
  project: Project;
  moduleDocs: Partial<Record<string, ModuleWorkspaceData>>;
  totalTasksCompleted: number;
  totalTasksPending: number;
  moduleDefinitions: SeoModuleDefinition[];
}

export function buildFullClientReportMarkdown(payload: FullClientReportPayload): string {
  const { project, moduleDocs, totalTasksCompleted, totalTasksPending, moduleDefinitions } = payload;
  const lines: string[] = [];

  lines.push(`# Client SEO Report — ${project.name}`);
  lines.push(`**Business:** ${project.businessName}`);
  lines.push(`**Website:** ${project.websiteUrl}`);
  lines.push(`**Category:** ${project.businessCategory || 'Not set'}`);
  lines.push(`**Locations:** ${project.targetLocations || 'Not set'}`);
  lines.push(`**Report Generated:** ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`);
  lines.push('');

  lines.push('## 1. Overall Project Progress');
  lines.push(`- **Modules Completed:** ${project.completedModulesCount || 0} / 12`);
  lines.push(`- **Tasks Completed (Saved Modules):** ${totalTasksCompleted}`);
  lines.push(`- **Tasks Pending (Saved Modules):** ${totalTasksPending}`);
  if (project.seoGoals) lines.push(`- **Confirmed SEO Goals:** ${project.seoGoals}`);
  lines.push('');

  lines.push('## 2. Module Completion Status');
  moduleDefinitions.forEach((m) => {
    const st = project.moduleStatuses?.[m.id] || 'Not Started';
    const docData = moduleDocs[m.id];
    const entriesCount = docData?.entries?.length || 0;
    lines.push(`- **Module ${m.id}: ${m.title}** (${m.phase}) — ${st} · ${entriesCount} entries`);
  });
  lines.push('');

  const m12 = moduleDocs['12'];
  lines.push('## 3. Verified Performance Metrics');
  if (m12?.entries?.length) {
    lines.push('_Only manually verified metrics entered in Module 12 are shown below._');
    m12.entries.forEach((r) => {
      lines.push(`- **${r.metric || 'Metric'}** (${r.period || '—'} · Source: ${r.source || '—'}): Baseline ${r.baseline || '—'} → Current ${r.current || '—'}`);
    });
  } else {
    lines.push('_Unavailable: No connected analytics integration (GSC/GA4) and no verified metrics logged in Module 12 yet._');
  }
  lines.push('');

  const m04 = moduleDocs['04'];
  lines.push('## 4. Keyword Research Summary');
  if (m04 && (m04.entries.length > 0 || m04.resultsSummary)) {
    if (m04.inputs.dataSource) lines.push(`- **Data Source:** ${m04.inputs.dataSource}`);
    lines.push(`- **Logged Queries:** ${m04.entries.length}`);
    if (m04.resultsSummary) lines.push(`\n${m04.resultsSummary}`);
    m04.entries.slice(0, 10).forEach((kw) => {
      lines.push(`- ${kw.keyword || '—'} (${kw.intent || '—'} · ${kw.priority || '—'} · Vol: ${kw.volume || '—'})`);
    });
  } else {
    lines.push('_No keyword research saved in Module 04 yet._');
  }
  lines.push('');

  const m05 = moduleDocs['05'];
  lines.push('## 5. Competitor Research Summary');
  if (m05 && (m05.entries.length > 0 || m05.resultsSummary)) {
    lines.push(`- **Tracked Competitors:** ${m05.entries.length}`);
    if (m05.resultsSummary) lines.push(`\n${m05.resultsSummary}`);
    m05.entries.slice(0, 8).forEach((c) => {
      lines.push(`- **${c.name || 'Competitor'}** (${c.type || '—'}) — Strengths: ${c.strengths || '—'} | Gaps: ${c.gaps || '—'}`);
    });
  } else {
    lines.push('_No competitor research saved in Module 05 yet._');
  }
  lines.push('');

  const m07 = moduleDocs['07'];
  const m08 = moduleDocs['08'];
  lines.push('## 6. Content Strategy & Activity');
  lines.push(`- **Planned Calendar Items (Module 07):** ${m07?.entries?.length || 0}`);
  lines.push(`- **Active Briefs & Drafts (Module 08):** ${m08?.entries?.length || 0}`);
  if (m07?.resultsSummary) lines.push(`\n**Strategy Summary:** ${m07.resultsSummary}`);
  if (m08?.resultsSummary) lines.push(`\n**Creation Summary:** ${m08.resultsSummary}`);
  lines.push('');

  const m03 = moduleDocs['03'];
  const m09 = moduleDocs['09'];
  lines.push('## 7. SEO Review Findings & On-Page Status');
  lines.push(`- **Pages Reviewed (Module 03):** ${m03?.entries?.length || 0}`);
  lines.push(`- **On-Page Specs Prepared (Module 09):** ${m09?.entries?.length || 0}`);
  if (m03?.resultsSummary) lines.push(`\n**Content Review Findings:** ${m03.resultsSummary}`);
  if (m09?.resultsSummary) lines.push(`\n**On-Page Summary:** ${m09.resultsSummary}`);
  lines.push('');

  const m06 = moduleDocs['06'];
  lines.push('## 8. Important Findings & Recommendations');
  if (m12?.inputs?.executiveSummary) lines.push(`**Executive Summary:** ${m12.inputs.executiveSummary}\n`);
  if (m12?.inputs?.winsHighlights) lines.push(`**Key Wins:** ${m12.inputs.winsHighlights}\n`);
  if (m12?.inputs?.nextPriorities) lines.push(`**Next Priorities:** ${m12.inputs.nextPriorities}\n`);
  if (m06?.entries?.length) {
    lines.push('**Prioritized Opportunities (Module 06):**');
    m06.entries.slice(0, 8).forEach((op) => {
      lines.push(`- ${op.opportunity || '—'} (Impact: ${op.impact || '—'} · Effort: ${op.effort || '—'} · ${op.status || '—'})`);
    });
  } else if (!m12?.inputs?.executiveSummary && !m12?.inputs?.nextPriorities) {
    lines.push('_No opportunity recommendations or executive summary recorded yet._');
  }
  lines.push('');

  return lines.join('\n');
}

export function exportFullClientReportMarkdown(payload: FullClientReportPayload) {
  const md = buildFullClientReportMarkdown(payload);
  const name = `${slugifyFile(payload.project.name)}-client-seo-report.md`;
  downloadBlob(md, name, 'text/markdown;charset=utf-8');
}

export function exportFullClientReportJson(payload: FullClientReportPayload) {
  const data = {
    generatedAt: new Date().toISOString(),
    dataPolicy:
      'Contains only verified user-entered values and saved module records. Unavailable analytics metrics are never estimated.',
    project: {
      id: payload.project.id,
      name: payload.project.name,
      businessName: payload.project.businessName,
      websiteUrl: payload.project.websiteUrl,
      businessCategory: payload.project.businessCategory,
      targetLocations: payload.project.targetLocations,
      targetAudience: payload.project.targetAudience,
      seoGoals: payload.project.seoGoals,
      completedModulesCount: payload.project.completedModulesCount,
      moduleStatuses: payload.project.moduleStatuses,
    },
    tasksSummary: {
      completed: payload.totalTasksCompleted,
      pending: payload.totalTasksPending,
    },
    modules: payload.moduleDocs,
  };
  const name = `${slugifyFile(payload.project.name)}-client-seo-report.json`;
  downloadBlob(JSON.stringify(data, null, 2), name, 'application/json;charset=utf-8');
}
