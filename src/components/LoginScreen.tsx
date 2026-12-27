import { useState } from 'react';
import { Check, Copy, ExternalLink, KeyRound, PlayCircle, Radio, ShieldCheck } from 'lucide-react';
import { getStoredClientId, setStoredClientId } from '../lib/storage';

interface LoginScreenProps {
  onOAuthLogin: (clientId: string) => void;
  onDemoMode: () => void;
  isSigningIn: boolean;
  error?: string | null;
}

export function LoginScreen({ onOAuthLogin, onDemoMode, isSigningIn, error }: LoginScreenProps) {
  const [clientId, setClientId] = useState(getStoredClientId);
  const [showSetup, setShowSetup] = useState(!getStoredClientId());
  const [copiedOrigin, setCopiedOrigin] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';

  const handleCopyOrigin = async () => {
    try {
      await navigator.clipboard.writeText(origin);
      setCopiedOrigin(true);
      setTimeout(() => setCopiedOrigin(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = clientId.trim();
    if (!trimmed) return;
    setStoredClientId(trimmed);
    onOAuthLogin(trimmed);
  };

  return (
    <div className="min-h-screen bg-zinc-950 flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg">
        {/* Brand */}
        <div className="flex items-center gap-3 mb-8 justify-center">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-rose-500 to-rose-700 flex items-center justify-center shadow-lg shadow-rose-950/50">
            <Radio className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">StreamDeck</h1>
            <p className="text-xs text-zinc-400">Fast YouTube live stream &amp; playlist manager</p>
          </div>
        </div>

        {/* Main Card */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 backdrop-blur p-6 shadow-2xl">
          <div className="mb-5">
            <h2 className="text-lg font-semibold text-zinc-100">Connect your YouTube channel</h2>
            <p className="text-sm text-zinc-400 mt-1">
              Sign in directly with Google OAuth in your browser. Your tokens stay local — no backend server needed.
            </p>
          </div>

          {error && (
            <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="client-id" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Google OAuth 2.0 Client ID
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="client-id"
                  type="text"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder="123456789-abc...apps.googleusercontent.com"
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 pl-9 pr-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-rose-500 focus:ring-1 focus:ring-rose-500/50 transition"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={!clientId.trim() || isSigningIn}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white font-medium py-2.5 px-4 text-sm transition cursor-pointer disabled:cursor-not-allowed"
            >
              <ShieldCheck className="w-4 h-4" />
              {isSigningIn ? 'Opening Google Sign-In…' : 'Sign in with Google OAuth'}
            </button>
          </form>

          <div className="relative my-5">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-zinc-800" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-zinc-900 px-2.5 text-zinc-500">or preview first</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onDemoMode}
            className="w-full flex items-center justify-center gap-2 rounded-xl border border-zinc-700 hover:border-zinc-600 bg-zinc-800/60 hover:bg-zinc-800 text-zinc-200 font-medium py-2.5 px-4 text-sm transition cursor-pointer"
          >
            <PlayCircle className="w-4 h-4 text-emerald-400" />
            Explore with Demo Data (72 streams)
          </button>

          {/* Collapsible setup guide */}
          <div className="mt-5 pt-4 border-t border-zinc-800/80">
            <button
              type="button"
              onClick={() => setShowSetup((v) => !v)}
              className="text-xs font-medium text-zinc-400 hover:text-zinc-200 transition cursor-pointer flex items-center justify-between w-full"
            >
              <span>How to get a free Google OAuth Client ID</span>
              <span>{showSetup ? 'Hide' : 'Show'}</span>
            </button>

            {showSetup && (
              <ol className="mt-3 space-y-2.5 text-xs text-zinc-400 list-decimal list-inside">
                <li>
                  Open{' '}
                  <a
                    href="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
                    target="_blank"
                    rel="noreferrer"
                    className="text-rose-400 hover:underline inline-flex items-center gap-0.5"
                  >
                    YouTube Data API v3 <ExternalLink className="w-3 h-3" />
                  </a>{' '}
                  and click <span className="text-zinc-200">Enable</span>.
                </li>
                <li>
                  In <span className="text-zinc-200">APIs &amp; Services → OAuth consent screen</span>, add your Google account as a Test User.
                </li>
                <li>
                  Under <span className="text-zinc-200">Credentials → Create Credentials → OAuth client ID</span>, choose{' '}
                  <span className="text-zinc-200">Web application</span> and add this Authorized JavaScript origin:
                  <div className="mt-1.5 flex items-center gap-2 rounded-lg bg-zinc-950 border border-zinc-800 px-2.5 py-1.5">
                    <code className="text-[11px] text-zinc-200 flex-1 truncate">{origin}</code>
                    <button
                      type="button"
                      onClick={handleCopyOrigin}
                      className="text-zinc-400 hover:text-white transition cursor-pointer shrink-0 flex items-center gap-1"
                    >
                      {copiedOrigin ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-400">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </li>
              </ol>
            )}
          </div>
        </div>

        <p className="text-center text-xs text-zinc-500 mt-5">
          Requests scope <code className="text-zinc-400">youtube</code> only to read/manage your videos and playlists.
        </p>
      </div>
    </div>
  );
}
