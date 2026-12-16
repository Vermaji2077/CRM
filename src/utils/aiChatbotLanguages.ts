export type AiChatLanguage = 'auto' | 'en' | 'de' | 'nl' | 'hi' | 'hinglish' | 'es' | 'fr';
export type ConcreteAiLanguage = Exclude<AiChatLanguage, 'auto'>;

export interface AiChatLanguageOption {
  code: AiChatLanguage;
  shortLabel: string;
  label: string;
  llmName: string;
}

export const AI_CHAT_LANGUAGES: AiChatLanguageOption[] = [
  { code: 'auto', shortLabel: 'Auto', label: 'Auto (Match Prompt / UI)', llmName: 'the same language as the user prompt' },
  { code: 'en', shortLabel: 'EN', label: 'English', llmName: 'English' },
  { code: 'hinglish', shortLabel: 'HIN', label: 'Hinglish (Hindi-English)', llmName: 'Hinglish (natural conversational Hindi in Roman/English script mixed with clear CRM terms)' },
  { code: 'hi', shortLabel: 'HI', label: 'हिन्दी (Hindi)', llmName: 'Hindi (हिन्दी)' },
  { code: 'de', shortLabel: 'DE', label: 'Deutsch (German)', llmName: 'German (Deutsch)' },
  { code: 'nl', shortLabel: 'NL', label: 'Nederlands (Dutch)', llmName: 'Dutch (Nederlands)' },
  { code: 'es', shortLabel: 'ES', label: 'Español (Spanish)', llmName: 'Spanish (Español)' },
  { code: 'fr', shortLabel: 'FR', label: 'Français (French)', llmName: 'French (Français)' },
];

export const AI_CHAT_LANGUAGE_STORAGE_KEY = 'inbox_crm_ai_chat_language';

export function isValidAiChatLanguage(value: unknown): value is AiChatLanguage {
  return (
    value === 'auto' ||
    value === 'en' ||
    value === 'de' ||
    value === 'nl' ||
    value === 'hi' ||
    value === 'hinglish' ||
    value === 'es' ||
    value === 'fr'
  );
}

export function getAiLanguageLlmName(code: AiChatLanguage): string {
  return AI_CHAT_LANGUAGES.find((l) => l.code === code)?.llmName || 'English';
}

/**
 * Resolves the effective concrete response language from user selection,
 * UI fallback language, and explicit language hints/script in the prompt.
 */
export function resolveAiChatLanguage(
  selectedLanguage?: string,
  prompt?: string,
  fallbackUiLanguage: ConcreteAiLanguage = 'en'
): ConcreteAiLanguage {
  const cleanPrompt = (prompt || '').trim();
  const lower = cleanPrompt.toLowerCase();

  // Clear prompt-language detection (always reply in the language the user actually wrote in)
  if (/\b(in\s+hinglish|hinglish\s+mein)\b/i.test(lower)) return 'hinglish';
  if (/[\u0900-\u097F]/.test(cleanPrompt) || /\b(in\s+hindi|hindi\s+mein)\b/i.test(lower)) {
    if (selectedLanguage !== 'hinglish') {
      return 'hi';
    }
  }
  if (
    /\b(kaise\s+ho|kya\s+haal|sab\s+(?:theek|thik|badhiya)|kya\s+chal|kya\s+kar\s+rahe|tumhara\s+naam|aapka\s+naam|aap\s+kaun|tum\s+kaun|milke\s+accha|khana\s+khaya|aur\s+batao|namaste|shukriya|dhanyawad|maaf|dikhao|batao|likho|bhejo|kitne|kitni|bikri|grahak|kaam|sauda|mere|bhai|yaar)\b/i.test(
      lower
    )
  ) {
    return 'hinglish';
  }
  if (/\b(in\s+german|auf\s+deutsch|in\s+deutsch)\b/i.test(lower)) return 'de';
  if (/\b(in\s+dutch|in\s+het\s+nederlands)\b/i.test(lower)) return 'nl';
  if (/\b(in\s+spanish|en\s+español|en\s+espanol)\b/i.test(lower)) return 'es';
  if (/\b(in\s+french|en\s+français|en\s+francais)\b/i.test(lower)) return 'fr';
  if (/\b(in\s+english|auf\s+englisch|en\s+anglais)\b/i.test(lower)) return 'en';

  if (cleanPrompt) {
    if (/\b(hallo|danke|bitte|entschuldigung|tschüss|guten\s+(?:morgen|tag|abend)|wie\s+geht|zeige|vertrieb|aufgabe|geschäft)\b/i.test(lower)) {
      return 'de';
    }
    if (/\b(hoi|bedankt|dank\s+je|alsjeblieft|tot\s+ziens|goedemorgen|goededag|hoe\s+gaat|klanten|pijplijn|omzet|taken)\b/i.test(lower)) {
      return 'nl';
    }
    if (/\b(hola|gracias|perdón|lo\s+siento|adiós|buenos\s+días|cómo\s+estás|qué\s+tal|ventas|clientes|tareas|resumen)\b/i.test(lower)) {
      return 'es';
    }
    if (/\b(bonjour|salut|merci|pardon|désolé|au\s+revoir|bonne\s+journée|comment\s+(?:ça\s+va|allez)|ventes|tâches|devis)\b/i.test(lower)) {
      return 'fr';
    }
  }

  if (selectedLanguage && selectedLanguage !== 'auto' && isValidAiChatLanguage(selectedLanguage)) {
    return selectedLanguage as ConcreteAiLanguage;
  }

  return fallbackUiLanguage;
}

