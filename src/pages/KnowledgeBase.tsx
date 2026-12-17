import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowUpRight, BookOpen, Plus, Search, Trash2 } from 'lucide-react';
import { KnowledgeArticle } from '../types';
import { enterpriseService } from '../services/enterpriseService';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { runWithActionProgress } from '../utils/actionProgress';
import { PageHeader } from '../components/common/PageHeader';
import { LoadingSkeleton } from '../components/common/LoadingSkeleton';
import { KbAssistantPanel } from '../components/knowledge/KbAssistantPanel';
import { KbArticleModal } from '../components/knowledge/KbArticleModal';
import { useChatbotFormListener } from '../hooks/useChatbotFormListener';

export const KnowledgeBase: React.FC = () => {
  const { hasPermission, role } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [articles, setArticles] = useState<KnowledgeArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [categoryFilter, setCategoryFilter] = useState('All');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedArticle, setSelectedArticle] = useState<KnowledgeArticle | null>(null);

  const handleChatbotKbOpen = useCallback(() => {
    setSelectedArticle(null);
    setIsModalOpen(true);
  }, []);
  const { chatbotPrefill: chatbotKbPrefill, clearChatbotPrefill: clearChatbotKbPrefill } =
    useChatbotFormListener('knowledge', handleChatbotKbOpen);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const deleteLockRef = useRef<Set<string>>(new Set());

  const canManageKb = hasPermission('kb.manage');
  const canDeleteKb = role === 'Super Admin' || role === 'Admin' || role === 'Manager';

  const loadArticles = useCallback(async () => {
    setLoading(true);
    try {
      const res = await enterpriseService.getKnowledgeArticles({ search, category: categoryFilter });
      if (res.success && Array.isArray(res.data)) setArticles(res.data);
    } catch {
      showToast('Failed to load Knowledge Base articles', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, showToast]);

  useEffect(() => {
    void loadArticles();
  }, [loadArticles]);

  useEffect(() => {
    const paramSearch = searchParams.get('search');
    const openId = searchParams.get('open');
    if (paramSearch && paramSearch !== search) {
      setSearch(paramSearch);
    }
    if (openId && articles.length > 0) {
      const match = articles.find((a) => a.id === openId);
      if (match) {
        setSelectedArticle(match);
        setIsModalOpen(true);
      }
      const next = new URLSearchParams(searchParams);
      next.delete('open');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, articles, search]);

  const handleSelectSource = useCallback(
    async (articleId: string) => {
      let match = articles.find((a) => a.id === articleId);
      if (!match) {
        const res = await enterpriseService.getKnowledgeArticles({});
        if (res.success && Array.isArray(res.data)) {
          match = res.data.find((a) => a.id === articleId);
        }
      }
      if (match) {
        setSelectedArticle(match);
        setIsModalOpen(true);
      }
    },
    [articles]
  );

  const handleOpenCreate = useCallback(() => {
    setSelectedArticle(null);
    setIsModalOpen(true);
  }, []);

  const handleOpenArticle = useCallback((art: KnowledgeArticle) => {
    setSelectedArticle(art);
    setIsModalOpen(true);
  }, []);

  return (
    <div className="space-y-6 w-full min-w-0">
      <PageHeader
        title="Knowledge Base & AI Assistant"
        subtitle="Internal SOPs, product playbooks, and RAG-grounded AI answers."
        badge="Knowledge"
        actions={
          canManageKb ? (
            <button
              type="button"
              onClick={handleOpenCreate}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Publish Article</span>
            </button>
          ) : null
        }
      />

      <KbAssistantPanel onSelectSource={handleSelectSource} />

      {/* Article Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search articles and tags..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
        >
          <option value="All">All Categories</option>
          <option value="Support SOP">Support SOP</option>
          <option value="Sales Playbook">Sales Playbook</option>
          <option value="Product Docs">Product Docs</option>
          <option value="Security & Compliance">Security &amp; Compliance</option>
        </select>
      </div>

      {loading ? (
        <LoadingSkeleton count={4} />
      ) : articles.length === 0 ? (
        <div className="p-8 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
          No articles matched your current filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {articles.map((art) => (
            <div
              key={art.id}
              onClick={() => handleOpenArticle(art)}
              className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 transition-colors cursor-pointer space-y-2.5 group"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <BookOpen className="w-4 h-4 text-blue-500 shrink-0" />
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 flex items-center gap-1 truncate">
                    <span className="truncate">{art.title}</span>
                    <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 shrink-0" />
                  </h3>
                </div>
                <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                  {art.category}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                {art.content}
              </p>
              <div className="flex items-center justify-between pt-2 text-[11px] text-slate-500">
                <span>
                  By {art.authorName} • Tags: {art.tags.join(', ') || 'general'}
                </span>
                {canDeleteKb && (
                  <button
                    type="button"
                    disabled={deletingId === art.id}
                    onClick={async (e) => {
                      e.stopPropagation();
                      const key = `kb-delete-${art.id}`;
                      if (deleteLockRef.current.has(key)) return;
                      deleteLockRef.current.add(key);
                      setDeletingId(art.id);
                      try {
                        await runWithActionProgress(
                          'Deleting article...',
                          async () => {
                            await enterpriseService.deleteKnowledgeArticle(art.id);
                            showToast('Article deleted', 'info');
                            await loadArticles();
                          },
                          key
                        );
                      } finally {
                        deleteLockRef.current.delete(key);
                        setDeletingId(null);
                      }
                    }}
                    className="text-rose-600 hover:underline inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <KbArticleModal
        isOpen={isModalOpen}
        article={selectedArticle}
        chatbotPrefill={chatbotKbPrefill}
        onClose={() => {
          setIsModalOpen(false);
          setSelectedArticle(null);
          clearChatbotKbPrefill();
        }}
        onCreated={loadArticles}
        onSelectTag={(tag) => setSearch(tag)}
      />
    </div>
  );
};
