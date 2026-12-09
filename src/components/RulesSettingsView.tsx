import React, { useEffect, useState } from 'react';
import { Bell, Check, Clock, Plus, Shield, Trash2 } from 'lucide-react';
import type {
  DigestReportDoc,
  FilterAction,
  FilterMatchType,
  SenderFilter,
  UserSettings,
} from '../types/mail';

interface RulesSettingsViewProps {
  settings: UserSettings;
  filters: SenderFilter[];
  digests: DigestReportDoc[];
  onSaveSettings: (
    updates: Partial<
      Pick<
        UserSettings,
        | 'digestIntervalHours'
        | 'quietHoursEnabled'
        | 'quietStart'
        | 'quietEnd'
        | 'sendBriefStatusWhenQuiet'
        | 'suggestCleanupInDigest'
        | 'browserNotifications'
        | 'userBio'
      >
    >
  ) => Promise<void>;
  onAddFilter: (input: {
    label: string;
    matchType: FilterMatchType;
    matchValue: string;
    action: FilterAction;
  }) => Promise<void>;
  onToggleFilter: (id: string, active: boolean) => Promise<void>;
  onDeleteFilter: (id: string) => Promise<void>;
  onRunDigestNow: () => void;
  isDigestRunning: boolean;
}

const INTERVAL_OPTIONS = [2, 3, 4, 6, 8, 12];

