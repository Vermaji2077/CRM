import React, { useState, useRef, useEffect } from 'react';
import {
  Sparkles,
  Send,
  Copy,
  Check,
  FileText,
  TrendingUp,
  RefreshCw,
  ExternalLink,
  Users as UsersIcon,
  ShieldAlert,
  RotateCcw,
  Languages,
  ArrowLeft,
  Paperclip,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { aiService } from '../services/aiService';
import { AiChatMessage, AiTokenQuotaSummary } from '../types';
import { Avatar } from '../components/common/Avatar';
import { AiMarkdownRenderer } from '../components/ai/AiMarkdownRenderer';
import { AiExtractedActionsPanel } from '../components/ai/AiExtractedActionsPanel';
import { AiFormFillPanel } from '../components/ai/AiFormFillPanel';
import { AiTokenUsageBar } from '../components/ai/AiTokenUsageBar';
import { AiPendingAttachmentBar, AiUserAttachmentsView } from '../components/ai/AiAttachmentBlocks';
import { copyFormattedMarkdown } from '../utils/aiClipboardFormatter';
import {
  PreparedChatAttachment,
  SUPPORTED_UPLOAD_ACCEPT,
  prepareChatAttachment,
} from '../utils/aiFileReader';
import {
  clearAiChatSession,
  loadAiChatSession,
  saveAiChatSession,
} from '../utils/aiChatSessionStore';
import { detectRequestedAutoActions } from '../utils/crmDocumentExtractor';
import {
  CRM_FORM_SCHEMAS,
  buildFormFillFromExtractedData,
  detectFormFillIntent,
} from '../utils/crmFormFillExtractor';
import { dispatchChatbotFormFill } from '../utils/aiFormFillBridge';
import { filterAutoActionsByPermission } from '../utils/crmAiGuardrails';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import {
  AI_CHAT_LANGUAGES,
  AI_CHAT_LANGUAGE_STORAGE_KEY,
  AiChatLanguage,
  getChatbotUiStrings,
  getNextStepSuggestions,
  isValidAiChatLanguage,
} from '../utils/aiChatbotLanguages';

export const AiAssistant: React.FC = () => {
  const { currentUser, currentOrg, hasPermission } = useAuth();
  const { showToast } = useToast();
  const { t, language: appLanguage } = useLanguage();
  const navigate = useNavigate();
  const isViewerRole = currentUser?.role === 'Viewer';

  const handleExitFullscreen = () => {
    if (typeof window !== 'undefined' && window.history.state?.idx > 0) {
      navigate(-1);
    } else {
      navigate('/dashboard');
    }
  };

  const [chatLanguage, setChatLanguage] = useState<AiChatLanguage>(() => {
    if (typeof localStorage === 'undefined') return 'auto';
    const saved = localStorage.getItem(AI_CHAT_LANGUAGE_STORAGE_KEY);
    return isValidAiChatLanguage(saved) ? saved : 'auto';
  });

  const ui = getChatbotUiStrings(chatLanguage, appLanguage);
  const chipRequestLanguage: AiChatLanguage =
    chatLanguage === 'auto' ? (appLanguage === 'en' ? 'auto' : appLanguage) : chatLanguage;

  const buildWelcomeMessage = (strings = ui): AiChatMessage => ({
    id: 'msg_0',
    sender: 'assistant',
    provider: 'Groq AI',
    text: strings.welcomeFull(
      currentUser?.name || 'there',
      currentOrg?.name || 'Inbox Infotech Pvt. Ltd.',
      currentUser?.role
    ),
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    suggestedActions: [
      strings.quickActions.hotLeads.label,
      strings.quickActions.riskAnalysis.label,
      isViewerRole ? strings.openTasksAction.label : strings.quickActions.draftEmail.label,
      strings.quickActions.pipelineAudit.label,
    ],
  });

  const sessionScopeKey = `${currentOrg?.id || 'org_inbox_01'}:${currentUser?.id || 'guest'}:${currentUser?.role || 'Viewer'}`;

  const [messages, setMessages] = useState<AiChatMessage[]>(() => {
    const saved = loadAiChatSession(currentOrg?.id, currentUser?.id, currentUser?.role);
    return saved?.messages?.length ? saved.messages : [buildWelcomeMessage()];
  });
  const [inputPrompt, setInputPrompt] = useState(
    () => loadAiChatSession(currentOrg?.id, currentUser?.id, currentUser?.role)?.inputPrompt || ''
  );
  const [pendingAttachment, setPendingAttachment] = useState<PreparedChatAttachment | null>(
    () => loadAiChatSession(currentOrg?.id, currentUser?.id, currentUser?.role)?.pendingAttachment || null
  );
  const [isTyping, setIsTyping] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [tokenQuota, setTokenQuota] = useState<AiTokenQuotaSummary | null>(null);
  const canManageTokenLimit =
    currentUser?.role === 'Super Admin' || currentUser?.role === 'Admin';

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastScopeKeyRef = useRef<string>(sessionScopeKey);
  const lastSavedScopeKeyRef = useRef<string>(sessionScopeKey);

  useEffect(() => {
    let cancelled = false;
    setTokenQuota(null);
    const refreshQuota = () => {
      aiService
        .getTokenUsage()
        .then((res) => {
          if (!cancelled && res.success && res.data) {
            setTokenQuota(res.data);
          }
        })
        .catch(() => {});
    };
    refreshQuota();
    const onQuotaUpdated = () => refreshQuota();
    window.addEventListener('inbox:ai-quota-updated', onQuotaUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener('inbox:ai-quota-updated', onQuotaUpdated);
    };
  }, [currentOrg?.id, currentUser?.id]);

  useEffect(() => {
    if (lastScopeKeyRef.current !== sessionScopeKey) {
      lastScopeKeyRef.current = sessionScopeKey;
      setIsTyping(false);
      const saved = loadAiChatSession(currentOrg?.id, currentUser?.id, currentUser?.role);
      setMessages(saved?.messages?.length ? saved.messages : [buildWelcomeMessage()]);
      setInputPrompt(saved?.inputPrompt || '');
      setPendingAttachment(saved?.pendingAttachment || null);
    }
  }, [sessionScopeKey, currentOrg?.id, currentOrg?.name, currentUser?.id, currentUser?.name, currentUser?.role]);

  useEffect(() => {
    if (lastSavedScopeKeyRef.current !== sessionScopeKey) {
      lastSavedScopeKeyRef.current = sessionScopeKey;
      return;
    }
    if (currentUser?.id) {
      saveAiChatSession(
        currentOrg?.id,
        {
          messages,
          inputPrompt,
          pendingAttachment,
        },
        currentUser.id,
        currentUser.role
      );
    }
  }, [messages, inputPrompt, pendingAttachment, sessionScopeKey, currentOrg?.id, currentUser?.id, currentUser?.role]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [messages, isTyping]);

  const handleLanguageChange = (nextLang: AiChatLanguage) => {
    setChatLanguage(nextLang);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AI_CHAT_LANGUAGE_STORAGE_KEY, nextLang);
    }
    const nextUi = getChatbotUiStrings(nextLang, appLanguage);
    setMessages((prev) => (prev.length <= 1 ? [buildWelcomeMessage(nextUi)] : prev));
  };

  const QUICK_CHIPS = [
    {
      title: ui.quickActions.hotLeads.label,
      subtitle: 'Top AI-scored prospects & scores',
      action: ui.quickActions.hotLeads.prompt,
      icon: UsersIcon,
    },
    {
      title: ui.quickActions.riskAnalysis.label,
      subtitle: 'Detect blockers & overdue closes',
      action: ui.quickActions.riskAnalysis.prompt,
      icon: ShieldAlert,
    },
    ...(isViewerRole
      ? [
          {
            title: ui.openTasksAction.label,
            subtitle: 'View pending CRM follow-ups (read-only)',
            action: ui.openTasksAction.prompt,
            icon: FileText,
          },
        ]
      : [
          {
            title: ui.quickActions.draftEmail.label,
            subtitle: 'Ready-to-send email template',
            action: ui.quickActions.draftEmail.prompt,
            icon: FileText,
          },
        ]),
    {
      title: ui.quickActions.pipelineAudit.label,
      subtitle: 'Executive SWOT & action plan',
      action: ui.quickActions.pipelineAudit.prompt,
      icon: TrendingUp,
    },
  ];

  const handleFileSelected = async (file?: File | null) => {
    if (!file) return;
    try {
      const prepared = await prepareChatAttachment(file);
      setPendingAttachment(prepared);
    } catch (err: any) {
      showToast(err?.message || 'Unable to attach selected file.', 'error');
    }
  };

  const dispatchPrompt = async (query: string, attachment?: PreparedChatAttachment | null) => {
    setIsTyping(true);
    try {
      if (attachment) {
        const res = await aiService.analyzeDocument({
          prompt: query,
          fileName: attachment.name,
          mimeType: attachment.mimeType,
          kind: attachment.kind,
          textContent: attachment.textContent,
          base64Data: attachment.base64Data,
          dataUrl: attachment.dataUrl,
          language: chatLanguage,
        });
        const rawAutoActions = detectRequestedAutoActions(query);
        const permittedActions = currentUser
          ? filterAutoActionsByPermission(rawAutoActions, hasPermission)
          : rawAutoActions;
        const formIntent = detectFormFillIntent(query, null, '/ai-assistant');
        let attachedFormFill =
          !isViewerRole &&
          formIntent.isFormFill &&
          res.data.extractedData &&
          !res.data.extractedData.noCrmData
            ? buildFormFillFromExtractedData(
                res.data.extractedData,
                formIntent.formType || 'lead',
                false
              )
            : undefined;
        if (
          attachedFormFill &&
          currentUser &&
          !hasPermission(CRM_FORM_SCHEMAS[attachedFormFill.formType].permission)
        ) {
          attachedFormFill = undefined;
        }
        if (res.data.tokenQuota) {
          setTokenQuota(res.data.tokenQuota);
        }
        setMessages((prev) => [
          ...prev,
          {
            ...res.data,
            autoActions: permittedActions.length > 0 ? permittedActions : undefined,
            formFill: attachedFormFill,
          },
        ]);
        return;
      }

      let response;
      const lower = query.trim().toLowerCase();

      if (
        lower === 'negotiation risk analysis' ||
        lower.includes('risk analysis') ||
        lower === ui.quickActions.riskAnalysis.label.toLowerCase()
      ) {
        response = await aiService.runRiskAnalysis(undefined, chipRequestLanguage);
      } else if (
        lower === 'draft executive follow-up' ||
        lower.startsWith('draft an executive follow-up') ||
        lower.includes('draft follow-up') ||
        lower === ui.quickActions.draftEmail.label.toLowerCase()
      ) {
        response = await aiService.draftEmail({
          prompt: query,
          language: chipRequestLanguage,
          history: messages,
        });
      } else if (
        lower === 'pipeline health audit' ||
        lower.includes('pipeline audit') ||
        lower.includes('swot') ||
        lower === ui.quickActions.pipelineAudit.label.toLowerCase()
      ) {
        response = await aiService.runPipelineAudit(undefined, chipRequestLanguage);
      } else if (lower === ui.quickActions.hotLeads.label.toLowerCase()) {
        response = await aiService.sendMessage(
          ui.quickActions.hotLeads.prompt,
          messages,
          undefined,
          chipRequestLanguage
        );
      } else if (lower === ui.openTasksAction.label.toLowerCase()) {
        response = await aiService.sendMessage(
          ui.openTasksAction.prompt,
          messages,
          undefined,
          chipRequestLanguage
        );
      } else {
        response = await aiService.sendMessage(query, messages, undefined, chatLanguage, {
          activeRoute: '/ai-assistant',
        });
      }

      const nextMsg = { ...response.data };
      if (isViewerRole) {
        delete nextMsg.formFill;
      } else if (
        nextMsg.formFill &&
        currentUser &&
        !hasPermission(CRM_FORM_SCHEMAS[nextMsg.formFill.formType].permission)
      ) {
        delete nextMsg.formFill;
      }
      if (nextMsg.tokenQuota) {
        setTokenQuota(nextMsg.tokenQuota);
      }
      setMessages((prev) => [...prev, nextMsg]);
    } catch (err: any) {
      console.error(err);
      const errMsg: AiChatMessage = {
        id: `err_${Date.now()}`,
        sender: 'assistant',
        isError: true,
        retryPrompt: query,
        text: err?.message || 'Unable to reach InboxAI Copilot right now. Check connection and retry.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, errMsg]);
      showToast('AI request failed — you can retry inline.', 'error');
    } finally {
      setIsTyping(false);
    }
  };

  const handleSendMessage = async (textToSend?: string) => {
    const rawQuery = (textToSend ?? inputPrompt).trim();
    const attachmentToSend = !textToSend ? pendingAttachment : null;
    if ((!rawQuery && !attachmentToSend) || isTyping) return;

    const query =
      rawQuery ||
      (attachmentToSend
        ? `Extract useful CRM details from ${attachmentToSend.name} and suggest the next step.`
        : '');

    const userMsg: AiChatMessage = {
      id: `usr_${Date.now()}`,
      sender: 'user',
      text: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      attachments: attachmentToSend
        ? [
            {
              name: attachmentToSend.name,
              mimeType: attachmentToSend.mimeType,
              sizeBytes: attachmentToSend.sizeBytes,
              kind: attachmentToSend.kind,
              previewUrl: attachmentToSend.kind === 'image' ? attachmentToSend.dataUrl : undefined,
            },
          ]
        : undefined,
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) {
      setInputPrompt('');
      setPendingAttachment(null);
    }
    await dispatchPrompt(query, attachmentToSend);
  };

  const handleRetry = async (errorMessageId: string, prompt: string) => {
    if (isTyping) return;
    setMessages((prev) => prev.filter((m) => m.id !== errorMessageId));
    await dispatchPrompt(prompt);
  };

  const handleCopyText = async (id: string, text: string) => {
    await copyFormattedMarkdown(text);
    setCopiedId(id);
    showToast('Copied formatted output to clipboard!');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleClearChat = () => {
    const resetMsg: AiChatMessage = {
      ...buildWelcomeMessage(),
      id: `msg_${Date.now()}`,
      text: ui.resetMessage,
    };
    setMessages([resetMsg]);
    setInputPrompt('');
    setPendingAttachment(null);
    clearAiChatSession(currentOrg?.id, currentUser?.id, currentUser?.role);
    showToast(ui.resetToast);
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-7rem)] w-full max-w-[1800px] mx-auto space-y-3">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-start sm:items-center gap-2.5">
          <button
            id="btn-exit-ai-fullscreen"
            type="button"
            onClick={handleExitFullscreen}
            className="w-8 h-8 rounded-xl inline-flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0 mt-0.5 sm:mt-0"
            title={t('ai.exit_fullscreen', 'Back')}
            aria-label={t('ai.exit_fullscreen', 'Back to previous page')}
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </button>

          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-xs shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
                <span>{t('ai.title', 'InboxAI Sales Copilot')}</span>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/80 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
                  Groq AI
                </span>
              </h1>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t(
                'ai.subtitle',
                'Server-proxied Groq AI copilot grounded in real-time pipeline deals, hot leads, and currency governance.'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {currentUser?.name && (
            <span className="hidden md:inline-block text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800/80 px-2.5 py-1 rounded-lg border border-slate-200/60 dark:border-slate-700/60">
              {currentUser.name} ({currentUser.role})
            </span>
          )}
          <span className="hidden md:inline-block text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800/80 px-2.5 py-1 rounded-lg border border-slate-200/60 dark:border-slate-700/60">
            Tenant:{' '}
            <strong className="text-slate-800 dark:text-slate-200">
              {currentOrg?.name || 'Inbox Infotech Pvt. Ltd.'}
            </strong>
          </span>
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">
            <Languages className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
            <select
              aria-label={ui.languageAria}
              value={chatLanguage}
              onChange={(e) => handleLanguageChange(e.target.value as AiChatLanguage)}
              className="bg-transparent text-xs font-medium focus:outline-none cursor-pointer dark:bg-slate-900"
            >
              {AI_CHAT_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={isTyping}
            onClick={async () => {
              setIsTyping(true);
              try {
                const res = await aiService.predictChurn();
                if (res.success && res.data) {
                  if (res.data.tokenQuota) {
                    setTokenQuota(res.data.tokenQuota);
                  }
                  setMessages((prev) => [...prev, res.data]);
                }
              } finally {
                setIsTyping(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/50 hover:bg-purple-100 dark:hover:bg-purple-900/50 rounded-lg transition-colors border border-purple-200 dark:border-purple-800 cursor-pointer"
          >
            <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Churn Forecast</span>
          </button>
          <button
            type="button"
            onClick={handleClearChat}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors border border-slate-200 dark:border-slate-700"
            title={t('ai.clear_chat', 'Reset Conversation')}
            aria-label={t('ai.clear_chat', 'Reset Conversation')}
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </div>

      <AiTokenUsageBar
        quota={tokenQuota}
        canManageLimit={canManageTokenLimit}
        onManageLimits={() => navigate('/admin?tab=ai')}
      />

      {/* 4 Pre-Built Executive Quick Suggestion Chips */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
        {QUICK_CHIPS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.title}
              type="button"
              disabled={isTyping}
              onClick={() => handleSendMessage(item.action)}
              className="p-2.5 text-left bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 hover:shadow-xs transition-all group disabled:opacity-60"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 group-hover:text-blue-600 transition-colors">
                <Icon className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span className="truncate">{item.title}</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">{item.subtitle}</p>
            </button>
          );
        })}
      </div>

      {/* Chat Messages Feed */}
      <div
        role="log"
        aria-live="polite"
        aria-label="Inbox AI conversation history"
        className="flex-1 overflow-y-auto bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6 shadow-xs space-y-5"
      >
          {messages.map((msg) => {
            const isAssistant = msg.sender === 'assistant';

            return (
              <div
                key={msg.id}
                className={`flex gap-3 text-xs ${isAssistant ? 'items-start' : 'items-start flex-row-reverse'}`}
              >
                <div className="shrink-0 mt-0.5">
                  {isAssistant ? (
                    <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-xs">
                      <Sparkles className="w-4 h-4" />
                    </div>
                  ) : (
                    <Avatar name={currentUser?.name || 'User'} size="sm" />
                  )}
                </div>

                <div
                  className={`relative max-w-[90%] sm:max-w-[82%] rounded-2xl p-4 leading-relaxed ${msg.isError
                    ? 'bg-rose-50 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200 border border-rose-200 dark:border-rose-800'
                    : isAssistant
                      ? 'bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 border border-slate-200/80 dark:border-slate-700/80'
                      : 'bg-blue-600 text-white shadow-xs'
                    }`}
                >
                  <div className="flex items-center justify-between gap-4 mb-2">
                    <span className="font-bold text-[11px] opacity-85 flex items-center gap-1.5">
                      {isAssistant ? 'InboxAI Copilot' : currentUser?.name || 'You'}
                      {isAssistant && !msg.isError && (
                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-medium">
                          CRM Intelligence
                        </span>
                      )}
                    </span>
                    <span className="text-[10px] opacity-60 font-mono">
                      {msg.timestamp}
                      {isAssistant && !msg.isError && msg.tokenUsage && msg.tokenUsage.totalTokens > 0
                        ? ` • ${msg.tokenUsage.totalTokens.toLocaleString()} tok`
                        : ''}
                    </span>
                  </div>

                  {isAssistant ? (
                    <AiMarkdownRenderer text={msg.text} />
                  ) : (
                    <>
                      <AiUserAttachmentsView attachments={msg.attachments} />
                      <div className="whitespace-pre-line text-xs">{msg.text}</div>
                    </>
                  )}

                  {!msg.isError && isAssistant && msg.extractedData && (
                    <AiExtractedActionsPanel
                      extractedData={msg.extractedData}
                      initialExecuted={msg.executedRecords}
                      autoActions={msg.autoActions}
                      onExecutedChange={(nextExec) => {
                        setMessages((prev) =>
                          prev.map((item) =>
                            item.id === msg.id ? { ...item, executedRecords: nextExec } : item
                          )
                        );
                      }}
                      onNavigate={(path) => navigate(path)}
                      onDraftFollowUpEmail={(emailPrompt) => handleSendMessage(emailPrompt)}
                    />
                  )}

                  {!msg.isError && isAssistant && !isViewerRole && msg.formFill && (
                    <AiFormFillPanel
                      formFill={msg.formFill}
                      onApplyForm={(payload) => {
                        const result = dispatchChatbotFormFill(
                          payload,
                          currentUser?.role,
                          navigate,
                          '/ai-assistant'
                        );
                        if (result.blockedReason) {
                          showToast(result.blockedReason, 'error');
                        }
                      }}
                    />
                  )}

                  {msg.isError && msg.retryPrompt && (
                    <div className="mt-3 pt-2 border-t border-rose-200/70 dark:border-rose-800/70 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleRetry(msg.id, msg.retryPrompt!)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-xs transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Retry Request</span>
                      </button>
                    </div>
                  )}

                  {msg.cards && msg.cards.length > 0 && !msg.isError && (
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-700/60">
                      {msg.cards.map((card, cIdx) => {
                        const openLabel =
                          card.type === 'deal'
                            ? 'Open Deal'
                            : card.type === 'lead'
                              ? 'Open Lead'
                              : card.type === 'contact'
                                ? 'Open Contact'
                                : card.type === 'task'
                                  ? 'Open Task'
                                  : card.type === 'company'
                                    ? 'Open Company'
                                    : 'Open Record';
                        const cardBody = (
                          <>
                            <div>
                              <div className="flex items-center justify-between gap-1 mb-1">
                                <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                                  {card.type}
                                </span>
                                <span className="text-xs font-bold font-mono text-emerald-600 dark:text-emerald-400">
                                  {card.value}
                                </span>
                              </div>
                              <p className="font-semibold text-slate-900 dark:text-white text-xs truncate">
                                {card.title}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {card.subtitle}
                              </p>
                            </div>

                            {card.link && (
                              <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                                <span className="text-[11px] text-blue-600 dark:text-blue-400 group-hover:underline inline-flex items-center gap-1 font-medium">
                                  <span>{openLabel}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </span>
                              </div>
                            )}
                          </>
                        );

                        return card.link ? (
                          <Link
                            key={cIdx}
                            to={card.link}
                            className="group p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 shadow-xs flex flex-col justify-between transition-colors cursor-pointer"
                          >
                            {cardBody}
                          </Link>
                        ) : (
                          <div
                            key={cIdx}
                            className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xs flex flex-col justify-between"
                          >
                            {cardBody}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {!msg.isError && isAssistant && (() => {
                    const actions =
                      msg.suggestedActions && msg.suggestedActions.length > 0
                        ? msg.suggestedActions
                        : getNextStepSuggestions(msg.text || '', chatLanguage, appLanguage);
                    return actions.length > 0 ? (
                      <div className="mt-3 pt-2 border-t border-slate-200/60 dark:border-slate-700/60">
                        <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                          {ui.nextStepsLabel}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {actions.map((action, aIdx) => (
                            <button
                              key={aIdx}
                              type="button"
                              disabled={isTyping}
                              onClick={() => handleSendMessage(action)}
                              className="text-[11px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-500 dark:hover:border-blue-500 hover:text-blue-600 transition-colors text-left"
                            >
                              {action}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null;
                  })()}

                  {isAssistant && !msg.isError && (
                    <div className="flex justify-end pt-2 mt-2 border-t border-slate-200/60 dark:border-slate-700/60">
                      <button
                        type="button"
                        onClick={() => handleCopyText(msg.id, msg.text)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-500" />
                            <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy Output</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {isTyping && (
            <div className="flex gap-3 text-xs items-center">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-xs">
                <Sparkles className="w-4 h-4 animate-spin" />
              </div>
              <div className="bg-slate-50 dark:bg-slate-800 rounded-2xl px-4 py-3 border border-slate-200 dark:border-slate-700 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse" />
                <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse delay-75" />
                <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse delay-150" />
                <span className="text-slate-500 dark:text-slate-400 text-xs ml-1 font-medium">
                  InboxAI is analyzing live CRM pipeline signals...
                </span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer?.files?.[0];
            if (file) void handleFileSelected(file);
          }}
          className="p-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-2 shrink-0"
        >
          {pendingAttachment && (
            <AiPendingAttachmentBar
              attachment={pendingAttachment}
              onRemove={() => setPendingAttachment(null)}
            />
          )}
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept={SUPPORTED_UPLOAD_ACCEPT}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                void handleFileSelected(file);
              }}
            />
            <button
              type="button"
              disabled={isTyping}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Upload document or photo"
              title="Upload photo or document (business card, PDF, DOCX, CSV, TXT)"
              className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Paperclip className="w-4 h-4" aria-hidden="true" />
            </button>
            <input
              type="text"
              aria-label="Ask Inbox AI Copilot a CRM question"
              value={inputPrompt}
              onChange={(e) => setInputPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSendMessage();
              }}
              onPaste={(e) => {
                const file = e.clipboardData?.files?.[0];
                if (file && file.type.startsWith('image/')) {
                  e.preventDefault();
                  void handleFileSelected(file);
                }
              }}
              placeholder={t(
                'ai.input_placeholder',
                'Ask a CRM question or attach a business card, photo, PDF, DOCX, or CSV...'
              )}
              className="flex-1 px-3 py-2 text-xs bg-transparent border-none text-slate-900 dark:text-white placeholder-slate-500 dark:placeholder-slate-400 rounded-lg"
            />
            <button
              type="button"
              onClick={() => handleSendMessage()}
              disabled={(!inputPrompt.trim() && !pendingAttachment) || isTyping}
              className="px-4 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <span>{t('ai.send', 'Send')}</span>
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
  );
};
