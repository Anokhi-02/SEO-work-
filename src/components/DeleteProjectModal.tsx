import React, { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react';
import { Project } from '../types/seo';

interface DeleteProjectModalProps {
  project: Project | null;
  onClose: () => void;
  onConfirmDelete: (projectId: string) => Promise<void>;
}

export function DeleteProjectModal({
  project,
  onClose,
  onConfirmDelete,
}: DeleteProjectModalProps) {
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setConfirmText('');
    setDeleting(false);
    setError(null);
  }, [project?.id]);

  if (!project) return null;

  const isMatch = confirmText.trim() === project.name.trim();

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMatch || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await onConfirmDelete(project.id);
      onClose();
    } catch {
      setError('Could not delete this project right now. Please try again.');
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-project-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5 text-rose-700">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <h2 id="delete-project-title" className="font-display text-base font-bold">
              Delete Project Permanently
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
            aria-label="Close delete confirmation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="p-6 space-y-4">
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            You are about to permanently delete{' '}
            <strong className="font-semibold text-slate-900">{project.name}</strong>.
          </p>

          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-900 space-y-1">
            <p className="font-semibold">This action cannot be undone. The following data for this project will also be deleted:</p>
            <ul className="list-disc pl-4 space-y-0.5 text-rose-800">
              <li>Central project profile and website details</li>
              <li>All 12 SEO module results and working drafts</li>
              <li>Saved revision snapshots and report data</li>
              <li>Automatic workflow execution history and activity logs</li>
            </ul>
            <p className="pt-1 font-medium text-rose-900">
              Other projects in your workspace will not be affected.
            </p>
          </div>

          <div>
            <label
              htmlFor="confirm-project-name"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Type <span className="font-mono font-semibold text-slate-900">{project.name}</span> to confirm:
            </label>
            <input
              id="confirm-project-name"
              type="text"
              autoFocus
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={project.name}
              disabled={deleting}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 focus:border-rose-500"
            />
          </div>

          {error && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={deleting}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isMatch || deleting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-600 rounded-xl hover:bg-rose-700 disabled:opacity-45 transition-colors"
            >
              {deleting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Deleting...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Permanently</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