function formatDigestTime(ts: unknown): string {
  if (!ts) return 'Just now';
  if (typeof (ts as any)?.toDate === 'function') {
    return (ts as any).toDate().toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  return 'Recent';
}

export const RulesSettingsView: React.FC<RulesSettingsViewProps> = ({
  settings,
  filters,
  digests,
  onSaveSettings,
  onAddFilter,
  onToggleFilter,
  onDeleteFilter,
  onRunDigestNow,
  isDigestRunning,
}) => {
  const [bioDraft, setBioDraft] = useState(settings.userBio);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [notifError, setNotifError] = useState<string | null>(null);

  const [label, setLabel] = useState('');
  const [matchType, setMatchType] = useState<FilterMatchType>('domain');
  const [matchValue, setMatchValue] = useState('');
  const [action, setAction] = useState<FilterAction>('priority');
  const [isAddingFilter, setIsAddingFilter] = useState(false);

  useEffect(() => {
    setBioDraft(settings.userBio);
  }, [settings.userBio]);

  const showSaved = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(null), 2200);
  };

  const handleToggleBrowserNotifications = async () => {
    setNotifError(null);
    if (!settings.browserNotifications) {
      if (typeof Notification === 'undefined') {
        setNotifError('Browser notifications are not supported on this device.');
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        setNotifError('Notification permission was declined in your browser settings.');
        return;
      }
      await onSaveSettings({ browserNotifications: true });
      showSaved('Browser notifications enabled');
    } else {
      await onSaveSettings({ browserNotifications: false });
      showSaved('Browser notifications paused');
    }
  };

  const handleSaveBio = async () => {
    if (bioDraft.trim() === settings.userBio.trim()) return;
    await onSaveSettings({ userBio: bioDraft.trim() });
    showSaved('Outreach profile saved');
  };

  const handleCreateFilter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchValue.trim()) return;
    setIsAddingFilter(true);
    try {
      await onAddFilter({
        label: label.trim() || matchValue.trim(),
        matchType,
        matchValue: matchValue.trim(),
        action,
      });
      setLabel('');
      setMatchValue('');
      showSaved('Filter rule added');
    } finally {
      setIsAddingFilter(false);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#F6F7F9]">
      <div className="bg-white border-b border-slate-200/80 px-4 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Digest & Filter Rules</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Control your 3–4 hour check-ins, priority senders, storage cleanup, and outreach profile.
          </p>
        </div>
        {savedNotice && (
          <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1 whitespace-nowrap shrink-0">
            <Check className="w-3.5 h-3.5" />
            {savedNotice}
          </span>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
        <div className="max-w-4xl mx-auto space-y-6 pb-8">
          {/* 1. Digest Cadence & Notification Preferences */}
          <section className="bg-white rounded-2xl border border-slate-200/90 p-5 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Clock className="w-5 h-5 text-blue-600 shrink-0" />
                <div>
                  <h3 className="text-base font-bold text-slate-900">Scheduled Inbox Briefings</h3>
                  <p className="text-xs text-slate-500">
                    Choose how often AI checks your Gmail and posts a briefing to chat.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isDigestRunning}
                onClick={onRunDigestNow}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {isDigestRunning ? 'Running…' : 'Test Digest'}
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Report Interval
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {INTERVAL_OPTIONS.map((hrs) => {
                  const active = settings.digestIntervalHours === hrs;
                  return (
                    <button
                      key={hrs}
                      type="button"
                      onClick={async () => {
                        await onSaveSettings({ digestIntervalHours: hrs });
                        showSaved(`Digest interval set to every ${hrs}h`);
                      }}
                      className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold font-mono tabular-nums transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'bg-[#F6F7F9] text-slate-700 hover:bg-slate-200/70'
                      }`}
                    >
                      Every {hrs}h
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="divide-y divide-slate-100 border-t border-slate-100">
              <div className="py-3.5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Brief status update when nothing important arrives
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Send a 2-line all-clear check-in instead of staying silent.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.sendBriefStatusWhenQuiet}
                  onClick={async () => {
                    await onSaveSettings({
                      sendBriefStatusWhenQuiet: !settings.sendBriefStatusWhenQuiet,
                    });
                    showSaved('Updated digest behavior');
                  }}
                  className={`relative w-12 h-7 rounded-full transition-colors shrink-0 cursor-pointer ${
                    settings.sendBriefStatusWhenQuiet ? 'bg-blue-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                      settings.sendBriefStatusWhenQuiet ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="py-3.5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Suggest storage cleanup in each digest
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Group promotional and unimportant mail so you can trash them in one confirmation.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.suggestCleanupInDigest}
                  onClick={async () => {
                    await onSaveSettings({
                      suggestCleanupInDigest: !settings.suggestCleanupInDigest,
                    });
                    showSaved('Updated cleanup suggestions');
                  }}
                  className={`relative w-12 h-7 rounded-full transition-colors shrink-0 cursor-pointer ${
                    settings.suggestCleanupInDigest ? 'bg-blue-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                      settings.suggestCleanupInDigest ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="py-3.5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    <Bell className="w-4 h-4 text-slate-600" />
                    Browser alert notifications
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Push a notification when a digest finds priority or recruiter emails while the app is open.
                  </p>
                  {notifError && <p className="text-xs text-red-600 mt-1">{notifError}</p>}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.browserNotifications}
                  onClick={handleToggleBrowserNotifications}
                  className={`relative w-12 h-7 rounded-full transition-colors shrink-0 cursor-pointer ${
                    settings.browserNotifications ? 'bg-blue-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                      settings.browserNotifications ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="py-3.5 space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Quiet hours</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Pause automatic alerts overnight while keeping manual chat active.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.quietHoursEnabled}
                    onClick={async () => {
                      await onSaveSettings({ quietHoursEnabled: !settings.quietHoursEnabled });
                      showSaved('Updated quiet hours');
                    }}
                    className={`relative w-12 h-7 rounded-full transition-colors shrink-0 cursor-pointer ${
                      settings.quietHoursEnabled ? 'bg-blue-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                        settings.quietHoursEnabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {settings.quietHoursEnabled && (
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-slate-600 font-medium">From</span>
                      <input
                        type="time"
                        value={settings.quietStart}
                        onChange={(e) => onSaveSettings({ quietStart: e.target.value })}
                        className="min-h-[38px] px-2.5 py-1 rounded-lg border border-slate-200 font-mono text-xs text-slate-900 bg-white"
                      />
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-slate-600 font-medium">To</span>
                      <input
                        type="time"
                        value={settings.quietEnd}
                        onChange={(e) => onSaveSettings({ quietEnd: e.target.value })}
                        className="min-h-[38px] px-2.5 py-1 rounded-lg border border-slate-200 font-mono text-xs text-slate-900 bg-white"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* 2. Priority Senders & Custom Cleanup Filters */}
          <section className="bg-white rounded-2xl border border-slate-200/90 p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <Shield className="w-5 h-5 text-blue-600 shrink-0" />
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Priority Senders & Cleanup Filters
                </h3>
                <p className="text-xs text-slate-500">
                  Tell MailPulse which senders or domains always matter and which ones to flag for storage cleanup.
                </p>
              </div>
            </div>

            <form
              onSubmit={handleCreateFilter}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-1"
            >
              <input
                type="text"
                maxLength={100}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Rule name (e.g., Google Recruiters)"
                className="sm:col-span-3 min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-blue-600"
              />
              <select
                value={matchType}
                onChange={(e) => setMatchType(e.target.value as FilterMatchType)}
                className="sm:col-span-2 min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 bg-white focus:outline-none focus:border-blue-600"
              >
                <option value="domain">Domain</option>
                <option value="email">Email</option>
                <option value="keyword">Keyword</option>
              </select>
              <input
                type="text"
                required
                maxLength={200}
                value={matchValue}
                onChange={(e) => setMatchValue(e.target.value)}
                placeholder={
                  matchType === 'domain'
                    ? 'stripe.com'
                    : matchType === 'email'
                      ? 'alex@company.com'
                      : 'interview'
                }
                className="sm:col-span-3 min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-blue-600"
              />
              <select
                value={action}
                onChange={(e) => setAction(e.target.value as FilterAction)}
                className="sm:col-span-2 min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 bg-white focus:outline-none focus:border-blue-600"
              >
                <option value="priority">Priority</option>
                <option value="cleanup">Cleanup</option>
                <option value="mute">Mute</option>
              </select>
              <button
                type="submit"
                disabled={isAddingFilter || !matchValue.trim()}
                className="sm:col-span-2 min-h-[42px] px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                Add Rule
              </button>
            </form>

            {filters.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">
                No custom sender rules yet. Add one above or tell the AI in chat (e.g., "Always prioritize @stripe.com").
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border-t border-slate-100">
                {filters.map((f) => (
                  <div
                    key={f.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{f.label}</p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {f.matchType} "{f.matchValue}" ·{' '}
                        <span
                          className={
                            f.action === 'priority'
                              ? 'font-semibold text-blue-700'
                              : f.action === 'cleanup'
                                ? 'font-semibold text-amber-700'
                                : 'text-slate-600'
                          }
                        >
                          {f.action === 'priority'
                            ? 'Priority Alert'
                            : f.action === 'cleanup'
                              ? 'Suggest Trash'
                              : 'Muted'}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={f.active}
                        onClick={() => onToggleFilter(f.id, !f.active)}
                        className={`relative w-10 h-6 rounded-full transition-colors cursor-pointer ${
                          f.active ? 'bg-blue-600' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`block w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                            f.active ? 'translate-x-5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteFilter(f.id)}
                        aria-label={`Delete ${f.label}`}
                        className="min-w-[36px] min-h-[36px] rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 3. Personal Outreach Bio for Recruiter Cold Emails */}
          <section className="bg-white rounded-2xl border border-slate-200/90 p-5 space-y-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">Your Outreach Profile</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                AI uses this background whenever you ask it to write cold emails to recruiters or hiring managers.
              </p>
            </div>
            <textarea
              rows={4}
              maxLength={1200}
              value={bioDraft}
              onChange={(e) => setBioDraft(e.target.value)}
              onBlur={handleSaveBio}
              placeholder="e.g., Full-stack software engineer (React, Node.js, TypeScript, Python). Built production AI apps serving 10k+ users. Looking for SWE roles or internships. Portfolio: https://..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 leading-relaxed focus:outline-none focus:border-blue-600 resize-y"
            />
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                {bioDraft.length} / 1200
              </span>
              <button
                type="button"
                onClick={handleSaveBio}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
              >
                Save Profile
              </button>
            </div>
          </section>

          {/* 4. Recent Digest History */}
          {digests.length > 0 && (
            <section className="bg-white rounded-2xl border border-slate-200/90 p-5 space-y-3">
              <h3 className="text-base font-bold text-slate-900">Recent Digest Log</h3>
              <div className="divide-y divide-slate-100">
                {digests.slice(0, 8).map((d) => (
                  <div key={d.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={
                          d.status === 'important'
                            ? 'font-semibold text-blue-700'
                            : 'font-semibold text-emerald-700'
                        }
                      >
                        {d.status === 'important' ? 'Important Updates' : 'All Clear'}
                      </span>
                      <span className="text-slate-400 font-mono tabular-nums">
                        {formatDigestTime(d.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {d.summary}
                    </p>
                    <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                      {d.importantCount} important · {d.cleanupCount} cleanup candidates · {d.estimatedKbSaved} KB
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