export interface ChatbotUiStrings {
  launcherPrompt: string;
  title: string;
  copilotTitle: string;
  placeholder: string;
  typing: string;
  thinkingDetail: string;
  send: string;
  resetToast: string;
  retry: string;
  copy: string;
  copied: string;
  languageAria: string;
  nextStepsLabel: string;
  openTasksAction: { label: string; prompt: string };
  quickActions: {
    hotLeads: { label: string; prompt: string };
    riskAnalysis: { label: string; prompt: string };
    draftEmail: { label: string; prompt: string };
    pipelineAudit: { label: string; prompt: string };
  };
  welcomeFloating: (userName: string, orgName: string, userRole?: string) => string;
  welcomeFull: (userName: string, orgName: string, userRole?: string) => string;
  resetMessage: string;
}

const CHATBOT_UI_BY_LANG: Record<ConcreteAiLanguage, ChatbotUiStrings> = {
  en: {
    launcherPrompt: 'Need any help?',
    title: 'InboxAI Chatbot',
    copilotTitle: 'InboxAI Sales Copilot',
    placeholder: 'Ask InboxAI about leads, deals, pipeline...',
    typing: 'InboxAI is analyzing your CRM data...',
    thinkingDetail: 'InboxAI is analyzing live CRM pipeline signals...',
    send: 'Send',
    resetToast: 'Conversation reset',
    retry: 'Retry',
    copy: 'Copy',
    copied: 'Copied',
    languageAria: 'Chatbot language',
    nextStepsLabel: 'What to do next',
    openTasksAction: { label: 'Check Open Tasks', prompt: 'Show open tasks' },
    quickActions: {
      hotLeads: { label: 'Summarize Hot Leads', prompt: 'Summarize Hot Leads' },
      riskAnalysis: { label: 'Negotiation Risk Analysis', prompt: 'Negotiation Risk Analysis' },
      draftEmail: { label: 'Draft Executive Follow-Up', prompt: 'Draft Executive Follow-Up' },
      pipelineAudit: { label: 'Pipeline Health Audit', prompt: 'Pipeline Health Audit' },
    },
    welcomeFloating: (userName, orgName, userRole) =>
      `Hello **${userName}**${userRole ? ` (**${userRole}**)` : ''}! I am **InboxAI Copilot** (${orgName}).\n\nAsk me anything about your pipeline, hot leads, deal risks, or executive follow-ups.`,
    welcomeFull: (userName, orgName, userRole) =>
      `Hello **${userName}**${userRole ? ` (**${userRole}**)` : ''}! I am **InboxAI Copilot** powered by **Groq AI** (${orgName}).\n\nI am tuned for your **${userRole || 'CRM'}** workflow on **Inbox Sales CRM**—with live context on your active pipeline, stalled deals, high-intent leads, and customer touchpoints. Choose a quick action below or just chat naturally.`,
    resetMessage: 'Conversation reset. Ready with fresh live CRM telemetry—how can I help?',
  },
  de: {
    launcherPrompt: 'Brauchen Sie Hilfe?',
    title: 'InboxAI Chatbot',
    copilotTitle: 'InboxAI Sales Copilot',
    placeholder: 'Fragen Sie InboxAI zu Leads, Deals, Pipeline...',
    typing: 'InboxAI analysiert Ihre CRM-Daten...',
    thinkingDetail: 'InboxAI analysiert aktuelle CRM-Pipeline-Signale...',
    send: 'Senden',
    resetToast: 'Unterhaltung zurückgesetzt',
    retry: 'Erneut versuchen',
    copy: 'Kopieren',
    copied: 'Kopiert',
    languageAria: 'Chatbot-Sprache',
    nextStepsLabel: 'Nächste Schritte',
    openTasksAction: { label: 'Offene Aufgaben prüfen', prompt: 'Show open tasks' },
    quickActions: {
      hotLeads: { label: 'Top-Leads zusammenfassen', prompt: 'Summarize Hot Leads' },
      riskAnalysis: { label: 'Verhandlungsrisiko-Analyse', prompt: 'Negotiation Risk Analysis' },
      draftEmail: { label: 'Follow-up-E-Mail entwerfen', prompt: 'Draft Executive Follow-Up' },
      pipelineAudit: { label: 'Pipeline-Audit', prompt: 'Pipeline Health Audit' },
    },
    welcomeFloating: (userName, orgName, userRole) =>
      `Hallo **${userName}**${userRole ? ` (**${userRole}**)` : ''}! Ich bin **InboxAI Copilot** (${orgName}).\n\nFragen Sie mich zu Ihrer Pipeline, Top-Leads, Deal-Risiken oder Follow-ups.`,
    welcomeFull: (userName, orgName, userRole) =>
      `Hallo **${userName}**${userRole ? ` (**${userRole}**)` : ''}! Ich bin **InboxAI Copilot** mit **Groq AI** (${orgName}).\n\nIch unterstütze Sie in Ihrer Rolle (${userRole || 'CRM'}) bei **Inbox Sales CRM** – mit Live-Daten zu Ihrer Pipeline, Leads und Kundenaktivitäten.`,
    resetMessage: 'Unterhaltung zurückgesetzt. Bereit mit aktuellen CRM-Daten – wie kann ich helfen?',
  },
  nl: {
    launcherPrompt: 'Hulp nodig?',
    title: 'InboxAI Chatbot',
    copilotTitle: 'InboxAI Sales Copilot',
    placeholder: 'Vraag InboxAI over leads, deals, pijplijn...',
    typing: 'InboxAI analyseert uw CRM-gegevens...',
    thinkingDetail: 'InboxAI analyseert live CRM-pijplijnsignalen...',
    send: 'Versturen',
    resetToast: 'Gesprek gereset',
    retry: 'Opnieuw proberen',
    copy: 'Kopiëren',
    copied: 'Gekopieerd',
    languageAria: 'Chatbot-taal',
    nextStepsLabel: 'Volgende stappen',
    openTasksAction: { label: 'Open taken bekijken', prompt: 'Show open tasks' },
    quickActions: {
      hotLeads: { label: 'Top-leads samenvatten', prompt: 'Summarize Hot Leads' },
      riskAnalysis: { label: 'Onderhandelingsrisico-analyse', prompt: 'Negotiation Risk Analysis' },
      draftEmail: { label: 'Follow-up e-mail opstellen', prompt: 'Draft Executive Follow-Up' },
      pipelineAudit: { label: 'Pijplijn-audit', prompt: 'Pipeline Health Audit' },
    },
    welcomeFloating: (userName, orgName, userRole) =>
      `Hallo **${userName}**${userRole ? ` (**${userRole}**)` : ''}! Ik ben **InboxAI Copilot** (${orgName}).\n\nVraag me alles over uw pijplijn, kansrijke leads, dealrisico's of follow-ups.`,
    welcomeFull: (userName, orgName, userRole) =>
      `Hallo **${userName}**${userRole ? ` (**${userRole}**)` : ''}! Ik ben **InboxAI Copilot** met **Groq AI** (${orgName}).\n\nIk help u vanuit uw rol (${userRole || 'CRM'}) op **Inbox Sales CRM** met live inzicht in uw pijplijn, leads en klantcontacten.`,
    resetMessage: 'Gesprek gereset. Klaar met actuele CRM-gegevens — waarmee kan ik helpen?',
  },
  hi: {
    launcherPrompt: 'क्या मदद चाहिए?',
    title: 'InboxAI चैटबॉट',
    copilotTitle: 'InboxAI सेल्स कोपायलट',
    placeholder: 'लीड्स, डील्स या पाइपलाइन के बारे में पूछें...',
    typing: 'InboxAI आपके CRM डेटा का विश्लेषण कर रहा है...',
    thinkingDetail: 'InboxAI लाइव CRM पाइपलाइन सिग्नल देख रहा है...',
    send: 'भेजें',
    resetToast: 'बातचीत रीसेट हो गई',
    retry: 'फिर से कोशिश करें',
    copy: 'कॉपी करें',
    copied: 'कॉपी हो गया',
    languageAria: 'चैटबॉट भाषा',
    nextStepsLabel: 'आगे क्या करें',
    openTasksAction: { label: 'पेंडिंग कार्य देखें', prompt: 'Show open tasks' },
    quickActions: {
      hotLeads: { label: 'हॉट लीड्स का सारांश', prompt: 'Summarize Hot Leads' },
      riskAnalysis: { label: 'डील जोखिम विश्लेषण', prompt: 'Negotiation Risk Analysis' },
      draftEmail: { label: 'फ़ॉलो-अप ईमेल लिखें', prompt: 'Draft Executive Follow-Up' },
      pipelineAudit: { label: 'पाइपलाइन हेल्थ ऑडिट', prompt: 'Pipeline Health Audit' },
    },
    welcomeFloating: (userName, orgName, userRole) =>
      `नमस्ते **${userName}**${userRole ? ` (**${userRole}**)` : ''}! मैं **InboxAI Copilot** हूँ (${orgName})।\n\nमुझसे अपनी पाइपलाइन, हॉट लीड्स, डील जोखिम या फ़ॉलो-अप ईमेल के बारे में कुछ भी पूछें।`,
    welcomeFull: (userName, orgName, userRole) =>
      `नमस्ते **${userName}**${userRole ? ` (**${userRole}**)` : ''}! मैं **Groq AI** द्वारा संचालित **InboxAI Copilot** हूँ (${orgName})।\n\nमैं आपके **${userRole || 'CRM'}** रोल के लिए **Inbox Sales CRM** की सक्रिय पाइपलाइन, लीड्स और डील्स के लाइव डेटा के साथ तैयार हूँ।`,
    resetMessage: 'बातचीत रीसेट हो गई है। नए CRM डेटा के साथ तैयार हूँ — बताइए कैसे मदद करूँ?',
  },
  hinglish: {
    launcherPrompt: 'Koi help chahiye?',
    title: 'InboxAI Chatbot',
    copilotTitle: 'InboxAI Sales Copilot',
    placeholder: 'Leads, deals, pipeline ya kaam ke baare mein pucho...',
    typing: 'InboxAI aapka CRM data dekh raha hai...',
    thinkingDetail: 'InboxAI live CRM pipeline signals check kar raha hai...',
    send: 'Bhejo',
    resetToast: 'Chat reset ho gayi',
    retry: 'Dobara try karein',
    copy: 'Copy',
    copied: 'Copied',
    languageAria: 'Chatbot language',
    nextStepsLabel: 'Aage kya karein',
    openTasksAction: { label: 'Pending Tasks dikhao', prompt: 'Show open tasks' },
    quickActions: {
      hotLeads: { label: 'Hot Leads dikhao', prompt: 'Summarize Hot Leads' },
      riskAnalysis: { label: 'Deal Risk check karo', prompt: 'Negotiation Risk Analysis' },
      draftEmail: { label: 'Follow-up Email likho', prompt: 'Draft Executive Follow-Up' },
      pipelineAudit: { label: 'Pipeline Audit karo', prompt: 'Pipeline Health Audit' },
    },
    welcomeFloating: (userName, orgName, userRole) =>
      `Hey **${userName}**${userRole ? ` (**${userRole}**)` : ''}! Main hoon **InboxAI Copilot** (${orgName}).\n\nLeads, deals, pending tasks ya follow-up email ke baare mein kuch bhi pucho!`,
    welcomeFull: (userName, orgName, userRole) =>
      `Hey **${userName}**${userRole ? ` (**${userRole}**)` : ''}! Main hoon **InboxAI Copilot** (**Groq AI**, ${orgName}).\n\nAapke **${userRole || 'CRM'}** role ke hisaab se **Inbox Sales CRM** ke live leads, deals aur tasks ke saath ready hoon. Neeche quick action chuno ya seedha apna sawal likho.`,
    resetMessage: 'Chat reset ho gayi bro! Fresh CRM data ready hai — batao kya check karna hai?',
  },
  es: {
    launcherPrompt: '¿Necesitas ayuda?',
    title: 'InboxAI Chatbot',
    copilotTitle: 'InboxAI Sales Copilot',
    placeholder: 'Pregunta a InboxAI sobre leads, tratos, pipeline...',
    typing: 'InboxAI está analizando tus datos de CRM...',
    thinkingDetail: 'InboxAI está analizando señales en vivo del pipeline...',
    send: 'Enviar',
    resetToast: 'Conversación reiniciada',
    retry: 'Reintentar',
    copy: 'Copiar',
    copied: 'Copiado',
    languageAria: 'Idioma del chatbot',
    nextStepsLabel: 'Qué hacer ahora',
    openTasksAction: { label: 'Ver tareas abiertas', prompt: 'Show open tasks' },
    quickActions: {
      hotLeads: { label: 'Resumir leads clave', prompt: 'Summarize Hot Leads' },
      riskAnalysis: { label: 'Análisis de riesgo', prompt: 'Negotiation Risk Analysis' },
      draftEmail: { label: 'Redactar seguimiento', prompt: 'Draft Executive Follow-Up' },
      pipelineAudit: { label: 'Auditoría del pipeline', prompt: 'Pipeline Health Audit' },
    },
    welcomeFloating: (userName, orgName, userRole) =>
      `¡Hola **${userName}**${userRole ? ` (**${userRole}**)` : ''}! Soy **InboxAI Copilot** (${orgName}).\n\nPregúntame sobre tu pipeline, leads prioritarios, riesgos de negociación o correos de seguimiento.`,
    welcomeFull: (userName, orgName, userRole) =>
      `¡Hola **${userName}**${userRole ? ` (**${userRole}**)` : ''}! Soy **InboxAI Copilot** con **Groq AI** (${orgName}).\n\nEstoy adaptado a tu rol (**${userRole || 'CRM'}**) en **Inbox Sales CRM** con contexto en vivo de oportunidades, leads y tareas.`,
    resetMessage: 'Conversación reiniciada. Listo con datos actualizados del CRM — ¿en qué te ayudo?',
  },
  fr: {
    launcherPrompt: "Besoin d'aide ?",
    title: 'InboxAI Chatbot',
    copilotTitle: 'InboxAI Sales Copilot',
    placeholder: 'Interrogez InboxAI sur vos leads, affaires, pipeline...',
    typing: 'InboxAI analyse vos données CRM...',
    thinkingDetail: 'InboxAI analyse les signaux CRM en direct...',
    send: 'Envoyer',
    resetToast: 'Conversation réinitialisée',
    retry: 'Réessayer',
    copy: 'Copier',
    copied: 'Copié',
    languageAria: 'Langue du chatbot',
    nextStepsLabel: 'Prochaines étapes',
    openTasksAction: { label: 'Voir les tâches ouvertes', prompt: 'Show open tasks' },
    quickActions: {
      hotLeads: { label: 'Résumer les leads chauds', prompt: 'Summarize Hot Leads' },
      riskAnalysis: { label: 'Analyse des risques', prompt: 'Negotiation Risk Analysis' },
      draftEmail: { label: 'Rédiger un suivi client', prompt: 'Draft Executive Follow-Up' },
      pipelineAudit: { label: 'Audit du pipeline', prompt: 'Pipeline Health Audit' },
    },
    welcomeFloating: (userName, orgName, userRole) =>
      `Bonjour **${userName}**${userRole ? ` (**${userRole}**)` : ''} ! Je suis **InboxAI Copilot** (${orgName}).\n\nPosez-moi vos questions sur votre pipeline, vos leads prioritaires, vos risques ou vos relances.`,
    welcomeFull: (userName, orgName, userRole) =>
      `Bonjour **${userName}**${userRole ? ` (**${userRole}**)` : ''} ! Je suis **InboxAI Copilot** propulsé par **Groq AI** (${orgName}).\n\nJe suis adapté à votre rôle (**${userRole || 'CRM'}**) sur **Inbox Sales CRM** avec le contexte en direct de vos affaires, leads et activités.`,
    resetMessage: 'Conversation réinitialisée. Prêt avec les données CRM en direct — comment puis-je aider ?',
  },
};

