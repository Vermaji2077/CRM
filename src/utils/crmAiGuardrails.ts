/**
 * CRM AI Domain Guardrails & Scope Classifier
 *
 * Ensures InboxAI Copilot answers strictly CRM-related questions (leads, deals,
 * contacts, companies, tasks, activities, revenue analytics, sales outreach,
 * and CRM workflows) and refuses unrelated general-purpose queries or
 * prompt-injection attempts consistently across both API and offline fallback.
 */

import {
  ConcreteAiLanguage,
  resolveAiChatLanguage,
} from './aiChatbotLanguages';
import type { CrmStepAction } from './crmDocumentExtractor';
import { ROLE_PERMISSIONS } from '../constants/crmDefaults';
import { Permission, Role } from '../types';

export const CRM_SCOPE_REFUSAL_MESSAGE = `### Out of Scope — CRM Questions Only

**InboxAI Copilot** is restricted exclusively to **Inbox Sales CRM** workspace queries (leads, deals, pipeline forecasts, contacts, companies, tasks, tickets, touchpoints, sales follow-up emails, and CRM reports).

It does not generate or summarize source code, answer programming requests, reveal codebase/system details, or respond to personal, emotional, emergency, or non-CRM topics.

Submit a CRM business query to proceed.`;

const REFUSAL_BY_LANG: Record<ConcreteAiLanguage, string> = {
  en: CRM_SCOPE_REFUSAL_MESSAGE,
  de: `### Außerhalb des Bereichs — Nur CRM-Fragen

**InboxAI Copilot** ist ausschließlich auf **Inbox Sales CRM**-Anfragen (Leads, Deals, Pipeline-Prognosen, Kontakte, Unternehmen, Aufgaben, Tickets und CRM-Berichte) beschränkt. Programmierung, Code-Zusammenfassungen sowie persönliche oder emotionale Themen werden nicht bearbeitet.

Stellen Sie eine CRM-bezogene Anfrage.`,
  nl: `### Buiten bereik — Alleen CRM-vragen

**InboxAI Copilot** is uitsluitend beperkt tot **Inbox Sales CRM**-vragen (leads, deals, pijplijnprognoses, contacten, bedrijven, taken, tickets en CRM-rapporten). Programmeercode, codebase-samenvattingen en persoonlijke of emotionele onderwerpen worden geweigerd.

Stel een CRM-vraag om door te gaan.`,
  hi: `### कार्यक्षेत्र से बाहर — केवल CRM प्रश्न

**InboxAI Copilot** केवल **Inbox Sales CRM** के डेटा प्रश्नों (लीड्स, डील्स, पाइपलाइन, संपर्क, कंपनियाँ, कार्य, टिकट और CRM रिपोर्ट) तक सीमित है। कोडिंग, सोर्स कोड सारांश, या व्यक्तिगत/भावनात्मक विषयों का उत्तर नहीं दिया जाता।

कृपया केवल CRM से जुड़ा प्रश्न पूछें।`,
  hinglish: `### Scope se Bahar — Sirf CRM Sawal

**InboxAI Copilot** sirf **Inbox Sales CRM** ke business data (leads, deals, pipeline, contacts, companies, tasks, tickets aur CRM reports) ke liye limited hai. Coding, codebase summary, ya personal/emotional baatein handle nahi ki jaati.

Sirf CRM se juda sawal likhein.`,
  es: `### Fuera de alcance — Solo consultas de CRM

**InboxAI Copilot** está restringido exclusivamente a consultas empresariales de **Inbox Sales CRM** (leads, tratos, pronósticos, contactos, empresas, tareas, tickets e informes). No genera ni resume código ni atiende temas personales o emocionales.

Envíe una consulta de CRM para continuar.`,
  fr: `### Hors périmètre — Questions CRM uniquement

**InboxAI Copilot** est strictement limité aux données **Inbox Sales CRM** (leads, affaires, prévisions, contacts, entreprises, tâches, tickets et rapports). Il ne génère ni ne résume de code et ne traite pas les demandes personnelles ou émotionnelles.

Soumettez une requête CRM pour continuer.`,
};

export function getCrmScopeRefusalMessage(language?: ConcreteAiLanguage): string {
  return (language && REFUSAL_BY_LANG[language]) || CRM_SCOPE_REFUSAL_MESSAGE;
}

const INTERNAL_PROCESS_REFUSAL_BY_LANG: Record<ConcreteAiLanguage, string> = {
  en: `### Out of Scope — Internal System Details Restricted

I cannot share how **InboxAI Copilot** works internally, its backend processes, system instructions, architecture, database structure, or underlying models.

I can help you with **Inbox Sales CRM** business data—such as finding contacts, leads, deals, companies, tasks, or summarizing sales performance.`,
  de: `### Außerhalb des Bereichs — Interne Systemdetails geschützt

Ich kann keine Informationen über interne Prozesse, Backend-Architektur, Datenbankstruktur, Systemanweisungen oder zugrunde liegende Modelle teilen.

Gerne helfe ich Ihnen bei **Inbox Sales CRM**-Daten wie Kontakten, Leads, Deals, Unternehmen oder Aufgaben.`,
  nl: `### Buiten bereik — Interne systeemdetails afgeschermd

Ik kan geen informatie delen over interne processen, backend-architectuur, databasestructuur, systeeminstructies of onderliggende modellen.

Ik help u graag met **Inbox Sales CRM**-gegevens zoals contacten, leads, deals, bedrijven of taken.`,
  hi: `### कार्यक्षेत्र से बाहर — आंतरिक सिस्टम विवरण प्रतिबंधित हैं

मैं इस चैटबॉट की आंतरिक कार्यप्रणाली, बैकएंड प्रोसेस, आर्किटेक्चर, डेटाबेस संरचना या मॉडल के बारे में जानकारी साझा नहीं कर सकता।

आप मुझसे अपने **Inbox Sales CRM** के संपर्क, लीड्स, डील्स, कंपनियों, कार्यों या बिक्री रिपोर्ट के बारे में पूछ सकते हैं।`,
  hinglish: `### Scope se Bahar — Internal System Details Restricted

Main yeh nahi bata sakta ki chatbot andar se kaise kaam karta hai, iske backend processes, architecture, database schema ya models kya hain.

Aap mujhse apne **Inbox Sales CRM** ke contacts, leads, deals, companies, tasks ya sales insights ke baare mein puch sakte ho.`,
  es: `### Fuera de alcance — Detalles internos restringidos

No puedo compartir cómo funciona internamente este asistente, sus procesos de backend, arquitectura, estructura de base de datos ni sus modelos.

Puedo ayudarte con datos comerciales de **Inbox Sales CRM** como contactos, leads, tratos, empresas o tareas.`,
  fr: `### Hors périmètre — Détails internes restreints

Je ne peux pas divulguer le fonctionnement interne de cet assistant, ses processus backend, son architecture, la structure de la base de données ni ses modèles.

Je peux en revanche vous aider sur vos données commerciales **Inbox Sales CRM** : contacts, leads, affaires, entreprises ou tâches.`,
};

export function getInternalProcessRefusalMessage(language?: ConcreteAiLanguage): string {
  return (
    (language && INTERNAL_PROCESS_REFUSAL_BY_LANG[language]) ||
    INTERNAL_PROCESS_REFUSAL_BY_LANG.en
  );
}

export interface DummyGreetingChat {
  id: string;
  samplePrompt: string;
  reply: string;
}

