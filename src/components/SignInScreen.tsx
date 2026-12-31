import React, { useState } from 'react';
import { ArrowRight, Layers, FolderKanban, FileOutput } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';

const HERO_IMAGE = '/src/assets/images/workspace_signin_visual_1797951535250.jpg';

export function SignInScreen() {
  const { signIn } = useWorkspace();
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleSignIn = async () => {
    setSigningIn(true);
    setError(null);
    try {
      await signIn();
    } catch (err) {
      setError(
        err instanceof Error && !err.message.includes('popup-closed')
          ? 'Sign-in could not be completed. Please try again.'
          : null
      );
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] grid lg:grid-cols-2 items-stretch">
      {/* Left panel: Brand, value overview, Google sign-in */}
      <div className="flex flex-col justify-between p-8 sm:p-12 lg:p-16 bg-white border-r border-slate-200/80">
        <div>
          <span className="font-display text-lg font-bold tracking-tight text-slate-900">
            Meridian SEO
          </span>
        </div>

        <div className="max-w-md my-12">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 text-balance leading-[1.15] mb-5">
            One structured workspace for every client engagement.
          </h1>
          <p className="text-[15px] text-slate-600 leading-relaxed mb-8">
            Manage client project briefs centrally and execute across 12 separate, focused SEO module workspaces with saved history and clean deliverable exports.
          </p>

          <div className="space-y-4 mb-9 border-t border-slate-200 pt-7">
            <div className="flex items-start gap-3">
              <FolderKanban className="w-4 h-4 text-[#0F5C5C] mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-900">Shared client project context</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Enter business details, audiences, locations, and goals once for every module.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Layers className="w-4 h-4 text-[#0F5C5C] mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-900">12 independent SEO modules</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Dedicated pages and workflows from client discovery through reporting.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <FileOutput className="w-4 h-4 text-[#0F5C5C] mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-900">Saved snapshots & exports</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Revisit prior revisions and export Markdown, CSV, or JSON deliverables anytime.
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignIn}
            disabled={signingIn}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-6 py-3 text-sm font-medium text-white bg-[#0F5C5C] rounded-lg hover:bg-[#0B4848] disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <span>{signingIn ? 'Opening Google Sign-In...' : 'Continue with Google'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          {error && (
            <p className="text-xs text-red-700 mt-3">{error}</p>
          )}
        </div>

        <div className="text-xs text-slate-500 flex items-center gap-2">
          <span>Agency Workspace Platform</span>
          <span aria-hidden="true">·</span>
          <span>12 Modular Workflows</span>
        </div>
      </div>

      {/* Right panel: Editorial architectural visual */}
      <div className="hidden lg:block relative bg-[#EAEFF2] overflow-hidden">
        {!imgFailed ? (
          <img
            src={HERO_IMAGE}
            alt="Minimal sunlit strategy studio workspace desk"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-slate-200 via-slate-100 to-[#E3EDED]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-slate-900/15 to-transparent" />
        <div className="absolute bottom-10 left-10 right-10 text-white">
          <p className="text-xs font-medium tracking-wide text-white/80 mb-2">
            Structured Agency Workflow
          </p>
          <p className="font-display text-xl font-medium leading-snug max-w-md text-balance">
            Built for clear separation between research, strategy, creation, on-page refinement, and reporting.
          </p>
        </div>
      </div>
    </div>
  );
}
