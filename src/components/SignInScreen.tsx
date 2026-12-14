import React from 'react';
import { Clock, Mail, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';

interface SignInScreenProps {
  onSignIn: () => void;
  onSignInRedirect?: () => void;
  isSigningIn: boolean;
  error: string | null;
  reconnectMode?: boolean;
  userEmail?: string | null;
}

export const SignInScreen: React.FC<SignInScreenProps> = ({
  onSignIn,
  onSignInRedirect,
  isSigningIn,
  error,
  reconnectMode = false,
  userEmail,
}) => {
  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col justify-between">
      <header className="w-full max-w-5xl mx-auto px-6 py-5 flex items-center justify-between">
        <span className="text-xl font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0">
          MailPulse
        </span>
        <span className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
          Gmail Chat Manager
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center px-5 py-8">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="space-y-3">
              <p className="text-xs font-semibold tracking-wide text-blue-600">
                Conversational Inbox Control
              </p>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-[1.15]">
                {reconnectMode
                  ? 'Reconnect Gmail to continue managing your inbox.'
                  : 'Manage your entire Gmail inbox through one fast chat.'}
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                {reconnectMode
                  ? `Signed in as ${userEmail || 'your Google account'}. Re-verify Gmail access so MailPulse can read new mail, answer thread questions, and draft replies.`
                  : 'Your personal AI email assistant & consultant: check fresh mail since your last chat, get urgent alerts, attach named resumes with your links, and find startup founders—right from your phone.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 text-blue-600">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Fresh Mail & Urgent Alerts</h2>
                  <p className="text-xs text-slate-600 leading-relaxed mt-0.5">
                    Checks only fresh mail since your last chat and alerts you when urgent or recruiter mail arrives.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 text-blue-600">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Recruiter Cold Outreach</h2>
                  <p className="text-xs text-slate-600 leading-relaxed mt-0.5">
                    Drafts custom replies and recruiter emails using your templates, then asks before sending.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 text-blue-600">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Storage Cleanup</h2>
                  <p className="text-xs text-slate-600 leading-relaxed mt-0.5">
                    Flags promos and newsletters so you can move clutter to Trash in one tap.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 text-blue-600">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Always Ask First</h2>
                  <p className="text-xs text-slate-600 leading-relaxed mt-0.5">
                    Nothing is sent or trashed without your explicit review and confirmation.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-7 space-y-5">
              <div className="space-y-1.5">
                <div className="w-11 h-11 rounded-2xl bg-blue-600 text-white flex items-center justify-center mb-3">
                  <Mail className="w-5 h-5" />
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  {reconnectMode ? 'Refresh Gmail Access' : 'Connect your Gmail'}
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Sign in with Google to sync your real inbox, priority filters, and saved templates across mobile and desktop.
                </p>
              </div>

              {error && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
                  {error}
                </div>
              )}

              <button
                type="button"
                onClick={onSignIn}
                disabled={isSigningIn}
                className="gsi-material-button w-full"
              >
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      style={{ display: 'block' }}
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span className="gsi-material-button-contents">
                    {isSigningIn ? 'Connecting Gmail…' : 'Sign in with Google'}
                  </span>
                </div>
              </button>

              {onSignInRedirect && (
                <button
                  type="button"
                  onClick={onSignInRedirect}
                  disabled={isSigningIn}
                  className="w-full py-2.5 px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 transition-colors disabled:opacity-50"
                >
                  Having trouble with popup? Sign in via full-page redirect
                </button>
              )}

              <p className="text-xs text-slate-500 leading-relaxed">
                Gmail access tokens stay in memory only for your active session. MailPulse will always ask for your confirmation before sending or moving any email to Trash.
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="w-full max-w-5xl mx-auto px-6 py-4 text-xs text-slate-400 flex items-center justify-between">
        <span>MailPulse</span>
        <span>Built for mobile and desktop</span>
      </footer>
    </div>
  );
};
