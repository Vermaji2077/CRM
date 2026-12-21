import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Bot,
  Sparkles,
  Send,
  X,
  RefreshCw,
  Copy,
  Check,
  Maximize2,
  RotateCcw,
  Languages,
  ExternalLink,
  Paperclip,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useNavigate, useLocation } from 'react-router-dom';
import { aiService } from '../../services/aiService';
import { AiChatMessage, AiTokenQuotaSummary } from '../../types';
import { Avatar } from '../common/Avatar';
import { AiMarkdownRenderer } from './AiMarkdownRenderer';
import { AiExtractedActionsPanel } from './AiExtractedActionsPanel';
import { AiFormFillPanel } from './AiFormFillPanel';
import { AiTokenUsageBar } from './AiTokenUsageBar';
import { AiPendingAttachmentBar, AiUserAttachmentsView } from './AiAttachmentBlocks';
import { copyFormattedMarkdown } from '../../utils/aiClipboardFormatter';
import {
  PreparedChatAttachment,
  SUPPORTED_UPLOAD_ACCEPT,
  prepareChatAttachment,
} from '../../utils/aiFileReader';
import {
  clearAiChatSession,
  loadAiChatSession,
  saveAiChatSession,
} from '../../utils/aiChatSessionStore';
import { detectRequestedAutoActions } from '../../utils/crmDocumentExtractor';
import {
  CRM_FORM_SCHEMAS,
  buildFormFillFromExtractedData,
  detectFormFillIntent,
} from '../../utils/crmFormFillExtractor';
import {
  dispatchChatbotFormFill,
  getActiveOpenFormType,
} from '../../utils/aiFormFillBridge';
import { filterAutoActionsByPermission } from '../../utils/crmAiGuardrails';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  AI_CHAT_LANGUAGES,
  AI_CHAT_LANGUAGE_STORAGE_KEY,
  AiChatLanguage,
  getChatbotUiStrings,
  getNextStepSuggestions,
  isValidAiChatLanguage,
} from '../../utils/aiChatbotLanguages';

/**
 * Floating global InboxAI Chatbot launcher + slide-up panel anchored at bottom-right
 * across all authenticated CRM pages (in place of the Dashboard-only Quick Create FAB).
 */
