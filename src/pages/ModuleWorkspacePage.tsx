import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  History,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  CheckSquare,
  Square,
  FileText,
  Table2,
  Code2,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  formatFirestoreDate,
  formatRelativeTime,
  generateSafeId,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  DEFAULT_MODULE_STATUSES,
  getModuleByIdOrSlug,
  SEO_MODULES,
  SEO_MODULES_BY_ID,
} from '../config/modules';
import {
  ModuleAssistPanel,
  UpstreamSummaryItem,
} from '../components/ModuleAssistPanel';
import { Module1Workspace } from '../components/Module1Workspace';
import { Module2BusinessOverview } from '../components/Module2BusinessOverview';
import { Module3ContentReview } from '../components/Module3ContentReview';
import { ModuleExecutiveOverview } from '../components/ModuleExecutiveOverview';
import {
  computeModule3CardCounts,
  makeInitialModule3State,
} from '../lib/module3Engine';
import {
  buildModuleMarkdown,
  exportEntriesCsv,
  exportModuleJson,
  exportModuleMarkdown,
} from '../lib/exportUtils';
import {
  ModuleEntry,
  ModuleSnapshot,
  ModuleStatus,
  ModuleWorkspaceData,
  ProjectProfileFieldKey,
} from '../types/seo';

const PROFILE_FIELD_LABELS: Record<ProjectProfileFieldKey, string> = {
  businessName: 'Business Name',
  websiteUrl: 'Website URL',
  businessCategory: 'Business Category',
  description: 'Business Description',
  websiteInfo: 'Website Information',
  productsServices: 'Products & Services',
  targetAudience: 'Target Audience',
  targetLocations: 'Target Locations',
  seoGoals: 'SEO Goals',
};

const SECTIONS = [
  { id: 'overview', label: '1. Overview' },
  { id: 'project-info', label: '2. Project Info' },
  { id: 'tasks', label: '3. Tasks' },
  { id: 'inputs', label: '4. Inputs' },
  { id: 'working-area', label: '5. Working Area' },
  { id: 'results', label: '6. Results' },
  { id: 'history', label: '7. History' },
  { id: 'export', label: '8. Export' },
];

function timestampToMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'object' && val !== null && 'toMillis' in val) {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (val instanceof Date) return val.getTime();
  return 0;
}

function makeEmptyModuleState(ownerId: string, projectId: string, moduleId: ModuleWorkspaceData['moduleId']): ModuleWorkspaceData {
  return {
    ownerId,
    projectId,
    moduleId,
    status: 'Not Started',
    inputs: {},
    taskStates: {},
    workingNotes: '',
    resultsSummary: '',
    entries: [],
    revisionCount: 0,
  };
}

