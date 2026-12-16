import React, { useRef, useState } from 'react';
import { BookOpen, Sparkles } from 'lucide-react';
import { aiService } from '../../services/aiService';
import { useToast } from '../../context/ToastContext';
import { runWithActionProgress } from '../../utils/actionProgress';
import { AiMarkdownRenderer } from '../ai/AiMarkdownRenderer';

interface KbAssistantPanelProps {
  onSelectSource: (articleId: string) => void;
}

export const KbAssistantPanel: React.FC<KbAssistantPanelProps> = React.memo(({ onSelectSource }) => {
  const { showToast } = useToast();
  const [kbQuestion, setKbQuestion] = useState('');
  const [kbAnswer, setKbAnswer] = useState<string | null>(null);
  const [kbSources, setKbSources] = useState<Array<{ id: string; title: string; category: string }>>([]);
  const [askingAi, setAskingAi] = useState(false);
  const askLockRef = useRef(false);

  const handleAskKb = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = kbQuestion.trim();
    if (!query || askingAi || askLockRef.current) return;
    askLockRef.current = true;
    setAskingAi(true);
    try {
      const res = await runWithActionProgress(
        'Searching Knowledge Base with AI...',
        () => aiService.askKnowledgeBase(query),
        `kb-ask-${query.toLowerCase()}`
      );
      if (res?.success && res.data) {
        setKbAnswer(res.data.text);
        setKbSources(res.data.sources || []);
      }
    } catch {
      showToast('Knowledge Base Assistant failed', 'error');
    } finally {
      askLockRef.current = false;
      setAskingAi(false);
    }
  };

  return (
    <div className="p-5 rounded-2xl bg-gradient-to-br from-purple-50/80 to-blue-50/70 dark:from-purple-950/30 dark:to-blue-950/20 border border-purple-200 dark:border-purple-900/60 space-y-3">
      <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
        <Sparkles className="w-4 h-4 text-purple-600" />
        <span>Knowledge Base AI Assistant</span>
      </div>
      <form onSubmit={handleAskKb} className="flex gap-2">
        <input
          type="text"
          value={kbQuestion}
          onChange={(e) => setKbQuestion(e.target.value)}
          placeholder="Ask a question grounded in your company documentation (e.g., What is the Urgent SLA target?)"
          className="flex-1 px-3.5 py-2 text-xs sm:text-sm rounded-xl border border-purple-200 dark:border-purple-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
        />
        <button
          type="submit"
          disabled={askingAi}
          className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
        >
          {askingAi ? 'Searching...' : 'Ask KB AI'}
        </button>
      </form>
      {kbAnswer && (
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
          <AiMarkdownRenderer text={kbAnswer} />
          {kbSources.length > 0 && (
            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
              <span className="font-semibold">Cited Sources:</span>
              {kbSources.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onSelectSource(s.id)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:underline font-medium cursor-pointer"
                >
                  <BookOpen className="w-3 h-3" />
                  <span>{s.title}</span>
                  <span className="opacity-70">({s.category})</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