export const FloatingAiChatbot: React.FC = () => {
  const { currentUser, currentOrg, hasPermission } = useAuth();
  const { showToast } = useToast();
  const { language: appLanguage } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const isViewerRole = currentUser?.role === 'Viewer';

  const [chatLanguage, setChatLanguage] = useState<AiChatLanguage>(() => {
    if (typeof localStorage === 'undefined') return 'auto';
    const saved = localStorage.getItem(AI_CHAT_LANGUAGE_STORAGE_KEY);
    return isValidAiChatLanguage(saved) ? saved : 'auto';
  });

  const ui = getChatbotUiStrings(chatLanguage, appLanguage);
  const chipRequestLanguage: AiChatLanguage =
    chatLanguage === 'auto' ? (appLanguage === 'en' ? 'auto' : appLanguage) : chatLanguage;

  const suggestedQuickActions = [
    ui.quickActions.hotLeads.label,
    ui.quickActions.riskAnalysis.label,
    isViewerRole ? ui.openTasksAction.label : ui.quickActions.draftEmail.label,
    ui.quickActions.pipelineAudit.label,
  ];

  const buildWelcomeMessage = useCallback(
    (strings = ui): AiChatMessage => ({
      id: 'floating_msg_0',
      sender: 'assistant',
      provider: 'Groq AI',
      text: strings.welcomeFloating(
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
    }),
    [currentUser?.name, currentUser?.role, currentOrg?.name, isViewerRole, ui]
  );

  const sessionScopeKey = `${currentOrg?.id || 'org_inbox_01'}:${currentUser?.id || 'guest'}:${currentUser?.role || 'Viewer'}`;

  const [isOpen, setIsOpen] = useState(false);
  const [isPromptDismissed, setIsPromptDismissed] = useState(false);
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
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastScopeKeyRef = useRef<string>(sessionScopeKey);
  const lastSavedScopeKeyRef = useRef<string>(sessionScopeKey);
  const prevPathRef = useRef<string>(location.pathname);

  const isFullscreenRoute = location.pathname === '/ai-assistant' || location.pathname === '/ai';

  useEffect(() => {
    if (lastScopeKeyRef.current !== sessionScopeKey) {
      lastScopeKeyRef.current = sessionScopeKey;
      setIsTyping(false);
      setTokenQuota(null);
      if (!currentUser) {
        setIsOpen(false);
      }
      const saved = loadAiChatSession(currentOrg?.id, currentUser?.id, currentUser?.role);
      setMessages(saved?.messages?.length ? saved.messages : [buildWelcomeMessage()]);
      setInputPrompt(saved?.inputPrompt || '');
      setPendingAttachment(saved?.pendingAttachment || null);
    }
  }, [sessionScopeKey, currentOrg?.id, currentUser?.id, currentUser?.role, currentUser, buildWelcomeMessage]);

  useEffect(() => {
    if (!isOpen || !currentUser?.id) return;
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
  }, [isOpen, currentOrg?.id, currentUser?.id]);

  useEffect(() => {
    const prevPath = prevPathRef.current;
    prevPathRef.current = location.pathname;
    const wasFullscreen = prevPath === '/ai-assistant' || prevPath === '/ai';

    if (wasFullscreen && !isFullscreenRoute) {
      const saved = loadAiChatSession(currentOrg?.id, currentUser?.id, currentUser?.role);
      if (saved?.messages?.length) {
        setMessages(saved.messages);
        setInputPrompt(saved.inputPrompt || '');
        setPendingAttachment(saved.pendingAttachment || null);
      }
      lastSavedScopeKeyRef.current = sessionScopeKey;
      return;
    }

    if (lastSavedScopeKeyRef.current !== sessionScopeKey) {
      lastSavedScopeKeyRef.current = sessionScopeKey;
      return;
    }

    if (!isFullscreenRoute && currentUser?.id) {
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
  }, [messages, inputPrompt, pendingAttachment, sessionScopeKey, currentOrg?.id, currentUser?.id, currentUser?.role, isFullscreenRoute, location.pathname]);

  const handleLanguageChange = (nextLang: AiChatLanguage) => {
    setChatLanguage(nextLang);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AI_CHAT_LANGUAGE_STORAGE_KEY, nextLang);
    }
    const nextUi = getChatbotUiStrings(nextLang, appLanguage);
    setMessages((prev) => (prev.length <= 1 ? [buildWelcomeMessage(nextUi)] : prev));
  };

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
    }
  }, [isOpen, messages, isTyping]);

  useEffect(() => {
    if (!isOpen) return;
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 60);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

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
        const formIntent = detectFormFillIntent(query, getActiveOpenFormType(), location.pathname);
        let attachedFormFill =
          !isViewerRole &&
          formIntent.isFormFill &&
          res.data.extractedData &&
          !res.data.extractedData.noCrmData
            ? buildFormFillFromExtractedData(
                res.data.extractedData,
                formIntent.formType || 'lead',
                formIntent.autoApply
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
        if (attachedFormFill?.autoApply && !isViewerRole) {
          dispatchChatbotFormFill(
            attachedFormFill,
            currentUser?.role,
            navigate,
            location.pathname
          );
        }
        return;
      }

      const lower = query.trim().toLowerCase();
      const formCtx = {
        activeRoute: location.pathname,
        activeFormType: getActiveOpenFormType(),
      };
      let response;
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
          chipRequestLanguage,
          formCtx
        );
      } else if (lower === ui.openTasksAction.label.toLowerCase()) {
        response = await aiService.sendMessage(
          ui.openTasksAction.prompt,
          messages,
          undefined,
          chipRequestLanguage,
          formCtx
        );
      } else {
        response = await aiService.sendMessage(query, messages, undefined, chatLanguage, formCtx);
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
      if (nextMsg.formFill?.autoApply && !isViewerRole) {
        const resDispatch = dispatchChatbotFormFill(
          nextMsg.formFill,
          currentUser?.role,
          navigate,
          location.pathname
        );
        if (resDispatch.blockedReason) {
          showToast(resDispatch.blockedReason, 'error');
        }
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unable to reach InboxAI Copilot right now. Please retry.';
      const errMsg: AiChatMessage = {
        id: `floating_err_${Date.now()}`,
        sender: 'assistant',
        isError: true,
        retryPrompt: query,
        text: message,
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
      id: `floating_usr_${Date.now()}`,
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
      id: `floating_msg_${Date.now()}`,
      text: ui.resetMessage,
      suggestedActions: suggestedQuickActions,
    };
    setMessages([resetMsg]);
    setInputPrompt('');
    setPendingAttachment(null);
    clearAiChatSession(currentOrg?.id, currentUser?.id, currentUser?.role);
    showToast(ui.resetToast);
  };

  if (location.pathname === '/ai-assistant' || location.pathname === '/ai') {
    return null;
  }

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 flex flex-col items-end gap-3 pointer-events-none">
      <AnimatePresence>
        {isOpen && (
          <motion.section
            id="floating-ai-chatbot-panel"
            role="dialog"
            aria-label="InboxAI Chatbot"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            className="pointer-events-auto w-[min(24rem,calc(100vw-2rem))] sm:w-[26rem] h-[min(35rem,calc(100vh-8rem))] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-sm font-bold truncate">InboxAI Chatbot</h2>
                    <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-white/20 text-white">
                      Groq AI
                    </span>
                  </div>
                  <p className="text-[11px] text-blue-100 truncate">
                    {currentUser?.name ? `${currentUser.name} (${currentUser.role}) • ` : ''}
                    {currentOrg?.name || 'Inbox Infotech Pvt. Ltd.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <label className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg bg-white/15 hover:bg-white/20 text-white text-[11px] font-semibold transition-colors cursor-pointer">
                  <Languages className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <select
                    aria-label={ui.languageAria}
                    value={chatLanguage}
                    onChange={(e) => handleLanguageChange(e.target.value as AiChatLanguage)}
                    className="bg-transparent text-white text-[11px] font-semibold focus:outline-none cursor-pointer [&>option]:text-slate-900"
                  >
                    {AI_CHAT_LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.shortLabel}
                      </option>
                    ))}
                  </select>
                </label>
                {location.pathname !== '/ai-assistant' && (
                  <button
                    type="button"
                    onClick={() => {
                      saveAiChatSession(
                        currentOrg?.id,
                        {
                          messages,
                          inputPrompt,
                          pendingAttachment,
                        },
                        currentUser?.id,
                        currentUser?.role
                      );
                      setIsOpen(false);
                      navigate('/ai-assistant');
                    }}
                    className="p-1.5 rounded-lg text-white/85 hover:text-white hover:bg-white/15 transition-colors"
                    title="Open full-page InboxAI Copilot"
                    aria-label="Open full-page InboxAI Copilot"
                  >
                    <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClearChat}
                  className="p-1.5 rounded-lg text-white/85 hover:text-white hover:bg-white/15 transition-colors"
                  title="Reset Conversation"
                  aria-label="Reset Conversation"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="p-1.5 rounded-lg text-white/85 hover:text-white hover:bg-white/15 transition-colors"
                  title="Close AI Chatbot"
                  aria-label="Close AI Chatbot"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <AiTokenUsageBar
              quota={tokenQuota}
              canManageLimit={canManageTokenLimit}
              compact
              onManageLimits={() => {
                setIsOpen(false);
                navigate('/admin?tab=ai');
              }}
            />

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 bg-slate-50/70 dark:bg-slate-950/60">
              {messages.map((msg) => {
                const isUser = msg.sender === 'user';
                return (
                  <div key={msg.id} className={`flex gap-2.5 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
                    {isUser ? (
                      <Avatar name={currentUser?.name || 'User'} size="sm" />
                    ) : (
                      <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shrink-0">
                        <Bot className="w-3.5 h-3.5" aria-hidden="true" />
                      </div>
                    )}

                    <div className={`max-w-[85%] flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                          isUser
                            ? 'bg-blue-600 text-white rounded-tr-xs'
                            : msg.isError
                            ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800 rounded-tl-xs'
                            : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-800 shadow-2xs rounded-tl-xs'
                        }`}
                      >
                        {isUser ? (
                          <>
                            <AiUserAttachmentsView attachments={msg.attachments} />
                            <p className="whitespace-pre-wrap">{msg.text}</p>
                          </>
                        ) : (
                          <AiMarkdownRenderer text={msg.text || ''} />
                        )}
                      </div>

                      {!isUser && !msg.isError && msg.extractedData && (
                        <AiExtractedActionsPanel
                          extractedData={msg.extractedData}
                          initialExecuted={msg.executedRecords}
                          autoActions={msg.autoActions}
                          compact
                          onExecutedChange={(nextExec) => {
                            setMessages((prev) =>
                              prev.map((item) =>
                                item.id === msg.id ? { ...item, executedRecords: nextExec } : item
                              )
                            );
                          }}
                          onNavigate={(path) => {
                            setIsOpen(false);
                            navigate(path);
                          }}
                          onDraftFollowUpEmail={(emailPrompt) => handleSendMessage(emailPrompt)}
                        />
                      )}

                      {!isUser && !msg.isError && !isViewerRole && msg.formFill && (
                        <AiFormFillPanel
                          formFill={msg.formFill}
                          compact
                          onApplyForm={(payload) => {
                            const result = dispatchChatbotFormFill(
                              payload,
                              currentUser?.role,
                              navigate,
                              location.pathname
                            );
                            if (result.blockedReason) {
                              showToast(result.blockedReason, 'error');
                            }
                          }}
                        />
                      )}

                      <div className="flex items-center gap-2 mt-1 px-1 flex-wrap">
                        <span className="text-[10px] text-slate-400">{msg.timestamp}</span>
                        {!isUser && !msg.isError && msg.tokenUsage && msg.tokenUsage.totalTokens > 0 && (
                          <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
                            • {msg.tokenUsage.totalTokens.toLocaleString()} tok
                          </span>
                        )}
                        {!isUser && !msg.isError && (
                          <button
                            type="button"
                            onClick={() => handleCopyText(msg.id, msg.text)}
                            className="inline-flex items-center gap-1 text-[10px] text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
                            aria-label="Copy response"
                          >
                            {copiedId === msg.id ? (
                              <Check className="w-3 h-3 text-emerald-500" aria-hidden="true" />
                            ) : (
                              <Copy className="w-3 h-3" aria-hidden="true" />
                            )}
                            <span>{copiedId === msg.id ? ui.copied : ui.copy}</span>
                          </button>
                        )}
                        {msg.isError && msg.retryPrompt && (
                          <button
                            type="button"
                            onClick={() => handleRetry(msg.id, msg.retryPrompt!)}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-600 dark:text-rose-400 hover:underline"
                          >
                            <RotateCcw className="w-3 h-3" aria-hidden="true" />
                            <span>{ui.retry}</span>
                          </button>
                        )}
                      </div>

                      {!isUser && !msg.isError && msg.cards && msg.cards.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {msg.cards
                            .filter((card) => Boolean(card.link))
                            .map((card, cIdx) => (
                              <button
                                key={`${card.type}-${cIdx}`}
                                type="button"
                                title={card.subtitle ? `${card.title} — ${card.subtitle}` : card.title}
                                onClick={() => {
                                  setIsOpen(false);
                                  navigate(card.link!);
                                }}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 shadow-2xs transition-colors cursor-pointer"
                              >
                                <span className="text-[9px] font-bold uppercase tracking-wider px-1 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                                  {card.type}
                                </span>
                                <span className="truncate max-w-[10.5rem]">{card.title}</span>
                                {card.value && (
                                  <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                    {card.value}
                                  </span>
                                )}
                                <ExternalLink className="w-3 h-3 shrink-0 opacity-75" aria-hidden="true" />
                              </button>
                            ))}
                        </div>
                      )}

                      {!isUser && !msg.isError && (() => {
                        const actions =
                          msg.suggestedActions && msg.suggestedActions.length > 0
                            ? msg.suggestedActions
                            : getNextStepSuggestions(msg.text || '', chatLanguage, appLanguage);
                        return actions.length > 0 ? (
                          <div className="mt-2 w-full">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1">
                              {ui.nextStepsLabel}
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {actions.map((suggestion) => (
                                <button
                                  key={suggestion}
                                  type="button"
                                  disabled={isTyping}
                                  onClick={() => handleSendMessage(suggestion)}
                                  className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60 border border-blue-200/80 dark:border-blue-800/80 transition-colors disabled:opacity-50"
                                >
                                  {suggestion}
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : null;
                      })()}
                    </div>
                  </div>
                );
              })}

              {isTyping && (
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 px-1">
                  <Sparkles className="w-3.5 h-3.5 text-blue-600 animate-pulse" aria-hidden="true" />
                  <span>{ui.typing}</span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendMessage();
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer?.files?.[0];
                if (file) void handleFileSelected(file);
              }}
              className="p-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 space-y-2 shrink-0"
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
                  className="inline-flex items-center justify-center p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <input
                  ref={inputRef}
                  type="text"
                  value={inputPrompt}
                  onChange={(e) => setInputPrompt(e.target.value)}
                  onPaste={(e) => {
                    const file = e.clipboardData?.files?.[0];
                    if (file && file.type.startsWith('image/')) {
                      e.preventDefault();
                      void handleFileSelected(file);
                    }
                  }}
                  placeholder={ui.placeholder}
                  className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 border border-transparent focus:border-blue-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none transition-colors"
                  disabled={isTyping}
                />
                <button
                  type="submit"
                  disabled={(!inputPrompt.trim() && !pendingAttachment) || isTyping}
                  aria-label={ui.send}
                  className="inline-flex items-center justify-center p-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white transition-colors shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </form>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Global Floating AI Chatbot Trigger (Bottom-Right on All Pages) */}
      <div className="flex items-center gap-2 pointer-events-auto">
        {!isOpen && !isPromptDismissed && (
          <div className="inline-flex items-center rounded-2xl rounded-br-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 shadow-lg transition-all hover:-translate-y-0.5 overflow-hidden">
            <button
              type="button"
              onClick={() => setIsOpen(true)}
              className="pl-3.5 pr-2 py-2 text-slate-800 dark:text-slate-100 text-xs font-semibold cursor-pointer"
            >
              {ui.launcherPrompt}
            </button>
            <button
              type="button"
              onClick={() => setIsPromptDismissed(true)}
              aria-label="Dismiss chatbot prompt"
              title="Minimize prompt"
              className="pr-2.5 pl-1 py-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        )}

        <button
          id="btn-floating-ai-chatbot"
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-label={isOpen ? 'Close AI Chatbot' : 'Need any help? Open AI Chatbot'}
          aria-expanded={isOpen}
          aria-controls="floating-ai-chatbot-panel"
          className="w-12 h-12 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-xl shadow-blue-600/30 flex items-center justify-center transition-transform hover:scale-105 active:scale-95 cursor-pointer"
        >
          {isOpen ? (
            <X className="w-5 h-5" aria-hidden="true" />
          ) : (
            <Bot className="w-6 h-6" aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
};