export function ModuleWorkspacePage() {
  const { projectId, moduleSlug } = useParams<{ projectId: string; moduleSlug: string }>();
  const navigate = useNavigate();
  const {
    user,
    projects,
    loadingData,
    setActiveProjectId,
    openEditProjectModal,
    showToast,
    module3States,
    runningModule3Ids,
    loadModule3State,
  } = useWorkspace();

  const moduleDef = getModuleByIdOrSlug(moduleSlug);
  const project = projects.find((p) => p.id === projectId);

  const [moduleData, setModuleData] = useState<ModuleWorkspaceData | null>(null);
  const [hasExistingDoc, setHasExistingDoc] = useState(false);
  const [loadingModule, setLoadingModule] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [projectInfoOpen, setProjectInfoOpen] = useState(false);

  // Snapshots / history
  const [snapshots, setSnapshots] = useState<ModuleSnapshot[]>([]);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [viewingSnapshot, setViewingSnapshot] = useState<ModuleSnapshot | null>(null);

  // Read-only upstream workflow summaries from the same client project
  const [upstreamContext, setUpstreamContext] = useState<UpstreamSummaryItem[]>([]);

  // Executive overview toggle — all 12 modules open cleanly into their summary view
  const [showDetails, setShowDetails] = useState(false);
  // Module 03 switches cleanly between the 4-section audit workspace and the editable AI workspace
  const [m03View, setM03View] = useState<'none' | 'audit' | 'editable'>('none');
  const [loadingModule3, setLoadingModule3] = useState(false);

  useEffect(() => {
    setShowDetails(false);
    setM03View('none');
  }, [projectId, moduleDef?.id]);

  // Load saved Module 3 audit state immediately so dashboard cards & 0/4 persist across refreshes
  useEffect(() => {
    if (!user || !projectId || moduleDef?.id !== '03') return;
    let active = true;
    setLoadingModule3(true);
    loadModule3State(projectId)
      .catch(() => {
        // Handled cleanly inside context
      })
      .finally(() => {
        if (active) setLoadingModule3(false);
      });
    return () => {
      active = false;
    };
  }, [user, projectId, moduleDef?.id, loadModule3State]);

  // Refresh editable workspace data when switching to Open Editable Workspace & AI Assistant in Module 03
  useEffect(() => {
    if (!user || !projectId || moduleDef?.id !== '03' || m03View !== 'editable') return;
    let active = true;
    getDoc(doc(db, 'projects', projectId, 'modules', '03'))
      .then((snap) => {
        if (!active || !snap.exists()) return;
        const d = snap.data() as ModuleWorkspaceData;
        setModuleData({
          ownerId: d.ownerId,
          projectId: d.projectId,
          moduleId: d.moduleId,
          status: d.status || 'Not Started',
          inputs: d.inputs || {},
          taskStates: d.taskStates || {},
          workingNotes: d.workingNotes || '',
          resultsSummary: d.resultsSummary || '',
          entries: Array.isArray(d.entries) ? d.entries : [],
          revisionCount: typeof d.revisionCount === 'number' ? d.revisionCount : 0,
          createdAt: d.createdAt,
          updatedAt: d.updatedAt,
        });
        setHasExistingDoc(true);
      })
      .catch(() => {
        // Non-blocking refresh
      });
    return () => {
      active = false;
    };
  }, [user, projectId, moduleDef?.id, m03View]);

  useEffect(() => {
    if (projectId && project) {
      setActiveProjectId(projectId);
    }
  }, [projectId, project, setActiveProjectId]);

  // Load independent module state + snapshots listener
  useEffect(() => {
    if (!user || !projectId || !moduleDef) return;
    let active = true;
    setLoadingModule(true);
    setIsDirty(false);
    setViewingSnapshot(null);

    const modRef = doc(db, 'projects', projectId, 'modules', moduleDef.id);

    const fetchModule = async () => {
      try {
        const snap = await getDoc(modRef);
        if (!active) return;
        if (snap.exists()) {
          const d = snap.data() as ModuleWorkspaceData;
          setModuleData({
            ownerId: d.ownerId,
            projectId: d.projectId,
            moduleId: d.moduleId,
            status: d.status || 'Not Started',
            inputs: d.inputs || {},
            taskStates: d.taskStates || {},
            workingNotes: d.workingNotes || '',
            resultsSummary: d.resultsSummary || '',
            entries: Array.isArray(d.entries) ? d.entries : [],
            revisionCount: typeof d.revisionCount === 'number' ? d.revisionCount : 0,
            createdAt: d.createdAt,
            updatedAt: d.updatedAt,
          });
          setHasExistingDoc(true);
        } else {
          setModuleData(makeEmptyModuleState(user.uid, projectId, moduleDef.id));
          setHasExistingDoc(false);
        }
      } catch (error) {
        if (!active) return;
        handleFirestoreError(error, OperationType.GET, `projects/${projectId}/modules/${moduleDef.id}`);
      } finally {
        if (active) setLoadingModule(false);
      }
    };

    fetchModule();

    // Load compact read-only summaries from upstream modules for workflow handoff
    if (moduleDef.upstreamModules.length > 0) {
      Promise.all(
        moduleDef.upstreamModules.map(async (upId): Promise<UpstreamSummaryItem | null> => {
          const upDef = SEO_MODULES_BY_ID[upId];
          if (!upDef) return null;
          try {
            const upSnap = await getDoc(doc(db, 'projects', projectId, 'modules', upId));
            if (!upSnap.exists()) return null;
            const ud = upSnap.data() as ModuleWorkspaceData;
            const rawEntries = Array.isArray(ud.entries) ? ud.entries : [];
            const sampleEntries = rawEntries
              .slice(0, 3)
              .map((row) =>
                upDef.columns
                  .map((c) => row[c.key])
                  .filter(Boolean)
                  .slice(0, 3)
                  .join(' · ')
              )
              .filter(Boolean)
              .map((s) => (s.length > 180 ? `${s.slice(0, 180)}…` : s));
            return {
              moduleId: upId,
              title: upDef.title,
              status: ud.status || 'Not Started',
              resultsSummary: (ud.resultsSummary || '').slice(0, 600),
              entryCount: rawEntries.length,
              sampleEntries,
            };
          } catch {
            return null;
          }
        })
      ).then((items) => {
        if (!active) return;
        setUpstreamContext(items.filter((item): item is UpstreamSummaryItem => item !== null));
      });
    } else {
      setUpstreamContext([]);
    }

    const snapQuery = query(
      collection(db, 'projects', projectId, 'modules', moduleDef.id, 'snapshots'),
      where('ownerId', '==', user.uid),
      limit(25)
    );
    const unsubSnaps = onSnapshot(
      snapQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ModuleSnapshot, 'id'>),
        }));
        list.sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
        setSnapshots(list);
      },
      (error) => {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `projects/${projectId}/modules/${moduleDef.id}/snapshots`
        );
      }
    );

    return () => {
      active = false;
      unsubSnaps();
    };
  }, [user, projectId, moduleDef?.id]);

  const moduleIndex = useMemo(
    () => (moduleDef ? SEO_MODULES.findIndex((m) => m.id === moduleDef.id) : -1),
    [moduleDef]
  );
  const prevModule = moduleIndex > 0 ? SEO_MODULES[moduleIndex - 1] : null;
  const nextModule =
    moduleIndex >= 0 && moduleIndex < SEO_MODULES.length - 1
      ? SEO_MODULES[moduleIndex + 1]
      : null;

  if (loadingData || loadingModule) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 w-72 bg-slate-200/70 rounded-lg" />
        <div className="h-32 bg-white border border-slate-200 rounded-xl" />
        <div className="h-80 bg-white border border-slate-200 rounded-xl" />
      </div>
    );
  }

  if (!moduleDef) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10">
        <h1 className="font-display text-lg font-semibold text-slate-900 mb-2">
          Module not found
        </h1>
        <p className="text-sm text-slate-600 mb-5">
          Please choose one of the 12 SEO modules from the directory.
        </p>
        <Link to="/modules" className="text-sm font-medium text-[#0F5C5C] hover:underline">
          View all 12 SEO Modules
        </Link>
      </div>
    );
  }

  if (!project || !moduleData || !user) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10">
        <h1 className="font-display text-lg font-semibold text-slate-900 mb-2">
          Project not found
        </h1>
        <p className="text-sm text-slate-600 mb-5">
          Select an active client project before opening Module {moduleDef.id}.
        </p>
        <Link to="/projects" className="text-sm font-medium text-[#0F5C5C] hover:underline">
          Go to Projects
        </Link>
      </div>
    );
  }

  const completedTasksCount = moduleDef.tasks.filter(
    (t) => moduleData.taskStates[t.id]
  ).length;

  const updateField = (key: string, value: string) => {
    setModuleData((prev) =>
      prev ? { ...prev, inputs: { ...prev.inputs, [key]: value } } : prev
    );
    setIsDirty(true);
  };

  const toggleTask = (taskId: string) => {
    setModuleData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        taskStates: {
          ...prev.taskStates,
          [taskId]: !prev.taskStates[taskId],
        },
      };
    });
    setIsDirty(true);
  };

  const addEntry = () => {
    if (moduleData.entries.length >= 40) {
      showToast('Maximum of 40 structured entries per module reached', 'error');
      return;
    }
    const newRow: ModuleEntry = { id: generateSafeId('row') };
    moduleDef.columns.forEach((col) => {
      newRow[col.key] = col.type === 'select' && col.options?.length ? col.options[0] : '';
    });
    setModuleData((prev) =>
      prev ? { ...prev, entries: [...prev.entries, newRow] } : prev
    );
    setIsDirty(true);
  };

  const updateEntry = (rowId: string, colKey: string, value: string) => {
    setModuleData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        entries: prev.entries.map((row) =>
          row.id === rowId ? { ...row, [colKey]: value } : row
        ),
      };
    });
    setIsDirty(true);
  };

  const deleteEntry = (rowId: string) => {
    setModuleData((prev) =>
      prev
        ? { ...prev, entries: prev.entries.filter((row) => row.id !== rowId) }
        : prev
    );
    setIsDirty(true);
  };

  // Review-before-apply handlers for the AI Work Assistant (never auto-save)
  const handleApplySuggestedInputs = (suggested: Record<string, string>) => {
    const validKeys = new Set(moduleDef.inputFields.map((f) => f.key));
    let appliedCount = 0;
    setModuleData((prev) => {
      if (!prev) return prev;
      const nextInputs = { ...prev.inputs };
      Object.entries(suggested).forEach(([k, v]) => {
        if (validKeys.has(k) && typeof v === 'string' && v.trim()) {
          const fieldDef = moduleDef.inputFields.find((f) => f.key === k);
          nextInputs[k] = v.slice(0, fieldDef?.maxLength || 1500);
          appliedCount += 1;
        }
      });
      return { ...prev, inputs: nextInputs };
    });
    if (appliedCount > 0) {
      setIsDirty(true);
      showToast(
        `Applied ${appliedCount} draft input ${appliedCount === 1 ? 'field' : 'fields'} — review and click Save Work`,
        'success'
      );
    }
  };

  const handleAppendSuggestedEntries = (rows: ModuleEntry[]) => {
    const remaining = Math.max(0, 40 - moduleData.entries.length);
    if (remaining === 0) {
      showToast('Maximum of 40 structured entries per module reached', 'error');
      return;
    }
    const toAppend = rows.slice(0, remaining).map((row) => {
      const cleaned: ModuleEntry = { id: generateSafeId('row') };
      moduleDef.columns.forEach((col) => {
        cleaned[col.key] = String(row[col.key] || '').slice(0, 300);
      });
      return cleaned;
    });
    if (toAppend.length === 0) return;
    setModuleData((prev) =>
      prev ? { ...prev, entries: [...prev.entries, ...toAppend] } : prev
    );
    setIsDirty(true);
    showToast(
      `Appended ${toAppend.length} draft ${toAppend.length === 1 ? 'row' : 'rows'} — review and click Save Work`,
      'success'
    );
  };

  const handleApplySuggestedWorkingNotes = (notes: string) => {
    const trimmed = notes.trim();
    if (!trimmed) return;
    setModuleData((prev) => {
      if (!prev) return prev;
      const combined = prev.workingNotes.trim()
        ? `${prev.workingNotes.trim()}\n\n${trimmed}`
        : trimmed;
      return { ...prev, workingNotes: combined.slice(0, 8000) };
    });
    setIsDirty(true);
    showToast('Appended draft notes — review and click Save Work', 'success');
  };

  const handleApplySuggestedResultsSummary = (summary: string) => {
    const trimmed = summary.trim();
    if (!trimmed) return;
    setModuleData((prev) =>
      prev ? { ...prev, resultsSummary: trimmed.slice(0, 4000) } : prev
    );
    setIsDirty(true);
    showToast('Applied draft results summary — review and click Save Work', 'success');
  };

  const handleSave = async () => {
    if (!moduleData || !user || !project) return;
    setSaving(true);
    const modRef = doc(db, 'projects', project.id, 'modules', moduleDef.id);
    const nextRevision = (moduleData.revisionCount || 0) + 1;
    const nextStatuses = {
      ...DEFAULT_MODULE_STATUSES,
      ...project.moduleStatuses,
      [moduleDef.id]: moduleData.status,
    };
    const completedCount = Object.values(nextStatuses).filter(
      (s) => s === 'Completed'
    ).length;

    // Trim sanitized payload to guarantee blueprint constraints
    const cleanInputs: Record<string, string> = {};
    moduleDef.inputFields.forEach((f) => {
      cleanInputs[f.key] = (moduleData.inputs[f.key] || '').slice(0, f.maxLength || 1500);
    });
    const cleanTasks: Record<string, boolean> = {};
    moduleDef.tasks.forEach((t) => {
      cleanTasks[t.id] = Boolean(moduleData.taskStates[t.id]);
    });
    const cleanEntries = moduleData.entries.slice(0, 40).map((row) => {
      const cleaned: ModuleEntry = { id: row.id || generateSafeId('row') };
      moduleDef.columns.forEach((c) => {
        cleaned[c.key] = String(row[c.key] || '').slice(0, 300);
      });
      return cleaned;
    });

    try {
      const batch = writeBatch(db);
      if (hasExistingDoc) {
        batch.update(modRef, {
          status: moduleData.status,
          inputs: cleanInputs,
          taskStates: cleanTasks,
          workingNotes: moduleData.workingNotes.slice(0, 8000),
          resultsSummary: moduleData.resultsSummary.slice(0, 4000),
          entries: cleanEntries,
          revisionCount: nextRevision,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(modRef, {
          ownerId: user.uid,
          projectId: project.id,
          moduleId: moduleDef.id,
          status: moduleData.status,
          inputs: cleanInputs,
          taskStates: cleanTasks,
          workingNotes: moduleData.workingNotes.slice(0, 8000),
          resultsSummary: moduleData.resultsSummary.slice(0, 4000),
          entries: cleanEntries,
          revisionCount: nextRevision,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      batch.update(doc(db, 'projects', project.id), {
        moduleStatuses: nextStatuses,
        completedModulesCount: completedCount,
        lastOpenedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'activities', generateSafeId('act')), {
        ownerId: user.uid,
        projectId: project.id,
        projectName: project.name.slice(0, 120),
        moduleId: moduleDef.id,
        moduleName: moduleDef.title.slice(0, 80),
        action: `Saved Module ${moduleDef.id} (${moduleData.status})`,
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      setHasExistingDoc(true);
      setIsDirty(false);
      setModuleData((prev) =>
        prev
          ? {
              ...prev,
              inputs: cleanInputs,
              taskStates: cleanTasks,
              entries: cleanEntries,
              revisionCount: nextRevision,
              updatedAt: new Date(),
            }
          : prev
      );
      showToast(`Saved Module ${moduleDef.id}: ${moduleDef.title}`, 'success');
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `projects/${project.id}/modules/${moduleDef.id}`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleQuickSaveModuleInputs = async (patch: Record<string, string>) => {
    if (!moduleData || !user || !project) return;
    const validKeys = new Set(moduleDef.inputFields.map((f) => f.key));
    const mergedInputs: Record<string, string> = {};
    moduleDef.inputFields.forEach((f) => {
      const nextRaw =
        validKeys.has(f.key) && Object.prototype.hasOwnProperty.call(patch, f.key)
          ? patch[f.key]
          : moduleData.inputs[f.key] || '';
      mergedInputs[f.key] = String(nextRaw || '').slice(0, f.maxLength || 1500);
    });

    const modRef = doc(db, 'projects', project.id, 'modules', moduleDef.id);
    const nextRevision = (moduleData.revisionCount || 0) + 1;

    try {
      const batch = writeBatch(db);
      if (hasExistingDoc) {
        batch.update(modRef, {
          inputs: mergedInputs,
          revisionCount: nextRevision,
          updatedAt: serverTimestamp(),
        });
      } else {
        const cleanTasks: Record<string, boolean> = {};
        moduleDef.tasks.forEach((t) => {
          cleanTasks[t.id] = Boolean(moduleData.taskStates[t.id]);
        });
        const cleanEntries = moduleData.entries.slice(0, 40).map((row) => {
          const cleaned: ModuleEntry = { id: row.id || generateSafeId('row') };
          moduleDef.columns.forEach((c) => {
            cleaned[c.key] = String(row[c.key] || '').slice(0, 300);
          });
          return cleaned;
        });
        batch.set(modRef, {
          ownerId: user.uid,
          projectId: project.id,
          moduleId: moduleDef.id,
          status: moduleData.status,
          inputs: mergedInputs,
          taskStates: cleanTasks,
          workingNotes: moduleData.workingNotes.slice(0, 8000),
          resultsSummary: moduleData.resultsSummary.slice(0, 4000),
          entries: cleanEntries,
          revisionCount: nextRevision,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setHasExistingDoc(true);
      setModuleData((prev) =>
        prev
          ? {
              ...prev,
              inputs: mergedInputs,
              revisionCount: nextRevision,
              updatedAt: new Date(),
            }
          : prev
      );
      showToast('Requirement verification updated', 'success');
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `projects/${project.id}/modules/${moduleDef.id}`
      );
    }
  };

  const handleSaveSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = snapshotLabel.trim() || `Revision ${(snapshots.length || 0) + 1}`;
    setSavingSnapshot(true);
    const snapId = generateSafeId('snap');

    const cleanInputs: Record<string, string> = {};
    moduleDef.inputFields.forEach((f) => {
      cleanInputs[f.key] = (moduleData.inputs[f.key] || '').slice(0, f.maxLength || 1500);
    });
    const cleanTasks: Record<string, boolean> = {};
    moduleDef.tasks.forEach((t) => {
      cleanTasks[t.id] = Boolean(moduleData.taskStates[t.id]);
    });
    const cleanEntries = moduleData.entries.slice(0, 40).map((row) => {
      const cleaned: ModuleEntry = { id: row.id || generateSafeId('row') };
      moduleDef.columns.forEach((c) => {
        cleaned[c.key] = String(row[c.key] || '').slice(0, 300);
      });
      return cleaned;
    });

    try {
      await setDoc(
        doc(db, 'projects', project.id, 'modules', moduleDef.id, 'snapshots', snapId),
        {
          ownerId: user.uid,
          projectId: project.id,
          moduleId: moduleDef.id,
          label: label.slice(0, 140),
          status: moduleData.status,
          inputs: cleanInputs,
          taskStates: cleanTasks,
          workingNotes: moduleData.workingNotes.slice(0, 8000),
          resultsSummary: moduleData.resultsSummary.slice(0, 4000),
          entries: cleanEntries,
          createdAt: serverTimestamp(),
        }
      );
      setSnapshotLabel('');
      showToast(`Saved snapshot "${label}"`, 'success');
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.CREATE,
        `projects/${project.id}/modules/${moduleDef.id}/snapshots/${snapId}`
      );
    } finally {
      setSavingSnapshot(false);
    }
  };

  const handleRestoreSnapshot = (snap: ModuleSnapshot) => {
    setModuleData((prev) =>
      prev
        ? {
            ...prev,
            status: snap.status,
            inputs: { ...snap.inputs },
            taskStates: { ...snap.taskStates },
            workingNotes: snap.workingNotes,
            resultsSummary: snap.resultsSummary,
            entries: snap.entries.map((r) => ({ ...r })),
          }
        : prev
    );
    setViewingSnapshot(null);
    setIsDirty(true);
    showToast(`Restored "${snap.label}" to draft — click Save Work to persist`, 'neutral');
  };

  const handleDeleteSnapshot = async (snapId: string) => {
    try {
      await deleteDoc(
        doc(db, 'projects', project.id, 'modules', moduleDef.id, 'snapshots', snapId)
      );
      if (viewingSnapshot?.id === snapId) setViewingSnapshot(null);
      showToast('Snapshot removed', 'neutral');
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `projects/${project.id}/modules/${moduleDef.id}/snapshots/${snapId}`
      );
    }
  };

  const handleCopyMarkdown = async () => {
    const md = buildModuleMarkdown(project, moduleDef, moduleData);
    try {
      await navigator.clipboard.writeText(md);
      showToast('Copied formatted Markdown summary to clipboard', 'success');
    } catch {
      showToast('Could not access clipboard in this browser context', 'error');
    }
  };

  // Module 09 snippet preview values
  const previewTitle = moduleData.inputs.titleTag?.trim() || `${moduleDef.title} | ${project.businessName}`;
  const previewUrl = moduleData.inputs.targetUrl?.trim() || project.websiteUrl;
  const previewMeta =
    moduleData.inputs.metaDescription?.trim() ||
    'Enter a concise meta description above to preview how this page snippet may appear in search results.';
  const titleLen = (moduleData.inputs.titleTag || '').length;
  const metaLen = (moduleData.inputs.metaDescription || '').length;

  const isModule01 = moduleDef.id === '01';
  const isModule02 = moduleDef.id === '02';
  const isModule03 = moduleDef.id === '03';
  const showFullWorkspace = isModule03 ? m03View === 'editable' : showDetails;

  const liveM03State = isModule03
    ? module3States[project.id] || makeInitialModule3State(user.uid, project.id, project.websiteUrl)
    : null;
  const liveM03Counts = liveM03State ? computeModule3CardCounts(liveM03State.inventory) : null;
  const isM03Running = isModule03 && runningModule3Ids.includes(project.id);

  const openM03Section = (target: 'audit' | 'editable') => {
    setM03View((prev) => {
      const next = prev === target ? 'none' : target;
      if (next !== 'none') {
        window.setTimeout(() => {
          const el = document.getElementById(
            next === 'audit' ? 'module3-workspace' : 'module3-editable-workspace'
          );
          el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
      }
      return next;
    });
  };

  return (
    <div className="space-y-6">
      {/* Dedicated Automated 4-Section Workspace for Module 01 */}
      {isModule01 ? (
        <Module1Workspace
          project={project}
          nextModuleSlug={nextModule?.slug || null}
        />
      ) : isModule02 ? (
        <Module2BusinessOverview
          project={project}
          nextModuleSlug={nextModule?.slug || null}
          nextModuleTitle={nextModule?.shortTitle || null}
        />
      ) : (
        <ModuleExecutiveOverview
          project={project}
          moduleDef={moduleDef}
          moduleData={moduleData}
          detailsExpanded={isModule03 ? m03View === 'audit' : showDetails}
          onToggleDetails={() => {
            if (isModule03) {
              openM03Section('audit');
            } else {
              setShowDetails((v) => !v);
            }
          }}
          onOpenEditProfile={() => openEditProjectModal(project)}
          onOpenEditableWorkspace={
            isModule03 ? () => openM03Section('editable') : undefined
          }
          onExportMarkdown={() => {
            exportModuleMarkdown(project, moduleDef, moduleData);
            showToast('Downloaded Markdown report', 'success');
          }}
          nextModuleSlug={nextModule?.slug || null}
          nextModuleTitle={nextModule?.shortTitle || null}
          m03Live={
            liveM03State && liveM03Counts
              ? {
                  progressPercent: liveM03State.progressPercent,
                  completedSteps: liveM03State.completedSteps,
                  totalSteps: liveM03State.totalSteps,
                  overallStatus: liveM03State.overallStatus,
                  lastAnalysisIso: liveM03State.lastAnalysisIso,
                  outdatedOrThin: liveM03Counts.outdatedOrThin,
                  needsRefresh: liveM03Counts.needsRefresh,
                  strongPages: liveM03Counts.strongPages,
                  totalPages: liveM03Counts.total,
                  summaryLine:
                    liveM03State.overallStatus !== 'Idle'
                      ? liveM03State.currentTaskLabel
                      : '',
                }
              : undefined
          }
        />
      )}

      {/* Dedicated 4-Section Functional Workspace for Module 03 */}
      {isModule03 && m03View === 'audit' && liveM03State && (
        <Module3ContentReview
          project={project}
          state={liveM03State}
          isRunning={isM03Running}
          loadingInitial={loadingModule3}
          onOpenEditProfile={() => openEditProjectModal(project)}
          onOpenEditableWorkspace={() => openM03Section('editable')}
        />
      )}

      {/* Full editable 8-section workspace (Modules 04–12 via View Details, Module 03 via Open Editable Workspace & AI Assistant) */}
      {!isModule01 && !isModule02 && showFullWorkspace && (
        <div id={isModule03 ? 'module3-editable-workspace' : undefined} className="space-y-6 scroll-mt-16">
          {/* Top sticky module header */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1.5">
              <Link
                to={`/projects/${project.id}`}
                className="hover:text-slate-900 inline-flex items-center gap-1"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>{project.name}</span>
              </Link>
              <span aria-hidden="true">/</span>
              <span className="font-mono tabular-nums">Module {moduleDef.id}</span>
              <span aria-hidden="true">·</span>
              <span>{moduleDef.phase}</span>
              {moduleData.updatedAt ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Last saved {formatRelativeTime(moduleData.updatedAt)}</span>
                </>
              ) : null}
            </div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
              {moduleDef.id}. {moduleDef.title}
            </h1>
            {isModule03 && (
              <button
                type="button"
                onClick={() => openM03Section('audit')}
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#4F46E5] hover:text-[#4338CA] hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to 4-Section Audit</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <select
              aria-label="Module status"
              value={moduleData.status}
              onChange={(e) => {
                setModuleData({
                  ...moduleData,
                  status: e.target.value as ModuleStatus,
                });
                setIsDirty(true);
              }}
              className={`px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white ${
                moduleData.status === 'Completed'
                  ? 'text-emerald-700'
                  : moduleData.status === 'In Progress'
                  ? 'text-amber-700'
                  : 'text-slate-700'
              }`}
            >
              <option value="Not Started">Not Started</option>
              <option value="In Progress">In Progress</option>
              <option value="Completed">Completed</option>
            </select>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0F5C5C] rounded-lg hover:bg-[#0B4848] disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {saving ? 'Saving...' : isDirty ? 'Save Work *' : 'Save Work'}
              </span>
            </button>
          </div>
        </div>

        {/* Quiet 8-section jump bar */}
        <nav
          aria-label="Module sections"
          className="mt-5 pt-4 border-t border-slate-100 flex items-center gap-4 overflow-x-auto text-xs font-medium text-slate-500"
        >
          {SECTIONS.map((s) => (
            <a
              key={s.id}
              href={`#section-${s.id}`}
              className="hover:text-[#0F5C5C] transition-colors whitespace-nowrap shrink-0"
            >
              {s.label}
            </a>
          ))}
        </nav>
      </div>

      {/* SECTION 1: Module Overview */}
      <section
        id="section-overview"
        className="scroll-mt-20 bg-white border border-slate-200 rounded-xl p-6"
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="font-display text-base font-semibold text-slate-900">
            1. Module Overview
          </h2>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            Rev {moduleData.revisionCount || 0}
          </span>
        </div>
        <p className="text-sm text-slate-700 leading-relaxed max-w-3xl mb-4">
          {moduleDef.overview}
        </p>
        <div className="grid md:grid-cols-2 gap-6 pt-4 border-t border-slate-100 text-sm">
          <div>
            <p className="text-xs font-medium text-slate-500 mb-1.5">Primary Deliverable</p>
            <p className="text-slate-800">{moduleDef.deliverableSummary}</p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 mb-1.5">Scope Guidelines</p>
            <ul className="space-y-1 text-xs text-slate-600">
              {moduleDef.scopeNotes.map((note, idx) => (
                <li key={idx} className="leading-relaxed">
                  — {note}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* SECTION 2: Relevant Central Project Profile Fields */}
      <section
        id="section-project-info"
        className="scroll-mt-20 bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-6 py-4 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setProjectInfoOpen((v) => !v)}
            className="flex items-center gap-2 text-left min-w-0"
          >
            <h2 className="font-display text-base font-semibold text-slate-900">
              2. Project Information
            </h2>
            <span className="text-xs text-slate-500 hidden sm:inline">
              · {moduleDef.relevantProjectFields.length} relevant fields from central profile
            </span>
            {projectInfoOpen ? (
              <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            )}
          </button>

          <button
            type="button"
            onClick={() => openEditProjectModal(project)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F5C5C] hover:underline whitespace-nowrap shrink-0"
          >
            <Pencil className="w-3 h-3" />
            Edit Central Profile
          </button>
        </div>

        {/* Compact strip showing only the key fields relevant to this module */}
        <div className="px-6 pb-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 border-t border-slate-100 pt-3">
          {moduleDef.relevantProjectFields.slice(0, 4).map((key) => {
            const rawValue = (key === 'websiteInfo' ? project.websiteInfo : project[key]) || '';
            if (!rawValue) return null;
            if (key === 'websiteUrl') {
              return (
                <a
                  key={key}
                  href={rawValue}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[#0F5C5C] hover:underline"
                >
                  {rawValue.replace(/^https?:\/\//, '')}
                  <ExternalLink className="w-3 h-3" />
                </a>
              );
            }
            const truncated = rawValue.length > 72 ? `${rawValue.slice(0, 72)}…` : rawValue;
            return (
              <span key={key}>
                <strong className="font-medium text-slate-800">{PROFILE_FIELD_LABELS[key]}:</strong>{' '}
                {truncated}
              </span>
            );
          })}
        </div>

        {projectInfoOpen && (
          <dl className="px-6 py-5 border-t border-slate-100 bg-slate-50/50 grid sm:grid-cols-2 gap-x-8 gap-y-4 text-xs">
            {moduleDef.relevantProjectFields.map((key) => {
              const rawValue = (key === 'websiteInfo' ? project.websiteInfo : project[key]) || '';
              return (
                <div
                  key={key}
                  className={
                    key === 'description' ||
                    key === 'websiteInfo' ||
                    key === 'productsServices' ||
                    key === 'seoGoals'
                      ? 'sm:col-span-2'
                      : ''
                  }
                >
                  <dt className="font-medium text-slate-500 mb-1">
                    {PROFILE_FIELD_LABELS[key]}
                  </dt>
                  <dd className="text-slate-700 leading-relaxed whitespace-pre-line">
                    {key === 'websiteUrl' && rawValue ? (
                      <a
                        href={rawValue}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono text-[#0F5C5C] hover:underline inline-flex items-center gap-1"
                      >
                        {rawValue}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      rawValue || 'Not set in central project profile'
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}

        {/* Connected Upstream Module Context (read-only) */}
        {moduleDef.upstreamModules.length > 0 && (
          <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/30">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <p className="text-xs font-medium text-slate-700">
                Connected Upstream Context (Read-Only Reference)
              </p>
              <span className="text-[11px] text-slate-500">
                Pulled from saved modules in this project
              </span>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {moduleDef.upstreamModules.map((upId) => {
                const upDef = SEO_MODULES_BY_ID[upId];
                if (!upDef) return null;
                const saved = upstreamContext.find((item) => item.moduleId === upId);
                const statusText = saved?.status || project.moduleStatuses?.[upId] || 'Not Started';
                return (
                  <div
                    key={upId}
                    className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <Link
                          to={`/projects/${project.id}/modules/${upDef.slug}`}
                          className="font-medium text-slate-900 hover:text-[#0F5C5C] truncate"
                        >
                          <span className="font-mono text-slate-400 mr-1.5">{upId}</span>
                          {upDef.shortTitle}
                        </Link>
                        <span
                          className={`shrink-0 text-[11px] font-medium ${
                            statusText === 'Completed'
                              ? 'text-emerald-700'
                              : statusText === 'In Progress'
                              ? 'text-amber-700'
                              : 'text-slate-400'
                          }`}
                        >
                          {statusText}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">
                        {saved?.resultsSummary
                          ? saved.resultsSummary
                          : saved && saved.entryCount > 0
                          ? `${saved.entryCount} saved ${upDef.entryLabel.toLowerCase()} ${saved.entryCount === 1 ? 'record' : 'records'} ready for reference.`
                          : 'No saved findings yet — open module to add research.'}
                      </p>
                    </div>
                    <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-slate-100">
                      <span className="font-mono text-slate-400 tabular-nums">
                        {saved ? `${saved.entryCount} entries` : '0 entries'}
                      </span>
                      <Link
                        to={`/projects/${project.id}/modules/${upDef.slug}`}
                        className="text-[#0F5C5C] hover:underline font-medium"
                      >
                        Open M{upId}
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* AI Work Assistant (Review-before-apply) */}
      <ModuleAssistPanel
        project={project}
        moduleDef={moduleDef}
        currentInputs={moduleData.inputs}
        existingEntriesCount={moduleData.entries.length}
        upstreamContext={upstreamContext}
        onApplyInputs={handleApplySuggestedInputs}
        onAppendEntries={handleAppendSuggestedEntries}
        onApplyWorkingNotes={handleApplySuggestedWorkingNotes}
        onApplyResultsSummary={handleApplySuggestedResultsSummary}
      />

      {/* SECTION 3: Task Workspace */}
      <section
        id="section-tasks"
        className="scroll-mt-20 bg-white border border-slate-200 rounded-xl p-6"
      >
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              3. Task Workspace
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Core workflow steps for {moduleDef.title}.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-600 shrink-0">
            {completedTasksCount} / {moduleDef.tasks.length} tasks done
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {moduleDef.tasks.map((task) => {
            const checked = Boolean(moduleData.taskStates[task.id]);
            return (
              <button
                key={task.id}
                type="button"
                onClick={() => toggleTask(task.id)}
                className="w-full py-3 flex items-start gap-3 text-left hover:bg-slate-50/70 -mx-2 px-2 rounded-lg transition-colors"
              >
                {checked ? (
                  <CheckSquare className="w-4 h-4 text-[#0F5C5C] mt-0.5 shrink-0" />
                ) : (
                  <Square className="w-4 h-4 text-slate-300 mt-0.5 shrink-0" />
                )}
                <div>
                  <p
                    className={`text-sm font-medium ${
                      checked ? 'text-slate-400 line-through' : 'text-slate-900'
                    }`}
                  >
                    {task.label}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">{task.description}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* SECTION 4: Module-Specific Input Section */}
      <section
        id="section-inputs"
        className="scroll-mt-20 bg-white border border-slate-200 rounded-xl p-6"
      >
        <div className="mb-5">
          <h2 className="font-display text-base font-semibold text-slate-900">
            4. Input Section
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Structured inputs tailored specifically to {moduleDef.title}.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-5">
          {moduleDef.inputFields.map((field) => {
            const val = moduleData.inputs[field.key] || '';
            const isWide = field.type === 'textarea';
            return (
              <div key={field.key} className={isWide ? 'md:col-span-2' : ''}>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor={`input-${field.key}`}
                    className="block text-xs font-medium text-slate-700"
                  >
                    {field.label}
                  </label>
                  {moduleDef.id === '09' && field.key === 'titleTag' && (
                    <span
                      className={`text-[11px] font-mono tabular-nums ${
                        titleLen > 60 ? 'text-amber-700' : 'text-slate-400'
                      }`}
                    >
                      {titleLen} / 60 chars
                    </span>
                  )}
                  {moduleDef.id === '09' && field.key === 'metaDescription' && (
                    <span
                      className={`text-[11px] font-mono tabular-nums ${
                        metaLen > 160 ? 'text-amber-700' : 'text-slate-400'
                      }`}
                    >
                      {metaLen} / 160 chars
                    </span>
                  )}
                  {moduleDef.id === '09' && field.key === 'targetUrl' && !val && project.websiteUrl && (
                    <button
                      type="button"
                      onClick={() => updateField('targetUrl', project.websiteUrl)}
                      className="text-[11px] font-medium text-[#0F5C5C] hover:underline whitespace-nowrap"
                    >
                      Use project URL
                    </button>
                  )}
                  {moduleDef.id === '11' && field.key === 'napName' && !val && project.businessName && (
                    <button
                      type="button"
                      onClick={() => updateField('napName', project.businessName)}
                      className="text-[11px] font-medium text-[#0F5C5C] hover:underline whitespace-nowrap"
                    >
                      Use business name
                    </button>
                  )}
                  {moduleDef.id === '11' && field.key === 'serviceAreas' && !val && project.targetLocations && (
                    <button
                      type="button"
                      onClick={() => updateField('serviceAreas', project.targetLocations)}
                      className="text-[11px] font-medium text-[#0F5C5C] hover:underline whitespace-nowrap"
                    >
                      Use target locations
                    </button>
                  )}
                </div>

                {field.type === 'textarea' ? (
                  <textarea
                    id={`input-${field.key}`}
                    rows={3}
                    maxLength={field.maxLength || 1200}
                    value={val}
                    onChange={(e) => updateField(field.key, e.target.value)}
                    placeholder={field.placeholder}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-[#0F5C5C] resize-y"
                  />
                ) : field.type === 'select' ? (
                  <select
                    id={`input-${field.key}`}
                    value={val}
                    onChange={(e) => updateField(field.key, e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0F5C5C]"
                  >
                    <option value="">{field.placeholder}</option>
                    {field.options?.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={`input-${field.key}`}
                    type={field.type === 'url' ? 'text' : 'text'}
                    maxLength={field.maxLength || 300}
                    value={val}
                    onChange={(e) => updateField(field.key, e.target.value)}
                    placeholder={field.placeholder}
                    className={`w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-[#0F5C5C] ${
                      field.type === 'url' ? 'font-mono text-xs py-2.5' : ''
                    }`}
                  />
                )}
                {field.helper && (
                  <p className="text-[11px] text-slate-500 mt-1">{field.helper}</p>
                )}
              </div>
            );
          })}
        </div>

        {/* Dedicated live snippet preview exclusively inside Module 09 (On-Page SEO) */}
        {moduleDef.id === '09' && (
          <div className="mt-6 pt-5 border-t border-slate-100">
            <p className="text-xs font-medium text-slate-500 mb-3">
              Live Search Snippet Preview (Visual Approximation)
            </p>
            <div className="max-w-2xl bg-slate-50 border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-600 font-mono truncate mb-1">
                {previewUrl}
              </p>
              <p className="text-lg font-medium text-[#1a0dab] leading-snug line-clamp-2">
                {previewTitle}
              </p>
              <p className="text-sm text-slate-600 leading-relaxed mt-1 line-clamp-3">
                {previewMeta}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* SECTION 5: Research / Working Area */}
      <section
        id="section-working-area"
        className="scroll-mt-20 bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              5. Research & Working Area — {moduleDef.tableTitle}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {moduleDef.tableDescription}
            </p>
          </div>
          <button
            type="button"
            onClick={addEntry}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F5C5C] bg-[#EFF6F6] rounded-lg hover:bg-[#E0F0F0] transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            Add {moduleDef.entryLabel}
          </button>
        </div>

        {/* Structured editable table */}
        <div className="overflow-x-auto">
          {moduleData.entries.length === 0 ? (
            <div className="px-6 py-8 text-center border-b border-slate-100">
              <p className="text-sm text-slate-600 mb-3">
                No {moduleDef.entryLabel.toLowerCase()} records added yet.
              </p>
              <button
                type="button"
                onClick={addEntry}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Add First {moduleDef.entryLabel}
              </button>
            </div>
          ) : (
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  {moduleDef.columns.map((col) => (
                    <th key={col.key} className="px-3 py-2.5">
                      {col.label}
                    </th>
                  ))}
                  <th className="px-3 py-2.5 w-10 text-right">
                    <span className="sr-only">Delete</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {moduleData.entries.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/50">
                    {moduleDef.columns.map((col) => (
                      <td key={col.key} className="px-2 py-2 align-top">
                        {col.type === 'select' ? (
                          <select
                            aria-label={col.label}
                            value={row[col.key] || ''}
                            onChange={(e) => updateEntry(row.id, col.key, e.target.value)}
                            className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:border-[#0F5C5C]"
                          >
                            <option value="">—</option>
                            {col.options?.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            maxLength={300}
                            aria-label={col.label}
                            value={row[col.key] || ''}
                            onChange={(e) => updateEntry(row.id, col.key, e.target.value)}
                            placeholder={col.placeholder}
                            className={`w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:border-[#0F5C5C] ${
                              col.mono ? 'font-mono tabular-nums' : ''
                            }`}
                          />
                        )}
                      </td>
                    ))}
                    <td className="px-2 py-2 text-right align-top">
                      <button
                        type="button"
                        onClick={() => deleteEntry(row.id)}
                        className="p-1.5 text-slate-400 hover:text-red-700 rounded-md"
                        aria-label={`Remove ${moduleDef.entryLabel}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Dedicated Working Notes / Draft Copy area */}
        <div className="p-6">
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="working-notes" className="text-xs font-medium text-slate-700">
              {moduleDef.id === '08' ? 'Draft Copy & Working Area' : 'Research & Working Notes'}
            </label>
            <span className="text-[11px] font-mono tabular-nums text-slate-400">
              {moduleData.workingNotes.length} / 8000
            </span>
          </div>
          <textarea
            id="working-notes"
            rows={moduleDef.id === '08' ? 8 : 5}
            maxLength={8000}
            value={moduleData.workingNotes}
            onChange={(e) => {
              setModuleData({ ...moduleData, workingNotes: e.target.value });
              setIsDirty(true);
            }}
            placeholder={moduleDef.workingNotesPlaceholder}
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-[#0F5C5C] resize-y leading-relaxed"
          />
        </div>

        {/* Bonus module completion matrix inside Module 12 */}
        {moduleDef.id === '12' && (
          <div className="px-6 pb-6 border-t border-slate-100 pt-5">
            <h3 className="text-xs font-semibold text-slate-700 mb-3">
              Project Completion Across All 12 Modules
            </h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 text-xs">
              {SEO_MODULES.map((m) => {
                const st = project.moduleStatuses?.[m.id] || 'Not Started';
                return (
                  <div
                    key={m.id}
                    className="flex items-center justify-between py-1.5 border-b border-slate-100"
                  >
                    <Link
                      to={`/projects/${project.id}/modules/${m.slug}`}
                      className="text-slate-700 hover:text-[#0F5C5C] truncate mr-2"
                    >
                      <span className="font-mono text-slate-400 mr-1.5">{m.id}</span>
                      {m.shortTitle}
                    </Link>
                    <span
                      className={`shrink-0 font-medium ${
                        st === 'Completed'
                          ? 'text-emerald-700'
                          : st === 'In Progress'
                          ? 'text-amber-700'
                          : 'text-slate-400'
                      }`}
                    >
                      {st}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* SECTION 6: Results */}
      <section
        id="section-results"
        className="scroll-mt-20 bg-white border border-slate-200 rounded-xl p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              6. Results
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Summarize finalized findings and deliverables strictly for Module {moduleDef.id}.
            </p>
          </div>
          <div className="text-xs text-slate-500 flex items-center gap-2 tabular-nums">
            <span>{completedTasksCount}/{moduleDef.tasks.length} tasks</span>
            <span aria-hidden="true">·</span>
            <span>{moduleData.entries.length} entries</span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-slate-800">{moduleData.status}</span>
          </div>
        </div>

        <label htmlFor="results-summary" className="block text-xs font-medium text-slate-700 mb-1.5">
          Finalized Results Summary
        </label>
        <textarea
          id="results-summary"
          rows={4}
          maxLength={4000}
          value={moduleData.resultsSummary}
          onChange={(e) => {
            setModuleData({ ...moduleData, resultsSummary: e.target.value });
            setIsDirty(true);
          }}
          placeholder={moduleDef.resultsPlaceholder}
          className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-[#0F5C5C] resize-y leading-relaxed"
        />

        <div className="mt-4 flex items-center justify-end">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0F5C5C] rounded-lg hover:bg-[#0B4848] disabled:opacity-60 transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save Module Results'}</span>
          </button>
        </div>
      </section>

      {/* SECTION 7: Saved Work / History */}
      <section
        id="section-history"
        className="scroll-mt-20 bg-white border border-slate-200 rounded-xl p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <History className="w-4 h-4 text-slate-500" />
              <span>7. Saved Work & History</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Save named snapshots of this module so previous revisions can be revisited or restored anytime.
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveSnapshot} className="flex flex-col sm:flex-row gap-2.5 mb-5">
          <input
            type="text"
            maxLength={140}
            value={snapshotLabel}
            onChange={(e) => setSnapshotLabel(e.target.value)}
            placeholder="Snapshot label (e.g. Initial Client Review v1)"
            className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-[#0F5C5C]"
          />
          <button
            type="submit"
            disabled={savingSnapshot}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {savingSnapshot ? 'Saving...' : 'Save Snapshot'}
          </button>
        </form>

        {snapshots.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 border-t border-slate-100">
            No saved snapshots yet for Module {moduleDef.id}. Save a snapshot to preserve a milestone revision.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {snapshots.map((snap) => (
              <div
                key={snap.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{snap.label}</p>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {snap.status} · {snap.entries?.length || 0} entries · {formatFirestoreDate(snap.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setViewingSnapshot(viewingSnapshot?.id === snap.id ? null : snap)
                    }
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200"
                  >
                    {viewingSnapshot?.id === snap.id ? 'Hide' : 'View'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRestoreSnapshot(snap)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0F5C5C] bg-[#EFF6F6] rounded-md hover:bg-[#E0F0F0]"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Restore
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteSnapshot(snap.id)}
                    className="p-1 text-slate-400 hover:text-red-700"
                    aria-label={`Delete snapshot ${snap.label}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {viewingSnapshot && (
          <div className="mt-4 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs">
            <p className="font-semibold text-slate-900">
              Snapshot Preview: {viewingSnapshot.label}
            </p>
            <p className="text-slate-600">
              <strong>Results Summary:</strong> {viewingSnapshot.resultsSummary || '—'}
            </p>
            <p className="text-slate-600 whitespace-pre-wrap">
              <strong>Working Notes:</strong> {viewingSnapshot.workingNotes || '—'}
            </p>
          </div>
        )}
      </section>

      {/* SECTION 8: Export or Download Results */}
      <section
        id="section-export"
        className="scroll-mt-20 bg-white border border-slate-200 rounded-xl p-6"
      >
        <div className="mb-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            8. Export or Download Results
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Download this module’s deliverable independently for client review, spreadsheets, or archival.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => {
              exportModuleMarkdown(project, moduleDef, moduleData);
              showToast('Downloaded Markdown report', 'success');
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
          >
            <FileText className="w-3.5 h-3.5 text-[#0F5C5C]" />
            Download Markdown (.md)
          </button>

          <button
            type="button"
            onClick={() => {
              exportEntriesCsv(project, moduleDef, moduleData.entries);
              showToast('Downloaded table entries CSV', 'success');
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
          >
            <Table2 className="w-3.5 h-3.5 text-[#0F5C5C]" />
            Download Table CSV (.csv)
          </button>

          <button
            type="button"
            onClick={() => {
              exportModuleJson(project, moduleDef, moduleData);
              showToast('Downloaded JSON data export', 'success');
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
          >
            <Code2 className="w-3.5 h-3.5 text-[#0F5C5C]" />
            Download JSON (.json)
          </button>

          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#0F5C5C] bg-[#EFF6F6] rounded-lg hover:bg-[#E0F0F0] transition-colors"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy Summary
          </button>
        </div>
      </section>

      {/* Previous / Next Module Navigation */}
      <div className="pt-2 pb-4 flex items-center justify-between gap-4 border-t border-slate-200">
        {prevModule ? (
          <button
            type="button"
            onClick={() => navigate(`/projects/${project.id}/modules/${prevModule.slug}`)}
            className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 hover:text-[#0F5C5C] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>
              <span className="font-mono text-slate-400 mr-1">{prevModule.id}</span>
              {prevModule.title}
            </span>
          </button>
        ) : (
          <span />
        )}

        {nextModule ? (
          <button
            type="button"
            onClick={() => navigate(`/projects/${project.id}/modules/${nextModule.slug}`)}
            className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 hover:text-[#0F5C5C] transition-colors text-right"
          >
            <span>
              <span className="font-mono text-slate-400 mr-1">{nextModule.id}</span>
              {nextModule.title}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        ) : (
          <Link
            to="/reports"
            className="inline-flex items-center gap-2 text-xs font-medium text-[#0F5C5C] hover:underline"
          >
            <span>Go to Reports</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        )}
      </div>
        </div>
      )}
    </div>
  );
}