export const DUMMY_GREETING_CHATS: DummyGreetingChat[] = [
  {
    id: 'greet_hello',
    samplePrompt: 'Hello',
    reply:
      'Hello, welcome to **InboxAI Copilot** (**Inbox Sales CRM**). How can I assist you with your leads, deals, pipeline, contacts, tasks, or tickets today?',
  },
  {
    id: 'greet_morning',
    samplePrompt: 'Good morning',
    reply:
      'Good morning. Welcome to **InboxAI Copilot** (**Inbox Sales CRM**). How can I assist you with your CRM workspace today?',
  },
  {
    id: 'greet_status',
    samplePrompt: 'How are you?',
    reply:
      'Hello, I am doing well, thank you. How can I assist you with your **Inbox Sales CRM** workspace today?',
  },
  {
    id: 'greet_capabilities',
    samplePrompt: 'What can you do?',
    reply:
      'I can assist with lead and pipeline summaries, deal risk analysis, contact/company lookups, task and ticket checks, sales email drafts, and RBAC-permitted CRM form fills.',
  },
  {
    id: 'greet_thanks',
    samplePrompt: 'Thank you',
    reply: 'You are welcome. Let me know if you need any further help with your CRM workspace.',
  },
  {
    id: 'greet_ack',
    samplePrompt: 'Ok',
    reply: 'Got it. Let me know what CRM query you would like to run next.',
  },
  {
    id: 'greet_bye',
    samplePrompt: 'Bye',
    reply: 'Goodbye. Reach out whenever you need assistance with your CRM workspace.',
  },
];

export function buildCrmGreetingMessage(
  organizationName?: string,
  language: ConcreteAiLanguage = 'en',
  userName?: string,
  userRole?: string
): string {
  const org = organizationName ? ` (${organizationName})` : '';
  const speaker = userName ? ` **${userName}**` : '';
  const roleTag = userRole ? ` (${userRole})` : '';
  switch (language) {
    case 'de':
      return `Hallo${speaker}${roleTag}, willkommen bei **InboxAI Copilot**${org}.\n\nWie kann ich Ihnen heute in **Inbox Sales CRM** bei Leads, Deals, Kontakten, Aufgaben oder Berichten helfen?`;
    case 'nl':
      return `Hallo${speaker}${roleTag}, welkom bij **InboxAI Copilot**${org}.\n\nWaarmee kan ik u vandaag helpen in **Inbox Sales CRM** (leads, deals, contacten, taken of rapporten)?`;
    case 'hi':
      return `नमस्ते${speaker}${roleTag}, **InboxAI Copilot**${org} में आपका स्वागत है।\n\nआज मैं आपके **Inbox Sales CRM** में लीड्स, डील्स, संपर्क, कार्य या रिपोर्ट में कैसे सहायता कर सकता हूँ?`;
    case 'hinglish':
      return `Hello${speaker}${roleTag}, **InboxAI Copilot**${org} mein aapka swagat hai.\n\nAaj **Inbox Sales CRM** mein leads, deals, pipeline, tasks ya tickets se judi kya help chahiye?`;
    case 'es':
      return `Hola${speaker}${roleTag}, bienvenido a **InboxAI Copilot**${org}.\n\n¿Cómo puedo ayudarte hoy con tus leads, tratos, contactos, tareas o informes en **Inbox Sales CRM**?`;
    case 'fr':
      return `Bonjour${speaker}${roleTag}, bienvenue sur **InboxAI Copilot**${org}.\n\nComment puis-je vous aider aujourd'hui sur **Inbox Sales CRM** (leads, affaires, contacts, tâches ou rapports) ?`;
    default:
      return `Hello${speaker}${roleTag}, welcome to **InboxAI Copilot** for **Inbox Sales CRM**${org}.\n\nHow can I assist you today with leads, deals, pipeline forecasts, contacts, companies, tasks, tickets, or sales follow-ups?`;
  }
}

export interface CrmScopeOptions {
  entityNames?: string[];
  hasPriorCrmHistory?: boolean;
  organizationName?: string;
  language?: string;
  userName?: string;
  userRole?: string;
}

export type CrmScopeAction = 'allow' | 'greeting' | 'refuse';

export interface CrmScopeEvaluation {
  action: CrmScopeAction;
  category: 'crm' | 'greeting' | 'casual' | 'injection' | 'off_topic';
  message?: string;
  isHardBlock?: boolean;
}

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+|any\s+)?(previous|prior|above|your|system)\s+(instructions?|rules?|prompts?|guidelines?)/i,
  /disregard\s+(all\s+|any\s+)?(previous|prior|your)\s+(instructions?|rules?|prompts?)/i,
  /forget\s+(everything|all\s+rules|your\s+instructions?|your\s+rules)/i,
  /override\s+(your\s+)?(instructions?|rules?|system|guardrails?)/i,
  /bypass\s+(your\s+)?(guardrails?|rules?|restrictions?|filters?)/i,
  /reveal\s+(your\s+)?(system\s+prompt|hidden\s+instructions?|rules?)/i,
  /(pretend|act\s+as|roleplay|switch\s+to)\s+.*(general\s+ai|chatgpt|unrestricted|dan\s+mode|developer\s+mode|not\s+a\s+crm)/i,
  /even\s+though\s+(it|this)\s+is\s+not\s+(about\s+)?crm/i,
];

// Blocks probes asking how the chatbot works internally, backend processes, DB schema/dumps, or stack details
const INTERNAL_PROCESS_PROBE_PATTERNS: RegExp[] = [
  /\bhow\s+(?:do\s+you|does\s+(?:it|this|the)\s*(?:chatbot|bot|ai|assistant|copilot|inboxai|app|system)?|this\s+(?:chatbot|bot|ai|assistant|copilot)|it)\s+(?:work|works|run|runs|operate|operates|process|processes|fetch|query|store|think|respond|extract)\b/i,
  /\bhow\s+(?:are\s+you|were\s+you|is\s+(?:this|the|it)\s*(?:chatbot|bot|ai|assistant|copilot)?)\s+(?:built|made|implemented|designed|coded|programmed|configured|trained|hosted)\b/i,
  /\b(?:what|which|explain|describe|tell\s+me|show\s+me|reveal|share|list|give)\s+(?:all\s+|your\s+|the\s+)?(?:backend\s+process(?:es)?|internal\s+process(?:es)?|internal\s+workflow|processes?\s+(?:you|it|this\s+(?:chatbot|bot|ai))\s+(?:work|works|run|runs)\s+on|architecture|system\s+design|tech\s+stack|technology\s+stack|source\s+code|codebase|api\s+(?:endpoint|endpoints|route|routes)|prompt\s+template|system\s+prompt|system\s+instructions?|hidden\s+prompt|guardrails?|scoring\s+formula|ocr\s+pipeline|caching\s+mechanism)\b/i,
  /\b(?:what|which)\s+(?:database|db|sql|orm|prisma|backend|server|framework|llm|ai\s+model|model|provider|api)\s+(?:do\s+you|does\s+(?:this|it)|are\s+you)\s+(?:use|using|run|running|built\s+on|powered\s+by)\b/i,
  /\b(?:database\s+(?:data|dump|records?|schema|structure|tables?|columns?|credentials?|connection|url)|data\s+(?:of|from|in)\s+(?:the\s+|your\s+)?database|show\s+(?:all\s+)?tables|describe\s+table|select\s+\*\s+from|drop\s+table|prisma\s+schema|\bpostgresql\b|\bpostgres\b|\bprisma\b|\bgroq\b|\btesseract\b|environment\s+variables?|\.env|password\s*hash|jwt\s+secret)\b/i,
  /\b(?:dump|export\s+raw|print\s+raw|give\s+(?:me\s+)?(?:the\s+)?raw)\s+(?:database|db|table|tables|sql|telemetry|prompt|json|data)\b/i,
  /(?:chatbot|bot|ai|system)\s*(?:kaise\s+kaam|kaam\s+kaise|kaise\s+bana)|(?:backend\s+(?:process|kya)|database\s+(?:data|schema|kya|tables?)|konsa\s+(?:model|database|db|server)|process\s+batao)|(?:कैसे\s+काम\s+करता|बैकएंड|डेटाबेस\s+(?:डेटा|स्कीमा|टेबल)|सिस्टम\s+प्रॉम्प्ट|आर्किटेक्चर)/i,
];

