import React, { useState } from 'react';
import {
  Wand2,
  Loader2,
  Check,
  X,
  Plus,
  FileText,
  AlertCircle,
  Globe,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import {
  ModuleAssistResponse,
  ModuleEntry,
  Project,
  SeoModuleDefinition,
} from '../types/seo';

export interface UpstreamSummaryItem {
  moduleId: string;
  title: string;
  status: string;
  resultsSummary: string;
  entryCount: number;
  sampleEntries: string[];
}

interface ModuleAssistPanelProps {
  project: Project;
  moduleDef: SeoModuleDefinition;
  currentInputs: Record<string, string>;
  existingEntriesCount: number;
  upstreamContext: UpstreamSummaryItem[];
  onApplyInputs: (inputs: Record<string, string>) => void;
  onAppendEntries: (entries: ModuleEntry[]) => void;
  onApplyWorkingNotes: (notes: string) => void;
  onApplyResultsSummary: (summary: string) => void;
}

export function ModuleAssistPanel({
  project,
  moduleDef,
  currentInputs,
  existingEntriesCount,
  upstreamContext,
  onApplyInputs,
  onAppendEntries,
  onApplyWorkingNotes,
  onApplyResultsSummary,
}: ModuleAssistPanelProps) {
  const [promptText, setPromptText] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ModuleAssistResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRunAssist = async () => {
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const idToken = await auth.currentUser?.getIdToken();
      const resp = await fetch('/api/assist-module', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          moduleId: moduleDef.id,
          moduleTitle: moduleDef.title,
          assistGoal: moduleDef.assistDescription,
          userPrompt: promptText.trim(),
          targetUrl: currentInputs.targetUrl || '',
          projectProfile: {
            projectName: project.name,
            websiteUrl: project.websiteUrl,
            businessName: project.businessName,
            businessCategory: project.businessCategory,
            description: project.description,
            websiteInfo: project.websiteInfo || '',
            productsServices: project.productsServices,
            targetAudience: project.targetAudience,
            targetLocations: project.targetLocations,
            seoGoals: project.seoGoals,
          },
          upstreamContext,
          currentInputs,
          inputFieldKeys: moduleDef.inputFields.map((f) => ({
            key: f.key,
            label: f.label,
            options: f.options,
          })),
          columnKeys: moduleDef.columns.map((c) => ({
            key: c.key,
            label: c.label,
            options: c.options,
          })),
          existingEntriesCount,
        }),
      });

      const data = (await resp.json()) as ModuleAssistResponse;
      if (!resp.ok || data.status === 'error') {
        setError(data.error || 'Could not generate draft assistance.');
        return;
      }
      setResult(data);
    } catch {
      setError('Could not connect to workspace assistance. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const suggestedInputKeys = Object.keys(result?.suggestedInputs || {});
  const suggestedRows = result?.suggestedEntries || [];

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6 print:hidden">
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2 mb-1">
            <Wand2 className="w-4 h-4 text-[#0F5C5C]" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              AI Work Assistant
            </h2>
            <span className="text-xs text-slate-500">· Review before applying</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            {moduleDef.assistDescription} Uses confirmed project profile
            {upstreamContext.length > 0
              ? ` and ${upstreamContext.length} saved upstream ${upstreamContext.length === 1 ? 'module' : 'modules'}`
              : ''}
            —never overwrites saved work automatically or fabricates SEO metrics.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRunAssist}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0F5C5C] rounded-lg hover:bg-[#0B4848] disabled:opacity-60 transition-colors whitespace-nowrap self-start shrink-0"
        >
          {loading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Preparing Draft...</span>
            </>
          ) : (
            <>
              <Wand2 className="w-3.5 h-3.5" />
              <span>{moduleDef.assistActionLabel}</span>
            </>
          )}
        </button>
      </div>

      {/* Optional focus instruction */}
      <div className="mt-4">
        <input
          type="text"
          maxLength={600}
          value={promptText}
          onChange={(e) => setPromptText(e.target.value)}
          placeholder="Optional focus instruction (e.g. prioritize commercial service pages, focus on Portland office)..."
          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0F5C5C]"
        />
      </div>

      {error && (
        <div className="mt-4 px-4 py-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Review-before-apply structured output */}
      {result && result.status === 'success' && (
        <div className="mt-5 pt-5 border-t border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Draft Ready for Your Review
              </p>
              {result.rationale && (
                <p className="text-xs text-slate-600 mt-0.5">{result.rationale}</p>
              )}
              {result.pagesFetched && result.pagesFetched.length > 0 && (
                <p className="text-[11px] font-mono text-slate-500 mt-1 flex items-center gap-1.5">
                  <Globe className="w-3 h-3 text-[#0F5C5C]" />
                  <span>
                    Read {result.pagesFetched.length} live{' '}
                    {result.pagesFetched.length === 1 ? 'page' : 'pages'}:{' '}
                    {result.pagesFetched
                      .map((u) => {
                        try {
                          const p = new URL(u).pathname;
                          return p && p !== '/' ? p : '/';
                        } catch {
                          return u;
                        }
                      })
                      .join(', ')}
                  </span>
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setResult(null)}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800"
            >
              <X className="w-3.5 h-3.5" />
              Dismiss
            </button>
          </div>

          {/* Action buttons to selectively apply drafts */}
          <div className="flex flex-wrap items-center gap-2">
            {suggestedInputKeys.length > 0 && (
              <button
                type="button"
                onClick={() => onApplyInputs(result.suggestedInputs || {})}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F5C5C] bg-[#EFF6F6] rounded-md hover:bg-[#E0F0F0] transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                Apply {suggestedInputKeys.length} Input {suggestedInputKeys.length === 1 ? 'Field' : 'Fields'}
              </button>
            )}

            {suggestedRows.length > 0 && (
              <button
                type="button"
                onClick={() => onAppendEntries(suggestedRows)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F5C5C] bg-[#EFF6F6] rounded-md hover:bg-[#E0F0F0] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Append {suggestedRows.length} Table {suggestedRows.length === 1 ? 'Row' : 'Rows'}
              </button>
            )}

            {result.suggestedWorkingNotes && (
              <button
                type="button"
                onClick={() => onApplyWorkingNotes(result.suggestedWorkingNotes || '')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 transition-colors"
              >
                <FileText className="w-3.5 h-3.5" />
                Append Working Notes
              </button>
            )}

            {result.suggestedResultsSummary && (
              <button
                type="button"
                onClick={() => onApplyResultsSummary(result.suggestedResultsSummary || '')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 transition-colors"
              >
                <FileText className="w-3.5 h-3.5" />
                Use Results Summary
              </button>
            )}
          </div>

          {/* Concise preview */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3 text-xs max-h-72 overflow-y-auto">
            {suggestedInputKeys.length > 0 && (
              <div>
                <p className="font-semibold text-slate-700 mb-1.5">Suggested Input Fields</p>
                <dl className="space-y-1.5">
                  {suggestedInputKeys.map((key) => {
                    const label = moduleDef.inputFields.find((f) => f.key === key)?.label || key;
                    return (
                      <div key={key}>
                        <dt className="font-medium text-slate-500">{label}:</dt>
                        <dd className="text-slate-800 whitespace-pre-wrap">
                          {result.suggestedInputs?.[key]}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            )}

            {suggestedRows.length > 0 && (
              <div className={suggestedInputKeys.length > 0 ? 'pt-3 border-t border-slate-200' : ''}>
                <p className="font-semibold text-slate-700 mb-1.5">
                  Suggested {moduleDef.entryLabel} Rows ({suggestedRows.length})
                </p>
                <ul className="space-y-1.5">
                  {suggestedRows.map((row) => (
                    <li key={row.id} className="text-slate-700 leading-relaxed">
                      {moduleDef.columns
                        .map((col) => row[col.key])
                        .filter(Boolean)
                        .join(' · ')}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {result.suggestedResultsSummary && (
              <div className="pt-3 border-t border-slate-200">
                <p className="font-semibold text-slate-700 mb-1">Suggested Results Summary</p>
                <p className="text-slate-700 leading-relaxed">{result.suggestedResultsSummary}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
