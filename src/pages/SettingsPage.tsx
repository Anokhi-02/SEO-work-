import React, { useEffect, useState } from 'react';
import { Save, FolderPlus } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { ExportFormat } from '../types/seo';

export function SettingsPage() {
  const {
    user,
    profile,
    updateUserPreferences,
    triggerSampleWorkspace,
  } = useWorkspace();

  const [agencyName, setAgencyName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [defaultLocation, setDefaultLocation] = useState('');
  const [defaultExportFormat, setDefaultExportFormat] = useState<ExportFormat>('markdown');
  const [saving, setSaving] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setAgencyName(profile.agencyName || '');
    setDisplayName(profile.displayName || '');
    setDefaultLocation(profile.defaultLocation || '');
    setDefaultExportFormat(profile.defaultExportFormat || 'markdown');
  }, [profile]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateUserPreferences({
        agencyName,
        displayName,
        defaultLocation,
        defaultExportFormat,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleLoadSample = async () => {
    setLoadingSample(true);
    try {
      await triggerSampleWorkspace();
    } finally {
      setLoadingSample(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
          Settings
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Manage your agency workspace profile, project defaults, and export preferences.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <h2 className="font-display text-base font-semibold text-slate-900 pb-3 border-b border-slate-100">
          Workspace Profile
        </h2>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="display-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Your Name
            </label>
            <input
              id="display-name"
              type="text"
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Alex Morgan"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0F5C5C]"
            />
          </div>

          <div>
            <label htmlFor="agency-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Agency / Consultancy Name
            </label>
            <input
              id="agency-name"
              type="text"
              maxLength={120}
              value={agencyName}
              onChange={(e) => setAgencyName(e.target.value)}
              placeholder="e.g. Meridian Search Studio"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0F5C5C]"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Account Email
          </label>
          <input
            type="email"
            disabled
            value={user?.email || ''}
            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-500"
          />
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="default-location" className="block text-xs font-medium text-slate-700 mb-1.5">
              Default Target Location
            </label>
            <input
              id="default-location"
              type="text"
              maxLength={120}
              value={defaultLocation}
              onChange={(e) => setDefaultLocation(e.target.value)}
              placeholder="e.g. United States"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0F5C5C]"
            />
          </div>

          <div>
            <label htmlFor="default-export" className="block text-xs font-medium text-slate-700 mb-1.5">
              Preferred Export Format
            </label>
            <select
              id="default-export"
              value={defaultExportFormat}
              onChange={(e) => setDefaultExportFormat(e.target.value as ExportFormat)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0F5C5C]"
            >
              <option value="markdown">Markdown (.md)</option>
              <option value="csv">CSV (.csv)</option>
              <option value="json">JSON (.json)</option>
            </select>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F5C5C] rounded-lg hover:bg-[#0B4848] disabled:opacity-60 transition-colors"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>
      </form>

      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-base font-semibold text-slate-900 mb-1">
          Sample Demonstration Workspace
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed mb-4">
          Load two realistic client projects with structured discovery, keyword planning, and on-page review examples. Sample entries never fabricate fake SEO traffic or volume metrics.
        </p>
        <button
          type="button"
          onClick={handleLoadSample}
          disabled={loadingSample || profile?.sampleLoaded}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 disabled:opacity-50 transition-colors"
        >
          <FolderPlus className="w-3.5 h-3.5" />
          <span>
            {profile?.sampleLoaded
              ? 'Sample Workspace Already Loaded'
              : loadingSample
              ? 'Loading...'
              : 'Load Sample Projects'}
          </span>
        </button>
      </section>
    </div>
  );
}
