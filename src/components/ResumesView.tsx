import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  ExternalLink,
  FileText,
  GitBranch,
  Globe,
  Loader2,
  RefreshCw,
  Star,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import type {
  CandidateContactProfile,
  GithubRepoItem,
  StoredResume,
} from '../types/mail';
import { sanitizeHttpUrl } from '../lib/aiClient';

interface ResumesViewProps {
  resumes: StoredResume[];
  githubRepos: GithubRepoItem[];
  contactProfile: CandidateContactProfile;
  isUploadingResume: boolean;
  isSyncingGithub: boolean;
  onUploadResumes: (files: FileList, customName?: string, targetRole?: string) => void;
  onDeleteResume: (id: string) => Promise<void>;
  onSaveContactProfile: (profile: CandidateContactProfile) => void;
  onSyncGithub: (usernameOrUrl: string) => Promise<void>;
}

export const ResumesView: React.FC<ResumesViewProps> = ({
  resumes,
  githubRepos,
  contactProfile,
  isUploadingResume,
  isSyncingGithub,
  onUploadResumes,
  onDeleteResume,
  onSaveContactProfile,
  onSyncGithub,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [resumeName, setResumeName] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [repoSearch, setRepoSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [profileDraft, setProfileDraft] = useState<CandidateContactProfile>(contactProfile);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setProfileDraft(contactProfile);
  }, [contactProfile]);

  const showSaved = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(null), 2400);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveContactProfile(profileDraft);
    showSaved('Contact card saved');
  };

  const handleSyncGithubClick = async () => {
    const source = profileDraft.githubUsername.trim() || profileDraft.githubUrl.trim();
    if (!source) return;
    await onSyncGithub(source);
    showSaved('GitHub repos synced');
  };

  const scoreTone = (score: number) => {
    if (score >= 82) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (score >= 68) return 'bg-amber-50 text-amber-800 border-amber-200';
    return 'bg-red-50 text-red-700 border-red-200';
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#F6F7F9]">
      <div className="bg-white border-b border-slate-200/80 px-4 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Resumes, ATS & GitHub RAG</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Upload unlimited resumes — AI detects the exact role (SDE, AI, Backend, FDE, Full-Stack), scores like HR/Google ATS, auto-names each resume, and indexes into RAG silently without cluttering Chat.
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
          {/* 1. Multi-Resume Upload & ATS Library */}
          <section className="bg-white rounded-2xl border border-slate-200/90 p-5 space-y-4">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.txt,.md"
              multiple
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onUploadResumes(
                    e.target.files,
                    resumeName.trim() || undefined,
                    targetRole.trim() || undefined
                  );
                  setResumeName('');
                  setTargetRole('');
                }
                e.target.value = '';
              }}
              className="hidden"
            />

            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Award className="w-5 h-5 text-blue-600 shrink-0" />
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Named Resume Vault ({resumes.length} stored)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Leave the name blank to let AI auto-name each resume by its exact role (e.g. "SDE Resume", "AI Engineer Resume") and score it with a strict HR/Google ATS rubric.
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-[#F6F7F9] p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="text"
                maxLength={80}
                value={resumeName}
                onChange={(e) => setResumeName(e.target.value)}
                placeholder="Resume label (optional, e.g. AI Engineer Resume)"
                className="sm:col-span-4 min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
              />
              <input
                type="text"
                maxLength={80}
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="Target role for ATS (e.g. Full-Stack / AI Engineer)"
                className="sm:col-span-4 min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
              />
              <button
                type="button"
                disabled={isUploadingResume}
                onClick={() => fileInputRef.current?.click()}
                className="sm:col-span-4 min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {isUploadingResume ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                {isUploadingResume ? 'Running ATS & RAG…' : 'Upload Resume(s) PDF/TXT'}
              </button>
            </div>

            {resumes.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">
                No resumes uploaded yet. Upload your first PDF/TXT resume above to get an instant ATS score, auto-extract your links, and enable 1-tap PDF attachments in outreach drafts.
              </p>
            ) : (
              <div className="space-y-2.5">
                {resumes.map((r) => {
                  const expanded = expandedId === r.id;
                  const ats = r.atsReport;
                  return (
                    <div
                      key={r.id}
                      className="rounded-xl border border-slate-200/90 bg-white overflow-hidden"
                    >
                      <div className="p-3.5 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setExpandedId(expanded ? null : r.id)}
                          className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer"
                        >
                          <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-bold text-slate-900 truncate">{r.name}</p>
                              {ats && (
                                <span
                                  className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full border ${scoreTone(
                                    ats.score
                                  )}`}
                                >
                                  ATS {ats.score}/100 · {ats.grade}
                                </span>
                              )}
                              {r.targetRole && (
                                <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                  {r.targetRole}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">
                              {r.fileName} · {Math.max(1, Math.round(r.sizeBytes / 1024))} KB · Indexed for RAG & MIME attach
                            </p>
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setExpandedId(expanded ? null : r.id)}
                            aria-label="Toggle ATS report"
                            className="min-w-[34px] min-h-[34px] rounded-lg text-slate-500 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                          >
                            {expanded ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteResume(r.id)}
                            aria-label={`Delete ${r.name}`}
                            className="min-w-[34px] min-h-[34px] rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {expanded && ats && (
                        <div className="px-4 pb-4 pt-2 border-t border-slate-100 bg-[#F6F7F9]/60 space-y-3 text-xs">
                          {ats.matchedKeywords.length > 0 && (
                            <div>
                              <p className="font-semibold text-slate-700 mb-1">Matched ATS Keywords</p>
                              <div className="flex flex-wrap gap-1.5">
                                {ats.matchedKeywords.map((kw) => (
                                  <span
                                    key={kw}
                                    className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px]"
                                  >
                                    {kw}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}

                          {ats.missingKeywords.length > 0 && (
                            <div>
                              <p className="font-semibold text-slate-700 mb-1">Missing High-Impact Keywords</p>
                              <div className="flex flex-wrap gap-1.5">
                                {ats.missingKeywords.map((kw) => (
                                  <span
                                    key={kw}
                                    className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[11px]"
                                  >
                                    + {kw}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {ats.strengths.length > 0 && (
                              <div className="rounded-xl bg-white p-3 border border-slate-200/80 space-y-1">
                                <p className="font-semibold text-emerald-700">What Passes ATS</p>
                                <ul className="list-disc pl-4 space-y-1 text-slate-600">
                                  {ats.strengths.map((s, idx) => (
                                    <li key={idx}>{s}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            {ats.improvements.length > 0 && (
                              <div className="rounded-xl bg-white p-3 border border-slate-200/80 space-y-1">
                                <p className="font-semibold text-amber-700">How to Improve Score</p>
                                <ul className="list-disc pl-4 space-y-1 text-slate-600">
                                  {ats.improvements.map((s, idx) => (
                                    <li key={idx}>{s}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 2. Candidate Signature & Contact Card (Auto-Included in Cold Outreach) */}
          <section className="bg-white rounded-2xl border border-slate-200/90 p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <UserCheck className="w-5 h-5 text-blue-600 shrink-0" />
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Outreach Signature & Links Card
                </h3>
                <p className="text-xs text-slate-500">
                  Auto-filled when you upload a resume. AI includes these links, phone, and Gmail cleanly in founder & HR outreach drafts.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={profileDraft.fullName}
                  onChange={(e) => setProfileDraft((p) => ({ ...p, fullName: e.target.value }))}
                  placeholder="Full Name (e.g. Aayush Shelar)"
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                />
                <input
                  type="text"
                  value={profileDraft.currentStatus}
                  onChange={(e) => setProfileDraft((p) => ({ ...p, currentStatus: e.target.value }))}
                  placeholder="Present status (e.g. Full-Stack & AI Engineer in Mumbai)"
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                />
                <input
                  type="tel"
                  value={profileDraft.phone}
                  onChange={(e) => setProfileDraft((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="Mobile No (e.g. +91 98XXXXXXXX)"
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                />
                <input
                  type="email"
                  value={profileDraft.email}
                  onChange={(e) => setProfileDraft((p) => ({ ...p, email: e.target.value }))}
                  placeholder="Gmail address"
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="url"
                  value={profileDraft.portfolioUrl}
                  onChange={(e) => setProfileDraft((p) => ({ ...p, portfolioUrl: e.target.value }))}
                  placeholder="Portfolio URL"
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                />
                <input
                  type="url"
                  value={profileDraft.githubUrl}
                  onChange={(e) => setProfileDraft((p) => ({ ...p, githubUrl: e.target.value }))}
                  placeholder="GitHub Profile URL"
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                />
                <input
                  type="url"
                  value={profileDraft.linkedinUrl}
                  onChange={(e) => setProfileDraft((p) => ({ ...p, linkedinUrl: e.target.value }))}
                  placeholder="LinkedIn Profile URL"
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  Save Contact Card
                </button>
              </div>
            </form>
          </section>

          {/* 3. Live GitHub Repo Sync for RAG */}
          <section className="bg-white rounded-2xl border border-slate-200/90 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <GitBranch className="w-5 h-5 text-blue-600 shrink-0" />
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    GitHub Projects RAG ({githubRepos.length} synced)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Fetch all your public GitHub repos so AI automatically picks the most relevant projects for each startup founder or CTO email.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={profileDraft.githubUsername}
                onChange={(e) =>
                  setProfileDraft((p) => ({ ...p, githubUsername: e.target.value }))
                }
                placeholder="GitHub username or URL (e.g. your-handle)"
                className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
              />
              <button
                type="button"
                disabled={
                  isSyncingGithub ||
                  (!profileDraft.githubUsername.trim() && !profileDraft.githubUrl.trim())
                }
                onClick={() => void handleSyncGithubClick()}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingGithub ? 'animate-spin' : ''}`} />
                {isSyncingGithub ? 'Syncing Repos…' : 'Sync GitHub Repos'}
              </button>
            </div>

            {githubRepos.length > 0 && (
              <div className="space-y-3">
                <input
                  type="text"
                  value={repoSearch}
                  onChange={(e) => setRepoSearch(e.target.value)}
                  placeholder={`Filter all ${githubRepos.length} synced repositories by name, language, or keyword…`}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F6F7F9] border border-slate-200 text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[460px] overflow-y-auto pr-1">
                  {githubRepos
                    .filter((repo) => {
                      const q = repoSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        repo.name.toLowerCase().includes(q) ||
                        repo.description.toLowerCase().includes(q) ||
                        repo.language.toLowerCase().includes(q)
                      );
                    })
                    .map((repo) => (
                      <div
                        key={repo.id}
                        className="rounded-xl border border-slate-200/80 bg-[#F6F7F9]/60 p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <a
                            href={sanitizeHttpUrl(repo.url) || '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-bold text-slate-900 hover:text-blue-600 truncate flex items-center gap-1"
                          >
                            <Code2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                            {repo.name}
                          </a>
                          <div className="flex items-center gap-2 text-[11px] text-slate-500 shrink-0">
                            <span>{repo.language}</span>
                            {repo.stars > 0 && (
                              <span className="flex items-center gap-0.5 font-mono">
                                <Star className="w-3 h-3 text-amber-500" />
                                {repo.stars}
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">
                          {repo.description || 'Public repository'}
                        </p>
                        {sanitizeHttpUrl(repo.homepage) && (
                          <a
                            href={sanitizeHttpUrl(repo.homepage)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] text-blue-600 hover:underline inline-flex items-center gap-1"
                          >
                            <Globe className="w-3 h-3" />
                            Live Demo
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>
                    ))}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
