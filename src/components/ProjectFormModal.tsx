import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X,
  Globe,
  ArrowRight,
  ArrowLeft,
  Check,
  AlertCircle,
  Loader2,
  SkipForward,
  Info,
  Play,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { auth } from '../lib/firebase';
import {
  ProjectFormData,
  ProjectStatus,
  WebsiteAnalysisResponse,
} from '../types/seo';

const INITIAL_FORM: ProjectFormData = {
  name: '',
  websiteUrl: '',
  businessName: '',
  description: '',
  websiteInfo: '',
  productsServices: '',
  targetAudience: '',
  targetLocations: '',
  businessCategory: '',
  seoGoals: '',
  status: 'Active',
};

type CreationStep = 'url' | 'analyzing' | 'review';

export function ProjectFormModal() {
  const {
    projectModalOpen,
    editingProject,
    closeProjectModal,
    createProject,
    updateProject,
    runModule1Workflow,
    profile,
    user,
  } = useWorkspace();
  const navigate = useNavigate();

  const [step, setStep] = useState<CreationStep>('url');
  const [form, setForm] = useState<ProjectFormData>(INITIAL_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Website analysis metadata & explicit confirmation state
  const [analysis, setAnalysis] = useState<WebsiteAnalysisResponse | null>(null);
  const [usedManualFallback, setUsedManualFallback] = useState(false);
  const [skippedFields, setSkippedFields] = useState<Record<string, boolean>>({});
  const [suggestedAudience, setSuggestedAudience] = useState('');
  const [suggestedGoals, setSuggestedGoals] = useState('');
  const [audienceConfirmed, setAudienceConfirmed] = useState(false);
  const [goalsConfirmed, setGoalsConfirmed] = useState(false);

  useEffect(() => {
    if (!projectModalOpen) return;
    setError(null);
    setAnalysis(null);
    setUsedManualFallback(false);
    setSkippedFields({});
    setSuggestedAudience('');
    setSuggestedGoals('');
    setAudienceConfirmed(false);
    setGoalsConfirmed(false);

    if (editingProject) {
      setStep('review');
      setForm({
        name: editingProject.name,
        websiteUrl: editingProject.websiteUrl,
        businessName: editingProject.businessName,
        description: editingProject.description,
        websiteInfo: editingProject.websiteInfo || '',
        productsServices: editingProject.productsServices,
        targetAudience: editingProject.targetAudience,
        targetLocations: editingProject.targetLocations,
        businessCategory: editingProject.businessCategory,
        seoGoals: editingProject.seoGoals,
        status: editingProject.status,
      });
      setAudienceConfirmed(true);
      setGoalsConfirmed(true);
    } else {
      setStep('url');
      setForm({
        ...INITIAL_FORM,
        targetLocations: profile?.defaultLocation || '',
      });
    }
  }, [projectModalOpen, editingProject, profile?.defaultLocation]);

  if (!projectModalOpen) return null;

  const normalizeUrl = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  };

  const handleAnalyzeWebsite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Project name is required.');
      return;
    }
    const cleanUrl = normalizeUrl(form.websiteUrl);
    if (!cleanUrl) {
      setError('Website URL is required.');
      return;
    }

    setError(null);
    setStep('analyzing');
    setUsedManualFallback(false);

    try {
      const idToken = await auth.currentUser?.getIdToken();
      const resp = await fetch('/api/analyze-website', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          projectName: form.name.trim(),
          websiteUrl: cleanUrl,
        }),
      });

      const data = (await resp.json()) as WebsiteAnalysisResponse;

      if (!resp.ok || data.analysisStatus === 'failed') {
        setAnalysis(data);
        setUsedManualFallback(true);
        setForm((prev) => ({
          ...prev,
          websiteUrl: data.normalizedUrl || cleanUrl,
          businessName: prev.businessName || prev.name.trim(),
        }));
        setStep('review');
        return;
      }

      setAnalysis(data);
      const ext = data.extracted;
      const sug = data.suggestions;

      setForm((prev) => ({
        ...prev,
        websiteUrl: data.normalizedUrl || cleanUrl,
        businessName: ext?.businessName || prev.name.trim(),
        businessCategory: ext?.businessCategory || '',
        description: ext?.businessDescription || '',
        websiteInfo: ext?.websiteInfo || '',
        productsServices: ext?.productsServices || '',
        targetLocations: ext?.availableLocations || prev.targetLocations || '',
        // Never silently save unverified AI suggestions without user confirmation
        targetAudience: '',
        seoGoals: '',
      }));

      setSuggestedAudience(sug?.targetAudience || '');
      setSuggestedGoals(sug?.seoGoals || '');
      setAudienceConfirmed(false);
      setGoalsConfirmed(false);
      setStep('review');
    } catch {
      setAnalysis({
        analysisStatus: 'failed',
        error:
          'Website analysis could not be reached right now. You can continue entering project details manually.',
      });
      setUsedManualFallback(true);
      setForm((prev) => ({
        ...prev,
        websiteUrl: cleanUrl,
        businessName: prev.businessName || prev.name.trim(),
      }));
      setStep('review');
    }
  };

  const handleSkipAnalysis = () => {
    const cleanUrl = normalizeUrl(form.websiteUrl);
    if (!form.name.trim()) {
      setError('Please enter a project name first.');
      return;
    }
    if (!cleanUrl) {
      setError('Please enter a website URL first.');
      return;
    }
    setError(null);
    setUsedManualFallback(true);
    setAnalysis(null);
    setForm((prev) => ({
      ...prev,
      websiteUrl: cleanUrl,
      businessName: prev.businessName || prev.name.trim(),
    }));
    setStep('review');
  };

  const handleQuickStartAutoWorkflow = async () => {
    if (!form.name.trim()) {
      setError('Project name is required.');
      return;
    }
    const cleanUrl = normalizeUrl(form.websiteUrl);
    if (!cleanUrl) {
      setError('Website URL is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload: ProjectFormData = {
        ...INITIAL_FORM,
        name: form.name.trim(),
        websiteUrl: cleanUrl,
        businessName: form.name.trim(),
        targetLocations: profile?.defaultLocation || '',
        status: 'Active',
      };
      const newProjectId = await createProject(payload);
      closeProjectModal();
      navigate(`/projects/${newProjectId}/modules/client-goal-understanding`);
      void runModule1Workflow(newProjectId, {
        onlyIncomplete: false,
        initialProject: {
          id: newProjectId,
          ownerId: user?.uid || '',
          ...payload,
          moduleStatuses: {
            '01': 'Not Started',
            '02': 'Not Started',
            '03': 'Not Started',
            '04': 'Not Started',
            '05': 'Not Started',
            '06': 'Not Started',
            '07': 'Not Started',
            '08': 'Not Started',
            '09': 'Not Started',
            '10': 'Not Started',
            '11': 'Not Started',
            '12': 'Not Started',
          },
          completedModulesCount: 0,
        },
      });
    } catch {
      setError('Could not create project and start workflow. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const toggleSkipField = (fieldKey: keyof ProjectFormData) => {
    setSkippedFields((prev) => {
      const next = !prev[fieldKey];
      if (next) {
        setForm((f) => ({ ...f, [fieldKey]: '' }));
      }
      return { ...prev, [fieldKey]: next };
    });
  };

  const applySuggestion = (field: 'targetAudience' | 'seoGoals') => {
    if (field === 'targetAudience' && suggestedAudience) {
      setForm((prev) => ({ ...prev, targetAudience: suggestedAudience }));
      setAudienceConfirmed(true);
      setSkippedFields((prev) => ({ ...prev, targetAudience: false }));
    } else if (field === 'seoGoals' && suggestedGoals) {
      setForm((prev) => ({ ...prev, seoGoals: suggestedGoals }));
      setGoalsConfirmed(true);
      setSkippedFields((prev) => ({ ...prev, seoGoals: false }));
    }
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Project name is required.');
      return;
    }
    const cleanUrl = normalizeUrl(form.websiteUrl);
    if (!cleanUrl) {
      setError('Website URL is required.');
      return;
    }

    const finalBusinessName = form.businessName.trim() || form.name.trim();

    setSaving(true);
    setError(null);
    try {
      const payload: ProjectFormData = {
        ...form,
        websiteUrl: cleanUrl,
        businessName: finalBusinessName,
        businessCategory: skippedFields.businessCategory ? '' : form.businessCategory,
        description: skippedFields.description ? '' : form.description,
        websiteInfo: skippedFields.websiteInfo ? '' : form.websiteInfo,
        productsServices: skippedFields.productsServices ? '' : form.productsServices,
        targetLocations: skippedFields.targetLocations ? '' : form.targetLocations,
        targetAudience: skippedFields.targetAudience ? '' : form.targetAudience,
        seoGoals: skippedFields.seoGoals ? '' : form.seoGoals,
      };

      if (editingProject) {
        await updateProject(editingProject.id, payload);
      } else {
        const newProjectId = await createProject(payload);
        navigate(`/projects/${newProjectId}/modules/client-goal-understanding`);
        void runModule1Workflow(newProjectId, {
          onlyIncomplete: false,
          initialProject: {
            id: newProjectId,
            ownerId: user?.uid || '',
            ...payload,
            moduleStatuses: {
              '01': 'Not Started',
              '02': 'Not Started',
              '03': 'Not Started',
              '04': 'Not Started',
              '05': 'Not Started',
              '06': 'Not Started',
              '07': 'Not Started',
              '08': 'Not Started',
              '09': 'Not Started',
              '10': 'Not Started',
              '11': 'Not Started',
              '12': 'Not Started',
            },
            completedModulesCount: 0,
          },
        });
      }
      closeProjectModal();
    } catch {
      setError('Could not save this project. Please verify your inputs and try again.');
    } finally {
      setSaving(false);
    }
  };

  const isFieldExtracted = (key: string) => {
    if (!analysis?.extracted) return false;
    const map: Record<string, string | undefined> = {
      businessName: analysis.extracted.businessName,
      businessCategory: analysis.extracted.businessCategory,
      description: analysis.extracted.businessDescription,
      websiteInfo: analysis.extracted.websiteInfo,
      productsServices: analysis.extracted.productsServices,
      targetLocations: analysis.extracted.availableLocations,
    };
    return Boolean(map[key]?.trim());
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="project-modal-title" className="font-display text-lg font-semibold text-slate-900">
              {editingProject
                ? 'Edit Central Project Profile'
                : step === 'url'
                ? 'New Client Project'
                : step === 'analyzing'
                ? 'Analyzing Website'
                : 'Review & Confirm Project Profile'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {editingProject
                ? 'Updates apply automatically across all 12 SEO modules.'
                : step === 'url'
                ? 'Enter a project name and website URL to pre-fill the central project profile.'
                : step === 'analyzing'
                ? 'Reading accessible website pages to gather factual business information.'
                : 'Confirm, edit, add, or skip fields before creating the centralized project.'}
            </p>
          </div>
          <button
            type="button"
            onClick={closeProjectModal}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* STEP 1: Minimal URL-First Entry */}
        {!editingProject && step === 'url' && (
          <form onSubmit={handleAnalyzeWebsite} className="p-6 space-y-5 flex-1 overflow-y-auto">
            {error && (
              <div className="px-4 py-2.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label htmlFor="new-proj-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Project Name <span className="text-red-600">*</span>
              </label>
              <input
                id="new-proj-name"
                type="text"
                required
                autoFocus
                maxLength={120}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Harborview Dental Group"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-[#0F5C5C]"
              />
            </div>

            <div>
              <label htmlFor="new-proj-url" className="block text-xs font-medium text-slate-700 mb-1.5">
                Website URL <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <Globe className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="new-proj-url"
                  type="text"
                  required
                  maxLength={300}
                  value={form.websiteUrl}
                  onChange={(e) => setForm({ ...form, websiteUrl: e.target.value })}
                  placeholder="https://clientdomain.com"
                  className="w-full pl-9 pr-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-[#0F5C5C]"
                />
              </div>
              <p className="text-xs text-slate-500 mt-1.5">
                Accessible pages (homepage, about, services, contact) will be reviewed to extract business details and suggest starting audience and SEO goals for your confirmation.
              </p>
            </div>

            <div className="pt-4 border-t border-slate-100 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleSkipAnalysis}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors text-left"
              >
                Skip analysis and enter manually
              </button>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={closeProjectModal}
                  disabled={saving}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
                >
                  <span>Review First</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleQuickStartAutoWorkflow}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#4F46E5] to-[#6366F1] rounded-lg hover:from-[#4338CA] hover:to-[#4F46E5] disabled:opacity-60 transition-all whitespace-nowrap"
                >
                  {saving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Starting...</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Start Auto Workflow</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* STEP 2: Analyzing Progress */}
        {!editingProject && step === 'analyzing' && (
          <div className="p-10 text-center space-y-4">
            <div className="w-11 h-11 rounded-full bg-[#EFF6F6] text-[#0F5C5C] flex items-center justify-center mx-auto">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Analyzing {normalizeUrl(form.websiteUrl).replace(/^https?:\/\//, '')}
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
                Reading accessible pages, extracting business facts, and preparing audience and SEO goal suggestions for your review.
              </p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => {
                  setUsedManualFallback(true);
                  setStep('review');
                }}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 underline"
              >
                Cancel analysis and enter manually
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Editable Review & Confirmation (also used for Editing existing project) */}
        {(editingProject || step === 'review') && (
          <>
            <form
              id="project-review-form"
              onSubmit={handleSaveProject}
              className="overflow-y-auto px-6 py-5 space-y-5 flex-1"
            >
              {error && (
                <div className="px-4 py-2.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
                  {error}
                </div>
              )}

              {/* Honest analysis status notice */}
              {!editingProject && analysis?.analysisStatus === 'success' && (
                <div className="px-4 py-3 bg-[#EFF6F6] border border-[#0F5C5C]/20 rounded-lg text-xs text-slate-700 space-y-1">
                  <p className="font-medium text-[#0F5C5C]">
                    Extracted from {analysis.pagesAnalyzed?.length || 1} accessible{' '}
                    {(analysis.pagesAnalyzed?.length || 1) === 1 ? 'page' : 'pages'}
                  </p>
                  {analysis.pagesAnalyzed && analysis.pagesAnalyzed.length > 0 && (
                    <p className="font-mono text-[11px] text-slate-600 break-all">
                      {analysis.pagesAnalyzed
                        .map((u) => {
                          try {
                            const p = new URL(u).pathname;
                            return p && p !== '/' ? p : '/';
                          } catch {
                            return u;
                          }
                        })
                        .join(' · ')}
                    </p>
                  )}
                  {analysis.notes && <p className="text-slate-600">{analysis.notes}</p>}
                </div>
              )}

              {!editingProject && analysis?.analysisStatus === 'partial' && (
                <div className="px-4 py-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-start gap-2">
                  <Info className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {analysis.warning ||
                      'Partial information extracted from HTML metadata. Review and fill in missing fields below.'}
                  </span>
                </div>
              )}

              {!editingProject && usedManualFallback && (
                <div className="px-4 py-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                  <span>
                    {analysis?.error ||
                      'Manual setup mode. Fill in the details you know now — any field can be skipped and updated later.'}
                  </span>
                </div>
              )}

              {/* Section A: Core Identity */}
              <div className="space-y-4">
                <h3 className="text-xs font-semibold text-slate-800 border-b border-slate-100 pb-1.5">
                  Core Project Details
                </h3>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Project Name <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0F5C5C]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Website URL <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={300}
                      value={form.websiteUrl}
                      onChange={(e) => setForm({ ...form, websiteUrl: e.target.value })}
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0F5C5C]"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-slate-700">
                        Business Name <span className="text-red-600">*</span>
                      </label>
                      {!editingProject && isFieldExtracted('businessName') && (
                        <span className="text-[11px] text-[#0F5C5C]">Extracted</span>
                      )}
                    </div>
                    <input
                      type="text"
                      required
                      maxLength={140}
                      value={form.businessName}
                      onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                      placeholder="Business or brand name"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0F5C5C]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="text-xs font-medium text-slate-700">
                        Business Category
                      </label>
                      <div className="flex items-center gap-2 text-[11px]">
                        {!editingProject && isFieldExtracted('businessCategory') && !skippedFields.businessCategory && (
                          <span className="text-[#0F5C5C]">Extracted</span>
                        )}
                        {!editingProject && (
                          <button
                            type="button"
                            onClick={() => toggleSkipField('businessCategory')}
                            className="text-slate-400 hover:text-slate-700"
                          >
                            {skippedFields.businessCategory ? 'Include' : 'Skip'}
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="text"
                      disabled={skippedFields.businessCategory}
                      maxLength={120}
                      value={form.businessCategory}
                      onChange={(e) => setForm({ ...form, businessCategory: e.target.value })}
                      placeholder={skippedFields.businessCategory ? 'Skipped — add later' : 'e.g. Healthcare, B2B SaaS'}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-[#0F5C5C]"
                    />
                  </div>
                </div>
              </div>

              {/* Section B: Extracted Business & Website Context */}
              <div className="space-y-4">
                <h3 className="text-xs font-semibold text-slate-800 border-b border-slate-100 pb-1.5">
                  Extracted Business & Website Information
                </h3>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-medium text-slate-700">
                      Business Description
                    </label>
                    <div className="flex items-center gap-2 text-[11px]">
                      {!editingProject && isFieldExtracted('description') && !skippedFields.description && (
                        <span className="text-[#0F5C5C]">Extracted</span>
                      )}
                      {!editingProject && (
                        <button
                          type="button"
                          onClick={() => toggleSkipField('description')}
                          className="text-slate-400 hover:text-slate-700"
                        >
                          {skippedFields.description ? 'Include' : 'Skip'}
                        </button>
                      )}
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    disabled={skippedFields.description}
                    maxLength={1500}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder={skippedFields.description ? 'Skipped — add later' : 'Concise summary of what the business does'}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-[#0F5C5C] resize-y"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-medium text-slate-700">
                      Products and Services
                    </label>
                    <div className="flex items-center gap-2 text-[11px]">
                      {!editingProject && isFieldExtracted('productsServices') && !skippedFields.productsServices && (
                        <span className="text-[#0F5C5C]">Extracted</span>
                      )}
                      {!editingProject && (
                        <button
                          type="button"
                          onClick={() => toggleSkipField('productsServices')}
                          className="text-slate-400 hover:text-slate-700"
                        >
                          {skippedFields.productsServices ? 'Include' : 'Skip'}
                        </button>
                      )}
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    disabled={skippedFields.productsServices}
                    maxLength={1500}
                    value={form.productsServices}
                    onChange={(e) => setForm({ ...form, productsServices: e.target.value })}
                    placeholder={skippedFields.productsServices ? 'Skipped — add later' : 'Core offerings or product categories'}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-[#0F5C5C] resize-y"
                  />
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="text-xs font-medium text-slate-700">
                        Available Business Locations
                      </label>
                      <div className="flex items-center gap-2 text-[11px]">
                        {!editingProject && isFieldExtracted('targetLocations') && !skippedFields.targetLocations && (
                          <span className="text-[#0F5C5C]">Extracted</span>
                        )}
                        {!editingProject && (
                          <button
                            type="button"
                            onClick={() => toggleSkipField('targetLocations')}
                            className="text-slate-400 hover:text-slate-700"
                          >
                            {skippedFields.targetLocations ? 'Include' : 'Skip'}
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="text"
                      disabled={skippedFields.targetLocations}
                      maxLength={500}
                      value={form.targetLocations}
                      onChange={(e) => setForm({ ...form, targetLocations: e.target.value })}
                      placeholder={skippedFields.targetLocations ? 'Skipped — add later' : 'Cities, regions, or countries served'}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-[#0F5C5C]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Project Status
                    </label>
                    <select
                      value={form.status}
                      onChange={(e) => setForm({ ...form, status: e.target.value as ProjectStatus })}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0F5C5C]"
                    >
                      <option value="Active">Active</option>
                      <option value="Paused">Paused</option>
                      <option value="Completed">Completed</option>
                      <option value="Archived">Archived</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-medium text-slate-700">
                      Website Information
                    </label>
                    <div className="flex items-center gap-2 text-[11px]">
                      {!editingProject && isFieldExtracted('websiteInfo') && !skippedFields.websiteInfo && (
                        <span className="text-[#0F5C5C]">Extracted</span>
                      )}
                      {!editingProject && (
                        <button
                          type="button"
                          onClick={() => toggleSkipField('websiteInfo')}
                          className="text-slate-400 hover:text-slate-700"
                        >
                          {skippedFields.websiteInfo ? 'Include' : 'Skip'}
                        </button>
                      )}
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    disabled={skippedFields.websiteInfo}
                    maxLength={1500}
                    value={form.websiteInfo}
                    onChange={(e) => setForm({ ...form, websiteInfo: e.target.value })}
                    placeholder={skippedFields.websiteInfo ? 'Skipped — add later' : 'Key sections, homepage title/description, and structure notes'}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-[#0F5C5C] resize-y"
                  />
                </div>
              </div>

              {/* Section C: AI Suggestions Requiring Explicit Confirmation */}
              <div className="space-y-4">
                <h3 className="text-xs font-semibold text-slate-800 border-b border-slate-100 pb-1.5">
                  Target Audience & SEO Goals (Confirm to Save)
                </h3>

                {/* Target Audience */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-medium text-slate-700">
                      Target Audience
                    </label>
                    {!editingProject && (
                      <button
                        type="button"
                        onClick={() => toggleSkipField('targetAudience')}
                        className="text-[11px] text-slate-400 hover:text-slate-700"
                      >
                        {skippedFields.targetAudience ? 'Include' : 'Skip'}
                      </button>
                    )}
                  </div>

                  {!editingProject && suggestedAudience && !audienceConfirmed && !skippedFields.targetAudience && (
                    <div className="mb-2 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                      <p className="font-medium text-slate-700 mb-1">
                        Suggested from website content (unverified):
                      </p>
                      <p className="text-slate-600 leading-relaxed mb-2.5">
                        {suggestedAudience}
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => applySuggestion('targetAudience')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#0F5C5C] rounded hover:bg-[#0B4848]"
                        >
                          <Check className="w-3 h-3" />
                          Use & Edit Suggestion
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleSkipField('targetAudience')}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-500 hover:text-slate-800"
                        >
                          <SkipForward className="w-3 h-3" />
                          Skip
                        </button>
                      </div>
                    </div>
                  )}

                  <textarea
                    rows={2}
                    disabled={skippedFields.targetAudience}
                    maxLength={1000}
                    value={form.targetAudience}
                    onChange={(e) => {
                      setForm({ ...form, targetAudience: e.target.value });
                      setAudienceConfirmed(true);
                    }}
                    placeholder={
                      skippedFields.targetAudience
                        ? 'Skipped — add later'
                        : 'Enter or confirm the primary target audience...'
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-[#0F5C5C] resize-y"
                  />
                </div>

                {/* SEO Goals — strictly requires explicit user confirmation */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-medium text-slate-700">
                      SEO Goals
                    </label>
                    {!editingProject && (
                      <button
                        type="button"
                        onClick={() => toggleSkipField('seoGoals')}
                        className="text-[11px] text-slate-400 hover:text-slate-700"
                      >
                        {skippedFields.seoGoals ? 'Include' : 'Skip'}
                      </button>
                    )}
                  </div>

                  {!editingProject && suggestedGoals && !goalsConfirmed && !skippedFields.seoGoals && (
                    <div className="mb-2 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                      <p className="font-medium text-slate-700 mb-1">
                        Suggested SEO goals (requires your confirmation):
                      </p>
                      <p className="text-slate-600 leading-relaxed mb-2.5">
                        {suggestedGoals}
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => applySuggestion('seoGoals')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#0F5C5C] rounded hover:bg-[#0B4848]"
                        >
                          <Check className="w-3 h-3" />
                          Confirm & Edit Goals
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleSkipField('seoGoals')}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-500 hover:text-slate-800"
                        >
                          <SkipForward className="w-3 h-3" />
                          Decide Later
                        </button>
                      </div>
                    </div>
                  )}

                  <textarea
                    rows={2}
                    disabled={skippedFields.seoGoals}
                    maxLength={1500}
                    value={form.seoGoals}
                    onChange={(e) => {
                      setForm({ ...form, seoGoals: e.target.value });
                      setGoalsConfirmed(true);
                    }}
                    placeholder={
                      skippedFields.seoGoals
                        ? 'Skipped — confirm later in project settings'
                        : 'Confirm or enter the client’s priority SEO goals...'
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus:border-[#0F5C5C] resize-y"
                  />
                </div>
              </div>
            </form>

            {/* Footer */}
            <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50/70">
              {!editingProject ? (
                <button
                  type="button"
                  onClick={() => setStep('url')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to URL
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={closeProjectModal}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="project-review-form"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium text-white bg-[#0F5C5C] rounded-lg hover:bg-[#0B4848] disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  {saving
                    ? 'Saving...'
                    : editingProject
                    ? 'Save Profile'
                    : 'Create Project'}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
