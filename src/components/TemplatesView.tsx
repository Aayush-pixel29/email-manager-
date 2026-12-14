import React, { useMemo, useState } from 'react';
import { Check, Copy, Edit3, Plus, Send, Trash2, X } from 'lucide-react';
import type { OutreachTemplate, TemplateCategory } from '../types/mail';

interface TemplatesViewProps {
  templates: OutreachTemplate[];
  onCreateTemplate: (input: {
    title: string;
    category: TemplateCategory;
    subject: string;
    body: string;
  }) => Promise<void>;
  onUpdateTemplate: (
    id: string,
    input: { title: string; category: TemplateCategory; subject: string; body: string }
  ) => Promise<void>;
  onDeleteTemplate: (id: string) => Promise<void>;
  onUseInChat: (template: OutreachTemplate) => void;
  onLoadProTemplates?: () => Promise<void>;
}

const CATEGORIES: Array<{ value: 'all' | TemplateCategory; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'recruiter', label: 'Recruiter' },
  { value: 'referral', label: 'Referral' },
  { value: 'follow_up', label: 'Follow-Up' },
  { value: 'cold_pitch', label: 'Cold Pitch' },
  { value: 'custom', label: 'Custom' },
];

function categoryName(cat: TemplateCategory): string {
  switch (cat) {
    case 'recruiter':
      return 'Recruiter Outreach';
    case 'referral':
      return 'Referral Note';
    case 'follow_up':
      return 'Follow-Up';
    case 'cold_pitch':
      return 'Cold Pitch';
    default:
      return 'Custom';
  }
}

export const TemplatesView: React.FC<TemplatesViewProps> = ({
  templates,
  onCreateTemplate,
  onUpdateTemplate,
  onDeleteTemplate,
  onUseInChat,
  onLoadProTemplates,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'all' | TemplateCategory>('all');
  const [editing, setEditing] = useState<OutreachTemplate | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<TemplateCategory>('recruiter');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');

  const visibleTemplates = useMemo(() => {
    if (selectedCategory === 'all') return templates;
    return templates.filter((t) => t.category === selectedCategory);
  }, [templates, selectedCategory]);

  const openCreateModal = () => {
    setEditing(null);
    setTitle('');
    setCategory('recruiter');
    setSubject('');
    setBody('');
    setIsCreating(true);
  };

  const openEditModal = (tpl: OutreachTemplate) => {
    setIsCreating(false);
    setEditing(tpl);
    setTitle(tpl.title);
    setCategory(tpl.category);
    setSubject(tpl.subject);
    setBody(tpl.body);
  };

  const closeModal = () => {
    setIsCreating(false);
    setEditing(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !subject.trim() || !body.trim()) return;
    setIsSaving(true);
    try {
      if (editing) {
        await onUpdateTemplate(editing.id, {
          title: title.trim(),
          category,
          subject: subject.trim(),
          body: body.trim(),
        });
      } else {
        await onCreateTemplate({
          title: title.trim(),
          category,
          subject: subject.trim(),
          body: body.trim(),
        });
      }
      closeModal();
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopy = async (tpl: OutreachTemplate) => {
    try {
      await navigator.clipboard.writeText(`Subject: ${tpl.subject}\n\n${tpl.body}`);
      setCopiedId(tpl.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#F6F7F9]">
      <div className="bg-white border-b border-slate-200/80 px-4 sm:px-6 py-4 space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Outreach Templates</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Recruiter cold emails and follow-ups ready for AI personalization in chat.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onLoadProTemplates && (
              <button
                type="button"
                onClick={() => void onLoadProTemplates()}
                className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                Load Pro Pack
              </button>
            )}
            <button
              type="button"
              onClick={openCreateModal}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Template
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
          {CATEGORIES.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setSelectedCategory(item.value)}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                selectedCategory === item.value
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
        {visibleTemplates.length === 0 ? (
          <div className="py-16 text-center space-y-3 max-w-sm mx-auto">
            <p className="text-sm font-semibold text-slate-900">No templates in this category</p>
            <p className="text-xs text-slate-500">
              Create your own recruiter cold-outreach or referral script so AI can personalize and send it on demand.
            </p>
          </div>
        ) : (
          <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleTemplates.map((tpl) => (
              <div
                key={tpl.id}
                className="bg-white rounded-2xl border border-slate-200/90 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-blue-600">
                        {categoryName(tpl.category)}
                      </p>
                      <h3 className="text-base font-bold text-slate-900 mt-0.5 leading-snug">
                        {tpl.title}
                      </h3>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopy(tpl)}
                        aria-label="Copy template"
                        title="Copy"
                        className="min-w-[36px] min-h-[36px] rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        {copiedId === tpl.id ? (
                          <Check className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(tpl)}
                        aria-label="Edit template"
                        title="Edit"
                        className="min-w-[36px] min-h-[36px] rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTemplate(tpl.id)}
                        aria-label="Delete template"
                        title="Delete"
                        className="min-w-[36px] min-h-[36px] rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600">
                    <span className="font-semibold text-slate-800">Subject:</span> {tpl.subject}
                  </p>

                  <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line line-clamp-5 pt-2 border-t border-slate-100">
                    {tpl.body}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onUseInChat(tpl)}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Personalize in Chat
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Template Modal */}
      {(isCreating || editing) && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto mt-3 sm:hidden" />

            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {editing ? 'Edit Template' : 'New Outreach Template'}
              </h3>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close modal"
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Template Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., SWE Recruiter Cold Email"
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as TemplateCategory)}
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 bg-white focus:outline-none focus:border-blue-600"
                  >
                    <option value="recruiter">Recruiter Outreach</option>
                    <option value="referral">Warm Referral</option>
                    <option value="follow_up">Interview Follow-Up</option>
                    <option value="cold_pitch">Cold Pitch</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Subject Line
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Use placeholders like {{company}} or {{role}}"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Email Body
                </label>
                <textarea
                  rows={8}
                  required
                  maxLength={4000}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Hi {{recruiter_name}}, ..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 leading-relaxed focus:outline-none focus:border-blue-600 resize-y"
                />
              </div>
            </div>

            <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-end gap-2.5 pb-safe">
              <button
                type="button"
                onClick={closeModal}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 cursor-pointer disabled:opacity-50"
              >
                {isSaving ? 'Saving…' : 'Save Template'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
