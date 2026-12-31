import { SEO_MODULES } from '../config/modules';
import {
  ModuleId,
  WorkflowLogEntry,
  WorkflowRunState,
  WorkflowStepState,
  WorkflowStepStatus,
} from '../types/seo';

export const WORKFLOW_STEP_IDS: Array<'crawl' | ModuleId> = [
  'crawl',
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
  '10',
  '11',
  '12',
];

export function makeInitialWorkflowSteps(): Record<string, WorkflowStepState> {
  const now = new Date().toISOString();
  const steps: Record<string, WorkflowStepState> = {
    crawl: {
      stepId: 'crawl',
      label: 'Website Crawl & Data Extraction',
      status: 'Pending',
      task: 'Discover accessible pages and extract business info',
      summary: '',
      evidence: '',
      error: '',
      attempts: 0,
      updatedAtIso: now,
    },
  };

  SEO_MODULES.forEach((mod) => {
    steps[mod.id] = {
      stepId: mod.id,
      label: `${mod.id}. ${mod.title}`,
      status: 'Pending',
      task: mod.assistDescription,
      summary: '',
      evidence: '',
      error: '',
      attempts: 0,
      updatedAtIso: now,
    };
  });

  return steps;
}

export function makeInitialWorkflowState(
  ownerId: string,
  projectId: string
): WorkflowRunState {
  return {
    ownerId,
    projectId,
    overallStatus: 'Idle',
    currentStepId: '',
    currentTask: 'Ready to run automatic SEO workflow',
    completedCount: 0,
    totalSteps: WORKFLOW_STEP_IDS.length,
    steps: makeInitialWorkflowSteps(),
    logs: [],
    pagesCrawled: [],
  };
}

export function appendWorkflowLog(
  logs: WorkflowLogEntry[],
  stepId: string,
  level: WorkflowLogEntry['level'],
  message: string
): WorkflowLogEntry[] {
  const entry: WorkflowLogEntry = {
    id: `log_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    stepId,
    level,
    message: message.slice(0, 260),
    timestampIso: new Date().toISOString(),
  };
  return [entry, ...logs].slice(0, 50);
}

export function countFinishedSteps(steps: Record<string, WorkflowStepState>): number {
  return WORKFLOW_STEP_IDS.filter((id) => {
    const st = steps[id]?.status;
    return (
      st === 'Completed' ||
      st === 'Partially Completed' ||
      st === 'Awaiting External Access'
    );
  }).length;
}

/**
 * Determine honest workflow status for a module after real backend execution.
 * Modules relying on external paid/connected data sources (volume, backlinks, GA4/GSC)
 * must never falsely report full "Completed" when those integrations are unavailable.
 */
export function resolveHonestModuleStepStatus(
  moduleId: ModuleId,
  pagesFetchedCount: number
): {
  stepStatus: WorkflowStepStatus;
  evidenceNote: string;
} {
  if (moduleId === '12') {
    return {
      stepStatus: 'Awaiting External Access',
      evidenceNote:
        'Qualitative summary generated from real module results. Connect Google Search Console / GA4 for verified traffic, clicks, and rankings.',
    };
  }
  if (moduleId === '04') {
    return {
      stepStatus: 'Partially Completed',
      evidenceNote:
        'Seed queries, intent classifications, and clusters generated from real business data. Search volume & difficulty require a connected Keyword Planner / GSC source.',
    };
  }
  if (moduleId === '10') {
    return {
      stepStatus: 'Partially Completed',
      evidenceNote:
        'Link-building strategy and prospect categories drafted from real business context. Backlink index and domain authority require an external backlink API.',
    };
  }
  if (moduleId === '05') {
    return {
      stepStatus: 'Partially Completed',
      evidenceNote:
        'Comparison criteria and differentiation framework drafted from confirmed offerings. Live competitor URLs and rankings require external SERP data or manual entry.',
    };
  }
  if ((moduleId === '02' || moduleId === '03' || moduleId === '09') && pagesFetchedCount === 0) {
    return {
      stepStatus: 'Partially Completed',
      evidenceNote:
        'Live page crawl returned no accessible HTML. Findings are limited to the confirmed project profile.',
    };
  }
  if (pagesFetchedCount > 0) {
    return {
      stepStatus: 'Completed',
      evidenceNote: `Grounded in ${pagesFetchedCount} accessible live ${pagesFetchedCount === 1 ? 'page' : 'pages'} and prior module outputs.`,
    };
  }
  return {
    stepStatus: 'Completed',
    evidenceNote: 'Generated from confirmed central profile and saved upstream module outputs.',
  };
}
