import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, LifeBuoy, Tag } from 'lucide-react';
import { KnowledgeArticle } from '../../types';
import { enterpriseService } from '../../services/enterpriseService';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { runWithActionProgress } from '../../utils/actionProgress';
import { useRegisterOpenForm } from '../../hooks/useChatbotFormListener';
import { Modal } from '../common/Modal';

interface KbArticleModalProps {
  isOpen: boolean;
  article: KnowledgeArticle | null;
  chatbotPrefill?: Record<string, string | number | null> | null;
  onClose: () => void;
  onCreated: () => Promise<void> | void;
  onSelectTag?: (tag: string) => void;
}

export const KbArticleModal: React.FC<KbArticleModalProps> = React.memo(({
  isOpen,
  article,
  chatbotPrefill,
  onClose,
  onCreated,
  onSelectTag,
}) => {
  useRegisterOpenForm('knowledge', isOpen && !article);
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const canReadTickets = hasPermission('tickets.read');

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Support SOP');
  const [content, setContent] = useState('');
  const [tags, setTags] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  useEffect(() => {
    if (!isOpen || article) return;
    if (chatbotPrefill) {
      const str = (k: string) =>
        chatbotPrefill[k] !== null && chatbotPrefill[k] !== undefined ? String(chatbotPrefill[k]) : '';
      setTitle(str('title'));
      setCategory(str('category') || 'Support SOP');
      setContent(str('content'));
      setTags(str('tags'));
    } else {
      setTitle('');
      setCategory('Support SOP');
      setContent('');
      setTags('');
    }
  }, [isOpen, article, chatbotPrefill]);

  const handleCreateArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedContent = content.trim();
    if (!trimmedTitle || !trimmedContent || submitting || submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const res = await runWithActionProgress(
        'Publishing Knowledge Base article...',
        () =>
          enterpriseService.createKnowledgeArticle({
            title: trimmedTitle,
            category,
            content: trimmedContent,
            tags,
            status: 'Published',
          }),
        `kb-create-${trimmedTitle.toLowerCase()}`
      );
      if (res?.success) {
        showToast('Published Knowledge Base article', 'success');
        setTitle('');
        setContent('');
        setTags('');
        onClose();
        await onCreated();
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to publish article', 'error');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  if (article) {
    return (
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={article.title}
        subtitle={`${article.category} • Authored by ${article.authorName}`}
      >
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold">
              <BookOpen className="w-3 h-3" />
              <span>{article.category}</span>
            </span>
            {article.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => {
                  onSelectTag?.(tag);
                  onClose();
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-blue-600 cursor-pointer"
              >
                <Tag className="w-2.5 h-2.5" />
                <span>{tag}</span>
              </button>
            ))}
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-line">
            {article.content}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            {canReadTickets ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  const q = article.tags[0] || article.category;
                  navigate(`/tickets?search=${encodeURIComponent(q)}`);
                }}
                className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 hover:underline font-semibold cursor-pointer"
              >
                <LifeBuoy className="w-3.5 h-3.5" />
                <span>View Related Support Tickets</span>
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-blue-600 text-white font-semibold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Publish Knowledge Base Article"
      subtitle="Add documentation used by staff and the Knowledge Base AI Assistant."
    >
      <form onSubmit={handleCreateArticle} className="space-y-3 text-xs">
        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Article Title"
          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
        >
          <option value="Support SOP">Support SOP</option>
          <option value="Sales Playbook">Sales Playbook</option>
          <option value="Product Docs">Product Docs</option>
          <option value="Security & Compliance">Security &amp; Compliance</option>
        </select>
        <textarea
          rows={5}
          required
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Write the full procedure, policy, or FAQ..."
          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
        />
        <input
          type="text"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          placeholder="Comma-separated tags (e.g., sla, escalation, billing)"
          className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
        />
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Publishing...' : 'Publish'}
          </button>
        </div>
      </form>
    </Modal>
  );
});