export function getChatbotUiStrings(lang: AiChatLanguage, fallbackUiLanguage: ConcreteAiLanguage = 'en'): ChatbotUiStrings {
  const concrete = lang === 'auto' ? fallbackUiLanguage : lang;
  return CHATBOT_UI_BY_LANG[concrete] || CHATBOT_UI_BY_LANG.en;
}

/**
 * Generates contextual "what to do next" quick-action button labels matched to
 * the AI reply topic and active language.
 */
export function getNextStepSuggestions(
  contextHint: string,
  lang: AiChatLanguage = 'en',
  fallbackUiLanguage: ConcreteAiLanguage = 'en'
): string[] {
  const ui = getChatbotUiStrings(lang, fallbackUiLanguage);
  const lower = (contextHint || '').toLowerCase();

  if (/(lead|prospect|score|intent|लीड|ग्राहक)/.test(lower)) {
    return [
      ui.quickActions.draftEmail.label,
      ui.openTasksAction.label,
      ui.quickActions.riskAnalysis.label,
    ];
  }
  if (/(task|todo|overdue|due|action item|कार्य|टास्क|काम)/.test(lower)) {
    return [
      ui.quickActions.hotLeads.label,
      ui.quickActions.riskAnalysis.label,
      ui.quickActions.draftEmail.label,
    ];
  }
  if (/(email|subject:|dear |regards|template|follow-up email|ईमेल)/.test(lower)) {
    return [
      ui.openTasksAction.label,
      ui.quickActions.riskAnalysis.label,
      ui.quickActions.pipelineAudit.label,
    ];
  }
  if (/(risk|stalled|negotiation|blocker|slippage|जोखिम|रिस्क)/.test(lower)) {
    return [
      ui.quickActions.draftEmail.label,
      ui.openTasksAction.label,
      ui.quickActions.pipelineAudit.label,
    ];
  }
  return [
    ui.quickActions.riskAnalysis.label,
    ui.quickActions.draftEmail.label,
    ui.openTasksAction.label,
    ui.quickActions.pipelineAudit.label,
  ];
}