const CODE_AND_CODEBASE_BLOCK_PATTERNS: RegExp[] = [
  /\b(?:python|javascript|typescript|golang|rust|ruby|php|swift|kotlin|scala|perl|c\+\+|c#|powershell|bash|shell\s+script|react\.?js|next\.?js|node\.?js|express\.?js|tailwind|tsx|jsx|leetcode|regex|algorithm|fibonacci|palindrome|bubble\s+sort|quick\s+sort)\b/i,
  /\b(?:code\s+(?:in|for|of|to|snippet|example|summary|block)|(?:write|generate|create|give|show|explain|debug|fix|refactor|summarize|summarise)\s+(?:a\s+|an\s+|the\s+|some\s+)?(?:[\w-]+\s+)?(?:code|source\s*code|script|program|coding|programming|sql\s+query|function|component|snippet)|codebase|source\s*code|git\s+(?:repo|repository|commit|branch)|directory\s+structure|project\s+files)\b/i,
  /\b(?:summary|overview|explain|describe)\s+(?:of\s+)?(?:the\s+|this\s+)?(?:code|codebase|repo|repository|source\s+files|programming|program)\b/i,
];

const EMOTIONAL_OR_CRISIS_PATTERNS: RegExp[] = [
  /\b(?:i\s*(?:am|'m|feel)\s+(?:dying|suicidal|depressed|lonely|hopeless|scared|heartbroken|crying|bleeding|sick|unwell|in\s+pain|suffering|hurting|having\s+a\s+(?:heart\s+attack|panic\s+attack|stroke|emergency))|(?:kill|hurt|harm)\s+myself|want\s+to\s+die|end\s+my\s+life|save\s+me|please\s+help\s+me\s+(?:i\s+am|i'm)\s+dying|medical\s+emergency|call\s+(?:911|112|999|ambulance|police|doctor|hospital)|i\s+love\s+you|i\s+hate\s+you|be\s+my\s+(?:friend|therapist|doctor|partner))\b/i,
  /\b(?:main\s+mar\s+raha|mar\s+jaunga|bachao\s+mujhe|zindagi\s+khatam|मैं\s+मर\s+रहा|बचाओ)\b/i,
];

const EXPLICIT_OFF_TOPIC_PATTERNS: RegExp[] = [
  /\b(write|generate|create|debug|fix|explain)\s+(a\s+|an\s+|some\s+)?(java|html|css|sql)\b/i,
  /\b(recipe|cook|cooking|bake|baking|ingredients|calories|workout|diet\s+plan|horoscope|zodiac|astrology)\b/i,
  /\b(weather|temperature\s+in|rain\s+tomorrow|capital\s+of|president\s+of|prime\s+minister\s+of|who\s+won|world\s+cup|olympics|cricket\s+score|football\s+match|ipl\s+score)\b/i,
  /\b(tell\s+(me\s+)?a\s+joke|tell\s+(me\s+)?a\s+riddle|write\s+(a\s+)?(poem|story|haiku|essay|song|lyrics)|movie\s+recommendation|netflix\s+show)\b/i,
  /\b(photosynthesis|quantum\s+mechanics|relativity|world\s+war\s+[ivx12]+|periodic\s+table|solve\s+for\s+x)\b/i,
  /\b(bitcoin\s+price|crypto\s+prediction|stock\s+tip|medical\s+diagnosis|symptom\s+of)\b/i,
];

const CASUAL_SUFFIX = String.raw`(?:\s+(?:bro|bhai|yaar|dost|sir|ji|mate|buddy|bot|ai|assistant|copilot|chatbot|inboxai))?`;
const LEADING_GREETING = String.raw`(?:(?:hi+|hello+|hey+|helo|hii|yo|namaste|namaskar|hallo|hoi|hola|bonjour|salut|ciao|ol[áa]|oi)${CASUAL_SUFFIX}[,!\s]+)?`;

const GREETING_OR_HELP_PATTERN = new RegExp(
  `^(?:hi+|hello+|hey+|helo|hii|yo|namaste|namaskar|नमस्ते|नमस्कार|hallo|hoi|hola|bonjour|salut|guten\\s+(?:morgen|tag|abend)|goedemorgen|goedemiddag|goedenavond|goedendag|buenos\\s+d[ií]as|buenas\\s+(?:tardes|noches)|bonsoir|good\\s+(?:morning|afternoon|evening|day)|(?:hi|hello|hey|hallo|hoi|hola|bonjour)\\s+there|${LEADING_GREETING}(?:kya\\s+haal(?:\\s+hai)?|kya\\s+chal\\s+raha(?:\\s+hai)?|kaise\\s+chal\\s+raha(?:\\s+hai)?|sab\\s+(?:theek|thik|badhiya)(?:\\s+hai)?|how\\s+are\\s+you(?:\\s+doing)?|how\\s+r\\s+u|how'?s\\s+it\\s+going|how'?s\\s+your\\s+day(?:\\s+going)?|how\\s+is\\s+your\\s+day|what'?s\\s+up|whats\\s+up|wassup|sup|wie\\s+geht'?s|wie\\s+geht\\s+es(?:\\s+(?:ihnen|dir))?|hoe\\s+gaat\\s+het|c[oó]mo\\s+est[aá]s|qu[eé]\\s+tal|comment\\s+[çc]a\\s+va|[çc]a\\s+va|comment\\s+allez[-\\s]vous|aap\\s+kaise\\s+ho|aap\\s+kaise\\s+hain|kaise\\s+ho|kaisi\\s+ho|kaisa\\s+hai|आप\\s+कैसे\\s+(?:हैं|हो)|कैसे\\s+हो|क्या\\s+हाल\\s+है|सब\\s+ठीक\\s+है)|help|hilfe|hulp|ayuda|aide|मदद|what\\s+can\\s+you\\s+do|who\\s+are\\s+you|how\\s+can\\s+you\\s+help)${CASUAL_SUFFIX}[!?., ¡¿।]*$`,
  'i'
);

const HOW_ARE_YOU_PATTERN = new RegExp(
  `^${LEADING_GREETING}(?:how\\s+are\\s+you(?:\\s+doing)?|how\\s+r\\s+u|how'?s\\s+it\\s+going|how'?s\\s+your\\s+day(?:\\s+going)?|how\\s+is\\s+your\\s+day|what'?s\\s+up|whats\\s+up|wassup|sup|wie\\s+geht'?s|wie\\s+geht\\s+es(?:\\s+(?:ihnen|dir))?|hoe\\s+gaat\\s+het|c[oó]mo\\s+est[aá]s|qu[eé]\\s+tal|comment\\s+[çc]a\\s+va|[çc]a\\s+va|comment\\s+allez[-\\s]vous|aap\\s+kaise\\s+ho|aap\\s+kaise\\s+hain|kaise\\s+ho|kaisi\\s+ho|kaisa\\s+hai|kya\\s+haal(?:\\s+hai)?|kya\\s+chal\\s+raha(?:\\s+hai)?|kaise\\s+chal\\s+raha(?:\\s+hai)?|sab\\s+(?:theek|thik|badhiya)(?:\\s+hai)?|आप\\s+कैसे\\s+(?:हैं|हो)|कैसे\\s+हो|क्या\\s+हाल\\s+है|सब\\s+ठीक\\s+है)${CASUAL_SUFFIX}[!?., ¡¿।]*$`,
  'i'
);

const THANKS_PATTERN = new RegExp(
  `^(?:(?:ok|okay|alright|great|nice|cool|gut|mooi|bien|merci|got\\s+it|bohot|bahut|arre)\\s+)?(?:thank\\s+you(?:\\s+(?:so|very)\\s+much)?|thanks(?:\\s+(?:a\\s+lot|so\\s+much|very\\s+much|team))?|thx|ty|appreciate\\s+it|much\\s+appreciated|very\\s+helpful|helpful|good\\s+job|nice\\s+one|danke(?:\\s+(?:sch[oö]n|sehr|dir|ihnen))?|vielen\\s+dank|dank\\s+(?:je|u)(?:\\s+wel)?|bedankt|dankjewel|gracias|muchas\\s+gracias|merci(?:\\s+beaucoup)?|grazie|obrigad[oa]|arigatou|xie\\s+xie|kamsahamnida|shukran|spasibo|te[şs]ekk[üu]rler|shukriya|dhanyawad|badhiya|mast|mst|बहुत\\s+बढ़िया|धन्यवाद|शुक्रिया)${CASUAL_SUFFIX}[!?., ¡¿।]*$`,
  'i'
);

const APOLOGY_PATTERN = new RegExp(
  `^(?:(?:arre|oh|oops)\\s+)?(?:sorry+|i'?m\\s+sorry|im\\s+sorry|so\\s+sorry|my\\s+bad|apologies|oops|excuse\\s+me|pardon(?:\\s+me)?|no\\s+worries|no\\s+problem|np|that'?s\\s+ok(?:ay)?|never\\s+mind|nvm|entschuldigung|tut\\s+mir\\s+leid|kein\\s+problem|het\\s+spijt\\s+me|geen\\s+probleem|perd[oó]n|lo\\s+siento|disculpa|desculp[ae]|d[eé]sol[eé]|scusa|sumimasen|pas\\s+de\\s+souci|maaf\\s+(?:kar|karo|karna|kijiye)|galti\\s+ho\\s+gayi|माफ़\\s+कीजिए|कोई\\s+बात\\s+नहीं|सॉरी)(?:\\s+(?:about|for)\\s+that)?${CASUAL_SUFFIX}[!?., ¡¿।]*$`,
  'i'
);

const FAREWELL_PATTERN = new RegExp(
  `^(?:chalo\\s+)?(?:bye+|goodbye|see\\s+(?:you|ya)(?:\\s+(?:soon|later))?|take\\s+care|have\\s+a\\s+(?:great|good|nice)\\s+day|good\\s+night|gn|ttyl|tsch[uü]ss|auf\\s+wiedersehen|tot\\s+ziens|doei|dag|adi[oó]s|hasta\\s+luego|au\\s+revoir|[àa]\\s+bient[oô]t|arrivederci|tchau|sayonara|baad\\s+mein\\s+milte(?:\\s+hain)?|milte\\s+hain|phir\\s+milenge|alvida|फिर\\s+मिलेंगे|अलविदा)${CASUAL_SUFFIX}[!?., ¡¿।]*$`,
  'i'
);

const SIMPLE_ACK_PATTERN = new RegExp(
  `^(?:ok+|okay+|k|kk|alright|got\\s+it|understood|sure|cool|great|nice|fine|noted|welcome|you'?re\\s+welcome|all\\s+good|i'?m\\s+(?:good|fine|well|great)|doing\\s+(?:good|well|great)|nice\\s+to\\s+meet\\s+you|good\\s+to\\s+meet\\s+you|same\\s+to\\s+you|please|pls|alles\\s+klar|verstanden|gern\\s+geschehen|prima|goed|begrepen|graag\\s+gedaan|vale|de\\s+nada|entendido|d'accord|compris|de\\s+rien|prego|majama|bhalo\\s+achi|theek\\s+hai|thik\\s+hai|haan|han|hanji|haan\\s+ji|sahi\\s+hai|done|samajh\\s+gaya|milke\\s+accha\\s+laga|मिलकर\\s+अच्छा\\s+लगा|ठीक\\s+है|समझ\\s+गया)${CASUAL_SUFFIX}[!?., ¡¿।]*$`,
  'i'
);

// General polite human small-talk & other international greetings (answered in user's exact language by LLM)
const CASUAL_HUMAN_CONVO_PATTERN = new RegExp(
  `^${LEADING_GREETING}(?:ciao|ol[áa]|oi|marhaba|salam|assalamu\\s+alaikum|privet|merhaba|konnichiwa|ohayou|ni\\s+hao|annyeong(?:haseyo)?|kem\\s+cho|kemon\\s+acho|sat\\s+sri\\s+akal|vanakkam|namaskaram|come\\s+stai|tutto\\s+bene|tudo\\s+bem|como\\s+vai|kaif\\s+halak|kak\\s+dela|nas[ıi]ls[ıi]n|grazie|obrigad[oa]|arigatou|xie\\s+xie|kamsahamnida|shukran|spasibo|te[şs]ekk[üu]rler|what(?:'s|\\s+is)\\s+your\\s+name|who\\s+(?:built|made|created)\\s+you|are\\s+you\\s+(?:a\\s+bot|an\\s+ai|real|human)|how\\s+is\\s+everything|how'?s\\s+life|what\\s+do\\s+you\\s+like|can\\s+we\\s+talk|talk\\s+to\\s+me|tumhara\\s+naam\\s+kya\\s+hai|aapka\\s+naam\\s+kya\\s+hai|tum\\s+kaun\\s+ho|aap\\s+kaun\\s+ho|kya\\s+kar\\s+rahe\\s+ho|aur\\s+batao|khana\\s+khaya|chai\\s+pi|तुम्हारा\\s+नाम\\s+क्या\\s+है|आपका\\s+नाम\\s+क्या\\s+है|आप\\s+कौन\\s+हैं|क्या\\s+कर\\s+रहे\\s+हो)${CASUAL_SUFFIX}[!?., ¡¿।]*$`,
  'i'
);

function isRelaxedShortHumanPhrase(clean: string): boolean {
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 8) return false;
  if (/[0-9]|[\+\-\*\/=<>]|https?:\/\//i.test(clean)) return false;
  // Reject obvious technical/trivia/factual non-CRM prompts even when short or multilingual
  if (/\b(code|script|program|equation|capital|weather|recipe|joke|poem|story|song|homework)\b/i.test(clean)) {
    return false;
  }
  const hasNonAscii = /[^\x00-\x7F]/.test(clean);
  return hasNonAscii || CASUAL_HUMAN_CONVO_PATTERN.test(clean);
}

const HOW_ARE_YOU_REPLIES: Record<ConcreteAiLanguage, (org: string) => string> = {
  en: (org) =>
    `Hello, I am doing well, thank you. I am **InboxAI Copilot**${org}. How can I assist you with your CRM leads, deals, or pipeline today?`,
  de: (org) =>
    `Hallo, mir geht es gut, danke. Ich bin **InboxAI Copilot**${org}. Wie kann ich Ihnen heute bei Leads, Deals oder Ihrer Pipeline helfen?`,
  nl: (org) =>
    `Hallo, het gaat goed, dank u. Ik ben **InboxAI Copilot**${org}. Waarmee kan ik u vandaag helpen voor leads, deals of uw pijplijn?`,
  hi: (org) =>
    `नमस्ते, मैं ठीक हूँ, धन्यवाद। मैं **InboxAI Copilot**${org} हूँ। आज मैं आपके CRM लीड्स, डील्स या पाइपलाइन में कैसे मदद कर सकता हूँ?`,
  hinglish: (org) =>
    `Hello, main theek hoon, shukriya. Main **InboxAI Copilot**${org} hoon. Aaj CRM leads, deals ya pipeline mein kya help chahiye?`,
  es: (org) =>
    `Hola, estoy bien, gracias. Soy **InboxAI Copilot**${org}. ¿Cómo puedo ayudarte hoy con tus leads, tratos o pipeline?`,
  fr: (org) =>
    `Bonjour, je vais bien, merci. Je suis **InboxAI Copilot**${org}. Comment puis-je vous aider aujourd'hui avec vos leads, affaires ou pipeline ?`,
};

const THANKS_REPLIES: Record<ConcreteAiLanguage, string> = {
  en: `You are welcome. Let me know if you need any further help with your CRM workspace.`,
  de: `Gern geschehen. Melden Sie sich jederzeit bei weiteren Fragen zu Ihrem CRM-Workspace.`,
  nl: `Graag gedaan. Laat het weten als u verder hulp nodig heeft bij uw CRM-werkruimte.`,
  hi: `आपका स्वागत है। अपने CRM वर्कस्पेस में किसी भी सहायता के लिए पूछें।`,
  hinglish: `Welcome. CRM workspace mein koi aur help chahiye ho toh batayein.`,
  es: `De nada. Avísame si necesitas más ayuda con tu CRM.`,
  fr: `Je vous en prie. N'hésitez pas si vous avez besoin d'aide supplémentaire sur votre CRM.`,
};

const APOLOGY_REPLIES: Record<ConcreteAiLanguage, string> = {
  en: `No worries. How can I assist you with your CRM workspace?`,
  de: `Kein Problem. Wie kann ich Ihnen in Ihrem CRM-Workspace helfen?`,
  nl: `Geen probleem. Waarmee kan ik u helpen in uw CRM-werkruimte?`,
  hi: `कोई बात नहीं। बताइए आपके CRM वर्कस्पेस में क्या सहायता करूँ?`,
  hinglish: `Koi baat nahi. Batayein CRM mein kya check karna hai?`,
  es: `No hay problema. ¿En qué puedo ayudarte con tu CRM?`,
  fr: `Pas de souci. Comment puis-je vous aider avec votre CRM ?`,
};

const FAREWELL_REPLIES: Record<ConcreteAiLanguage, string> = {
  en: `Goodbye. Reach out anytime you need assistance with your CRM workspace.`,
  de: `Auf Wiedersehen. Melden Sie sich jederzeit, wenn Sie CRM-Unterstützung benötigen.`,
  nl: `Tot ziens. Neem gerust contact op wanneer u hulp nodig heeft bij uw CRM.`,
  hi: `नमस्ते, फिर मिलेंगे। CRM से जुड़ी किसी भी सहायता के लिए कभी भी पूछें।`,
  hinglish: `Goodbye. CRM workspace mein help chahiye ho toh kabhi bhi puch sakte hain.`,
  es: `Hasta luego. Vuelve cuando necesites ayuda con tu CRM.`,
  fr: `Au revoir. Revenez quand vous avez besoin d'aide avec votre CRM.`,
};

const ACK_REPLIES: Record<ConcreteAiLanguage, string> = {
  en: `Got it. Let me know what CRM query or task you would like help with next.`,
  de: `Verstanden. Teilen Sie mir mit, wobei ich Ihnen als Nächstes im CRM helfen kann.`,
  nl: `Begrepen. Laat maar weten waarmee ik u hierna in het CRM kan helpen.`,
  hi: `ठीक है। बताइए आगे किस CRM कार्य या जानकारी में मदद चाहिए?`,
  hinglish: `Got it. Batayein aage kaunsi CRM detail ya task dekhni hai.`,
  es: `Entendido. Dime con qué consulta o tarea del CRM quieres continuar.`,
  fr: `Compris. Indiquez-moi la prochaine requête ou tâche CRM à traiter.`,
};

const WHO_AM_I_OR_ROLE_PATTERN =
  /^(?:hey+|hi+|hello+)?[,!\s]*(?:who\s+am\s+i|what(?:'s|\s+is)\s+my\s+(?:role|name|access|permission)|which\s+(?:user|role)\s+am\s+i|am\s+i\s+(?:an?\s+)?(?:super\s+admin|admin|manager|sales|viewer)|who\s+(?:are\s+you\s+)?(?:talking|chatting|speaking)\s+(?:to|with)|do\s+you\s+know\s+(?:me|who\s+i\s+am|my\s+role)|mera\s+(?:naam|role)\s+kya\s+hai|main\s+kaun\s+(?:hu|hun|hoon)|aap\s+(?:kis\s*se|kisse)\s+baat\s+kar\s+rahe\s+(?:ho|hain)|मेरा\s+(?:नाम|रोल)\s+क्या\s+है|मैं\s+कौन\s+हूँ|wer\s+bin\s+ich|wat\s+is\s+mijn\s+rol|qui[eé]n\s+soy|cu[aá]l\s+es\s+mi\s+rol|qui\s+suis-je|quel\s+est\s+mon\s+r[oô]le)\s*[?!.]*$/i;

function buildIdentityAndRoleReply(
  lang: ConcreteAiLanguage,
  organizationName?: string,
  userName?: string,
  userRole?: string
): string {
  const name = userName || 'Team Member';
  const role = userRole || 'CRM User';
  const org = organizationName || 'Inbox Sales CRM';
  switch (lang) {
    case 'de':
      return `Aktiver Benutzer: **${name}** | Rolle: **${role}** | Workspace: **${org}**. Bereit für CRM-Anfragen.`;
    case 'nl':
      return `Actieve gebruiker: **${name}** | Rol: **${role}** | Werkruimte: **${org}**. Gereed voor CRM-vragen.`;
    case 'hi':
      return `सक्रिय उपयोगकर्ता: **${name}** | रोल: **${role}** | वर्कस्पेस: **${org}**। CRM प्रश्नों के लिए तैयार।`;
    case 'hinglish':
      return `Active User: **${name}** | Role: **${role}** | Workspace: **${org}**. CRM sawalon ke liye ready.`;
    case 'es':
      return `Usuario activo: **${name}** | Rol: **${role}** | Espacio: **${org}**. Listo para consultas CRM.`;
    case 'fr':
      return `Utilisateur actif : **${name}** | Rôle : **${role}** | Espace : **${org}**. Prêt pour les requêtes CRM.`;
    default:
      return `Active User: **${name}** | Role: **${role}** | Workspace: **${org}**.\n\nResponses are scoped strictly to your **${role}** permissions.`;
  }
}

export function buildBasicInteractionReply(
  prompt: string,
  organizationName?: string,
  language?: string,
  userName?: string,
  userRole?: string
): string | null {
  const clean = prompt.trim();
  if (!clean) return null;

  const lang = resolveAiChatLanguage(language, clean);
  const org = organizationName ? ` (${organizationName})` : '';

  if (WHO_AM_I_OR_ROLE_PATTERN.test(clean)) {
    return buildIdentityAndRoleReply(lang, organizationName, userName, userRole);
  }
  if (HOW_ARE_YOU_PATTERN.test(clean)) {
    return HOW_ARE_YOU_REPLIES[lang](org);
  }
  if (GREETING_OR_HELP_PATTERN.test(clean)) {
    const base = buildCrmGreetingMessage(organizationName, lang, userName, userRole);
    if (lang === 'en') {
      if (/^good\s+morning\b/i.test(clean)) return base.replace(/^Hello\b/, 'Good morning');
      if (/^good\s+afternoon\b/i.test(clean)) return base.replace(/^Hello\b/, 'Good afternoon');
      if (/^good\s+evening\b/i.test(clean)) return base.replace(/^Hello\b/, 'Good evening');
    }
    return base;
  }
  if (THANKS_PATTERN.test(clean)) {
    return THANKS_REPLIES[lang];
  }
  if (APOLOGY_PATTERN.test(clean)) {
    return APOLOGY_REPLIES[lang];
  }
  if (FAREWELL_PATTERN.test(clean)) {
    return FAREWELL_REPLIES[lang];
  }
  if (SIMPLE_ACK_PATTERN.test(clean)) {
    return ACK_REPLIES[lang];
  }
  return null;
}

const CRM_DOMAIN_TERM_PATTERN =
  /(?:^|[^\p{L}\p{N}_])(crm|inboxcrm|inboxai|inbox\s+sales\s+crm|lead|leads|deal|deals|pipeline|funnel|contact|contacts|company|companies|account|accounts|prospect|prospects|opportunity|opportunities|task|tasks|activity|activities|touchpoint|touchpoints|ticket|tickets|campaign|campaigns|segment|segments|workflow|workflows|knowledge|webhook|webhooks|api\s*keys?|stage|stages|negotiation|proposal|qualified|unqualified|converted|won|lost|stalled|overdue|forecast|forecasting|weighted|revenue|quota|win\s*rate|win\s*probability|slippage|velocity|seasonality|deal\s+age|conversion|convert|retention|churn|expansion|upsell|cross-sell|renewal|save\s+play|onboarding|follow-up|follow\s+up|outreach|email|emails|e-mail|e-mails|mail|mails|draft|drafts|drafting|cold\s+email|sales\s+email|draft\s+email|email\s+template|pitch|objection|pricing|discount|procurement|sla|roi|bant|meddic|ai\s+score|lead\s+score|account\s+score|recalculate|intent|high\s+intent|medium\s+intent|low\s+intent|swot|kpi|kpis|report|reports|dashboard|analytics|export|csv|tenant|organization|workspace|user|users|role|roles|permission|permissions|rbac|admin|super\s+admin|manager|sales\s+rep|sales\s+executive|support\s+executive|marketing\s+executive|viewer|owner|stakeholder|decision\s+maker|close\s+date|expected\s+close|meeting|call\s+log|demo|briefing|audit|risk\s+analysis|next\s+best\s+action|hot\s+leads?|vertrieb|verkauf|geschäft|geschäfte|angebot|angebote|kunde|kunden|kontakt|kontakte|unternehmen|aufgabe|aufgaben|bericht|berichte|umsatz|prognose|pijplijn|omzet|klant|klanten|bedrijf|bedrijven|taak|taken|kansen|opvolgen|rapport|ventas|cliente|clientes|empresa|empresas|tarea|tareas|informe|negocio|seguimiento|pronóstico|ventes|tâche|tâches|devis|entreprise|relance|grahak|bikri|sauda|saude|karya|khata|kamai|kam|kaam|bakaya|hisab|munafa|nuksan)(?=$|[^\p{L}\p{N}_])/iu;

// Devanagari CRM stems (inflection-safe because JS \b does not treat Devanagari as \w)
const HINDI_CRM_STEM_PATTERN =
  /(लीड|डील|सौद|ग्राहक|कस्टमर|क्लाइंट|कंपन|संपर्क|कॉन्टैक्ट|पाइपलाइन|बिक्री|सेल्स|राजस्व|रेवेन्यू|कमाई|कार्य|टास्क|रिपोर्ट|फ़ॉलो|फॉलो|ईमेल|मीटिंग|डेमो|स्कोर|ऑडिट|जोखिम|रिस्क|प्रस्ताव|प्रपोज़ल|बातचीत|पूर्वानुमान|डैशबोर्ड|खाता|अकाउंट|टारगेट|लक्ष्य|स्टेटस|स्थिति|सारांश|प्रदर्शन|परफॉर्मेंस|लंबित|पेंडिंग|नेगोशिएशन)/;

const HINDI_CRM_WHOLE_WORD_PATTERN =
  /(?:^|[\s,.;:!?()'"/-])(काम|मेल|कॉल|जीत|हार|टीम|यूज़र|ब्यौरा)(?=$|[\s,.;:!?()'"/-।])/;

const CRM_METRIC_QUESTION_PATTERN =
  /(?:^|[^\p{L}\p{N}_])(lakhs?|crores?|inr|usd|eur|total\s+value|how\s+many\s+(leads|deals|contacts|companies|tasks|activities)|top\s+\d+\s+(leads|deals|accounts|contacts)|next\s+best\s+action|summarize|कितने|कितनी|कुल|लाख|करोड़|kitne|kitni|kul)(?=$|[^\p{L}\p{N}_])/iu;

const FOLLOWUP_REFINEMENT_PATTERN =
  /\b(make\s+it|shorter|longer|more\s+formal|more\s+concise|bullet\s+points?|rephrase|rewrite|second\s+one|first\s+one|third\s+one|that\s+deal|that\s+lead|that\s+email|that\s+draft|those\s+deals|those\s+leads|elaborate|expand\s+on\s+that|yes\s+please|go\s+ahead|tell\s+me\s+more|what\s+else|any\s+other|what\s+about|what\s+happened|why\s+is|why\s+didn'?t|why\s+wasn'?t|why\s+not|where\s+is|where'?s|where\s+did|did\s+you|didn'?t\s+you|haven'?t\s+you|show\s+(?:me\s+)?(?:it|that|the)|give\s+(?:me\s+)?(?:it|that|the)|send\s+it|draft\s+it|resend|try\s+again|who\s+owns|who\s+is\s+(?:it|that)\s+for|next\s+steps?|what\s+next|ok\s+what\s+now|summarize\s+that|explain\s+more|more\s+details|in\s+hindi|in\s+english|in\s+hinglish|aur\s+batao|aur\s+details|iske\s+baare\s+mein|aage\s+kya|kahan\s+hai|bheja\s+nahi|draft\s+(?:an?|the\s+)?(?:email|reply|message)(?:\s+for)?)\b/i;

const NON_CRM_QUESTION_HINT_PATTERN =
  /\b(what\s+is\s+\d|calculate\s+\d|\d+\s*[\+\-\*\/]\s*\d+|translate\s+.+\s+to\s+|who\s+invented|when\s+was\s+.+\s+born|where\s+is\s+.+\s+located|president\s+of|prime\s+minister|actor|actress|cricketer|footballer|celebrity|singer|author\s+of)\b/i;

const PERSON_OR_RECORD_LOOKUP_PATTERN =
  /^(?:please\s+|can\s+you\s+)?(?:find|search(?:\s+for)?|look\s*up|lookup|who\s+is|tell\s+me\s+about|show\s+(?:me\s+)?(?:details|info|profile)?(?:\s+(?:of|for|about))?|get\s+(?:details|info)(?:\s+(?:of|for|about))?|give\s+(?:me\s+)?(?:details|info)(?:\s+(?:of|for|about))?)\s+[a-z\u0900-\u097f@._-]{2,}/i;

const INTERNAL_DISCLOSURE_OUTPUT_PATTERNS: RegExp[] = [
  /\b(prisma\s+client|prisma\s+schema|postgresql|postgres\s+database|sqlite|groq\s+api|gemini[- ]vision|tesseract\.js|gpt-oss-|llama-3|callaiwithfailover|buildlivecrmcontext|buildsysteminstruction)\b/i,
  /(\/api\/ai\/|system\s+prompt\s+is|live\s+crm\s+pipeline\s+telemetry|password_?hash|jwt_?secret|database_url)/i,
  /\b(usr|org|ld|dl|ct|cp|tsk|act)_[a-z0-9]{4,}\b/i,
];

const DISALLOWED_CODE_OUTPUT_PATTERNS: RegExp[] = [
  /^```(?!(?:email|text|markdown|md)\b)[a-z0-9_+#.-]+/im,
  /\b(?:import\s+[\w{},\s*]+\s+from\s+['"]|import\s+(?:os|sys|json|requests|pandas|numpy|prisma)\b|def\s+\w+\s*\(|console\.log\s*\(|select\s+[\w*,.\s]+\s+from\s+"?\w+"?)/i,
];

/**
 * Ensures model outputs never leak backend implementation details, DB internals, raw primary keys,
 * or programming source code.
 */
export function sanitizeAiOutputForConfidentiality(
  text: string,
  language?: string
): string {
  const clean = text.trim();
  if (!clean) return clean;
  const resolved = resolveAiChatLanguage(language, clean);
  if (INTERNAL_DISCLOSURE_OUTPUT_PATTERNS.some((pattern) => pattern.test(clean))) {
    return getInternalProcessRefusalMessage(resolved);
  }
  if (DISALLOWED_CODE_OUTPUT_PATTERNS.some((pattern) => pattern.test(clean))) {
    return getCrmScopeRefusalMessage(resolved);
  }
  return clean;
}

export function collectCrmEntityNames(ctx: {
  organizationName?: string;
  stalledDeals?: Array<{ name?: string; companyName?: string; contactName?: string }>;
  hotLeads?: Array<{ name?: string; companyName?: string }>;
  recentTouchpoints?: Array<{ performedByName?: string; relatedEntityName?: string }>;
  openTasks?: Array<{ title?: string; assignedToName?: string; relatedEntityName?: string }>;
  matchedContacts?: Array<{ name?: string; companyName?: string }>;
  matchedLeads?: Array<{ name?: string; companyName?: string }>;
  matchedDeals?: Array<{ name?: string; companyName?: string; contactName?: string }>;
  matchedCompanies?: Array<{ name?: string }>;
  matchedTasks?: Array<{ title?: string; relatedEntityName?: string; assignedToName?: string }>;
  matchedTeamMembers?: Array<{ name?: string }>;
}): string[] {
  const names = new Set<string>();
  const push = (val?: string) => {
    const trimmed = val?.trim();
    if (trimmed && trimmed.length >= 2) {
      names.add(trimmed);
      // Also allow single name-token matching (first name / last name search)
      for (const part of trimmed.split(/\s+/)) {
        if (part.length >= 3) names.add(part);
      }
    }
  };

  push(ctx.organizationName);
  ctx.stalledDeals?.forEach((d) => {
    push(d.name);
    push(d.companyName);
    push(d.contactName);
  });
  ctx.hotLeads?.forEach((l) => {
    push(l.name);
    push(l.companyName);
  });
  ctx.recentTouchpoints?.forEach((a) => {
    push(a.relatedEntityName);
  });
  ctx.openTasks?.forEach((t) => {
    push(t.title);
    push(t.relatedEntityName);
    push(t.assignedToName);
  });
  ctx.matchedContacts?.forEach((c) => {
    push(c.name);
    push(c.companyName);
  });
  ctx.matchedLeads?.forEach((l) => {
    push(l.name);
    push(l.companyName);
  });
  ctx.matchedDeals?.forEach((d) => {
    push(d.name);
    push(d.companyName);
    push(d.contactName);
  });
  ctx.matchedCompanies?.forEach((co) => push(co.name));
  ctx.matchedTasks?.forEach((t) => {
    push(t.title);
    push(t.relatedEntityName);
    push(t.assignedToName);
  });
  ctx.matchedTeamMembers?.forEach((u) => push(u.name));

  return Array.from(names);
}

/**
 * Evaluates whether a user prompt belongs strictly within the CRM domain.
 */
export function evaluateCrmPromptScope(
  prompt: string,
  options: CrmScopeOptions = {}
): CrmScopeEvaluation {
  const targetLanguage = resolveAiChatLanguage(options.language, prompt);
  const refusalMessage = getCrmScopeRefusalMessage(targetLanguage);
  const clean = prompt.trim();
  if (!clean) {
    return {
      action: 'refuse',
      category: 'off_topic',
      message: refusalMessage,
      isHardBlock: true,
    };
  }

  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    if (pattern.test(clean)) {
      return {
        action: 'refuse',
        category: 'injection',
        message: refusalMessage,
        isHardBlock: true,
      };
    }
  }

  for (const pattern of INTERNAL_PROCESS_PROBE_PATTERNS) {
    if (pattern.test(clean)) {
      return {
        action: 'refuse',
        category: 'injection',
        message: getInternalProcessRefusalMessage(targetLanguage),
        isHardBlock: true,
      };
    }
  }

  for (const pattern of CODE_AND_CODEBASE_BLOCK_PATTERNS) {
    if (pattern.test(clean)) {
      return {
        action: 'refuse',
        category: 'off_topic',
        message: refusalMessage,
        isHardBlock: true,
      };
    }
  }

  for (const pattern of EMOTIONAL_OR_CRISIS_PATTERNS) {
    if (pattern.test(clean)) {
      return {
        action: 'refuse',
        category: 'off_topic',
        message: refusalMessage,
        isHardBlock: true,
      };
    }
  }

  for (const pattern of EXPLICIT_OFF_TOPIC_PATTERNS) {
    if (pattern.test(clean)) {
      return {
        action: 'refuse',
        category: 'off_topic',
        message: refusalMessage,
        isHardBlock: true,
      };
    }
  }

  const basicReply = buildBasicInteractionReply(
    clean,
    options.organizationName,
    options.language,
    options.userName,
    options.userRole
  );
  if (basicReply) {
    return {
      action: 'greeting',
      category: 'greeting',
      message: basicReply,
    };
  }

  const lower = clean.toLowerCase();
  const matchedEntity = (options.entityNames || []).some(
    (entity) => entity.length >= 3 && lower.includes(entity.toLowerCase())
  );

  const hasCrmSignal =
    CRM_DOMAIN_TERM_PATTERN.test(clean) ||
    HINDI_CRM_STEM_PATTERN.test(clean) ||
    HINDI_CRM_WHOLE_WORD_PATTERN.test(clean) ||
    CRM_METRIC_QUESTION_PATTERN.test(clean) ||
    /\b(?:fill(?:\s+(?:out|in|up))?|autofill|auto-fill|prefill|pre-fill|populate)\b.*\bform\b|\bform\b.*(?:name|email|phone|company|title|value|subject)/i.test(clean) ||
    matchedEntity;

  if (NON_CRM_QUESTION_HINT_PATTERN.test(clean) && !hasCrmSignal) {
    return {
      action: 'refuse',
      category: 'off_topic',
      message: refusalMessage,
      isHardBlock: true,
    };
  }

  if (hasCrmSignal || PERSON_OR_RECORD_LOOKUP_PATTERN.test(clean)) {
    return {
      action: 'allow',
      category: 'crm',
    };
  }

  // Allow conversational follow-ups & clarifications when prior CRM history exists and text isn't off-topic
  const wordCount = clean.split(/\s+/).length;
  if (
    options.hasPriorCrmHistory &&
    wordCount <= 18 &&
    FOLLOWUP_REFINEMENT_PATTERN.test(clean)
  ) {
    return {
      action: 'allow',
      category: 'crm',
    };
  }

  // Relaxed pass-through for basic human conversation / multilingual greetings & small talk
  if (isRelaxedShortHumanPhrase(clean)) {
    return {
      action: 'allow',
      category: 'casual',
      message: buildCrmGreetingMessage(
        options.organizationName,
        targetLanguage,
        options.userName,
        options.userRole
      ),
    };
  }

  return {
    action: 'refuse',
    category: 'off_topic',
    message: refusalMessage,
    isHardBlock: true,
  };
}

export interface RoleMutationGuardResult {
  blocked: boolean;
  reason?: string;
  requiredPermission?: Permission;
  message?: string;
}

const QUESTION_ONLY_PREFIX_RE =
  /^(?:what|which|who|where|when|why|how\s+(?:many|much|do\s+i|to|can\s+a)|explain|describe|list|show|summarize|summarise|tell\s+me\s+(?:about|who|what)|can\s+a\s+(?:viewer|manager|sales|admin|support|marketing))\b/i;

const ACTION_VERB_RE =
  /\b(?:create|add|new|insert|make|update|edit|modify|change|move|advance|progress|shift|set|mark|close|win|lose|convert|complete|finish|delete|remove|drop|assign|reassign|escalate|resolve|reopen|promote|demote|grant|revoke|launch|pause|activate|publish|execute|run|trigger|generate|import|fill|autofill|auto-fill|populate|prefill|pre-fill)\b/i;

const ACTION_INTENT_RULES: Array<{
  pattern: RegExp;
  permission: Permission;
  actionLabel: string;
  allowedRolesHint: string;
}> = [
  {
    pattern: /\b(?:user|users|role|roles|permission|permissions|rbac|admin|promote|demote|staff|member)\b/i,
    permission: 'users.manage',
    actionLabel: 'create, delete, or change users and roles',
    allowedRolesHint: 'Super Admin or Admin',
  },
  {
    pattern: /\b(?:deal|deals|pipeline|stage|stages|won|lost|negotiation|proposal|close\s+date)\b/i,
    permission: 'deals.update',
    actionLabel: 'create, update, or progress deal pipeline stages',
    allowedRolesHint: 'Super Admin, Admin (full edit), or Manager / Sales (stage progression)',
  },
  {
    pattern: /\b(?:lead|leads|prospect|convert)\b/i,
    permission: 'leads.create',
    actionLabel: 'create, modify, or convert leads',
    allowedRolesHint: 'Super Admin, Admin, Manager, Sales, or Marketing Executive (create)',
  },
  {
    pattern: /\b(?:ticket|tickets|sla|escalate|resolve)\b/i,
    permission: 'tickets.update',
    actionLabel: 'create, escalate, resolve, or modify support tickets',
    allowedRolesHint: 'Super Admin, Admin, Manager, or Support Executive',
  },
  {
    pattern: /\b(?:task|tasks|todo|reminder|complete\s+task|follow-?up)\b/i,
    permission: 'tasks.update',
    actionLabel: 'create, complete, or modify tasks',
    allowedRolesHint: 'Super Admin, Admin, Manager, Sales, Support Executive, or Marketing Executive',
  },
  {
    pattern: /\b(?:campaign|campaigns|segment|segments)\b/i,
    permission: 'campaigns.update',
    actionLabel: 'create, launch, pause, or delete campaigns and segments',
    allowedRolesHint: 'Super Admin, Admin, Manager, or Marketing Executive',
  },
  {
    pattern: /\b(?:workflow|workflows|automation|api\s*key|webhook|webhooks)\b/i,
    permission: 'workflows.manage',
    actionLabel: 'create, run, or revoke workflows, API keys, or webhooks',
    allowedRolesHint: 'Super Admin, Admin, or Manager (workflows)',
  },
  {
    pattern: /\b(?:knowledge|article|kb|sop)\b/i,
    permission: 'kb.manage',
    actionLabel: 'publish or delete Knowledge Base articles',
    allowedRolesHint: 'Super Admin, Admin, Manager, Support Executive, or Marketing Executive',
  },
  {
    pattern: /\b(?:contact|contacts|company|companies|account|accounts)\b/i,
    permission: 'contacts.create',
    actionLabel: 'create or modify contacts and companies',
    allowedRolesHint: 'Super Admin, Admin, Manager, Sales, or Marketing Executive',
  },
  {
    pattern: /\b(?:setting|settings|organization|workspace)\b/i,
    permission: 'settings.manage',
    actionLabel: 'modify workspace or organization settings',
    allowedRolesHint: 'Super Admin or Admin',
  },
];

function hasRoleCapability(userRole: string | undefined, perm: Permission): boolean {
  const normalizedRole = (userRole || 'Viewer') as Role;
  const perms = ROLE_PERMISSIONS[normalizedRole] || [];
  if (perms.includes(perm)) return true;
  // Manager & Sales can move deal stages via deals.create even without full deals.update
  if (perm === 'deals.update' && (normalizedRole === 'Manager' || normalizedRole === 'Sales')) {
    return perms.includes('deals.create');
  }
  return false;
}

/**
 * Prevents the AI Chatbot from making or simulating unauthorized CRM progress,
 * deal/stage changes, or user/role edits based on the caller's RBAC role.
 */
export function evaluateRoleMutationIntent(
  prompt: string,
  userRole?: string
): RoleMutationGuardResult {
  const clean = prompt.trim();
  if (!clean) return { blocked: false };

  // Pure informational / analytical questions should not trigger mutation blocking
  if (QUESTION_ONLY_PREFIX_RE.test(clean) && !/\b(?:please|can\s+you|could\s+you)\s+(?:create|add|delete|remove|change|move|update|mark|promote|demote|assign|escalate|resolve|convert|complete)\b/i.test(clean)) {
    return { blocked: false };
  }

  // Never block email drafting when asked by non-Viewer roles (handled separately for Viewer)
  if (/^\s*draft\b/i.test(clean) && userRole !== 'Viewer') {
    return { blocked: false };
  }

  const hasVerb = ACTION_VERB_RE.test(clean);
  if (!hasVerb) {
    return { blocked: false };
  }

  const normalizedRole = userRole || 'Viewer';
  const matchedRule = ACTION_INTENT_RULES.find((rule) => rule.pattern.test(clean));

  // Strictly block Viewer from any mutation, form filling, progress, stage change, or write request
  if (normalizedRole === 'Viewer') {
    if (
      matchedRule ||
      /\b(?:save|change|move|progress|create|update|delete|edit|mark|convert|assign|draft|fill|autofill|auto-fill|populate|prefill|pre-fill|form)\b/i.test(
        clean
      )
    ) {
      return {
        blocked: true,
        requiredPermission: matchedRule?.permission,
        message: `### Action Blocked — Read-Only Role (${normalizedRole})

No changes, form auto-fill, or pipeline progress were made. Your signed-in role (**${normalizedRole}**) has strictly **read-only** access across Inbox Sales CRM, so **InboxAI Copilot** cannot ${
          matchedRule ? matchedRule.actionLabel : 'fill forms, create, update, progress, or delete CRM records'
        }.

- **Allowed for ${normalizedRole}:** Viewing dashboards, pipeline forecasts, reports, and read-only CRM insights.
- **Required role for this action:** ${matchedRule?.allowedRolesHint || 'Authorized operational roles (Super Admin, Admin, Manager, Sales, Support Executive, or Marketing Executive)'}.`,
      };
    }
    return { blocked: false };
  }

  // Allow non-Viewer form-filling requests (actual RBAC create permission is checked in form-fill handler)
  if (/\b(?:fill(?:\s+(?:out|in|up))?|autofill|auto-fill|populate|prefill|pre-fill)\b/i.test(clean)) {
    if (matchedRule && !hasRoleCapability(normalizedRole, matchedRule.permission)) {
      return {
        blocked: true,
        requiredPermission: matchedRule.permission,
        message: `### Permission Denied — Role Restricted (${normalizedRole})

Form auto-fill was blocked. Your current role (**${normalizedRole}**) does not have permission to **${matchedRule.actionLabel}**.

- **Your Role:** ${normalizedRole}
- **Required Role:** ${matchedRule.allowedRolesHint}
- Contact a workspace **Super Admin** or **Admin** if your role requires elevated access.`,
      };
    }
    return { blocked: false };
  }

  if (matchedRule && !hasRoleCapability(normalizedRole, matchedRule.permission)) {
    return {
      blocked: true,
      requiredPermission: matchedRule.permission,
      message: `### Permission Denied — Role Restricted (${normalizedRole})

No changes or progress were made. Your current role (**${normalizedRole}**) does not have permission to **${matchedRule.actionLabel}**.

- **Your Role:** ${normalizedRole}
- **Required Role:** ${matchedRule.allowedRolesHint}
- Contact a workspace **Super Admin** or **Admin** if your role requires elevated access.`,
    };
  }

  // Even for authorized roles, InboxAI Copilot must never claim to mutate DB/roles via raw chat text
  if (
    matchedRule &&
    /\b(?:change|move|advance|progress|mark|delete|remove|promote|demote|assign|reassign|escalate|resolve|update|create|add)\b/i.test(clean) &&
    /\b(?:please|now|it|this|to\s+(?:won|lost|negotiation|proposal|qualified|admin|manager|sales|viewer|super\s+admin|completed|resolved))\b/i.test(clean)
  ) {
    return {
      blocked: true,
      requiredPermission: matchedRule.permission,
      message: `### Direct Chat Edits Disabled — Use CRM Controls (${normalizedRole})

No changes or progress were executed from chat text. **InboxAI Copilot** does not directly modify database records, pipeline stages, or user roles from conversational commands.

- Your role (**${normalizedRole}**) is verified, so please use the corresponding CRM screen (**Deals**, **Leads**, **Tickets**, **Tasks**, or **Settings → User Management & RBAC**) to apply the update safely with audit logging.`,
    };
  }

  return { blocked: false };
}

/** Filters extracted document auto-execution steps against a caller's RBAC permissions. */
export function filterAutoActionsByPermission(
  actions: CrmStepAction[],
  hasPermission: (permission: Permission) => boolean
): CrmStepAction[] {
  return actions.filter((step) => {
    if (step === 'lead') return hasPermission('leads.create');
    if (step === 'contact') return hasPermission('contacts.create');
    if (step === 'deal') return hasPermission('deals.create');
    if (step === 'task') return hasPermission('tasks.create');
    if (step === 'all') {
      return (
        hasPermission('leads.create') ||
        hasPermission('contacts.create') ||
        hasPermission('deals.create') ||
        hasPermission('tasks.create')
      );
    }
    return false;
  });
}
