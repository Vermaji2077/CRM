import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { en } from './locales/en';

export type LanguageCode = 'de' | 'en' | 'nl';
export type LanguageLabel = 'GER' | 'ENG' | 'DUT';

export interface LanguageOption {
  code: LanguageCode;
  label: LanguageLabel;
  flag: string;
}

export const languages: LanguageOption[] = [
  { code: 'en', label: 'ENG', flag: '🇬🇧' },
  { code: 'de', label: 'GER', flag: '🇩🇪' },
  { code: 'nl', label: 'DUT', flag: '🇳🇱' },
];

type Dictionary = Record<string, string>;

const localeLoaders: Record<Exclude<LanguageCode, 'en'>, () => Promise<Dictionary>> = {
  de: () => import('./locales/de').then((m) => m.de),
  nl: () => import('./locales/nl').then((m) => m.nl),
};

interface LanguageContextType {
  language: LanguageCode;
  currentLanguage: LanguageOption;
  setLanguage: (code: LanguageCode) => void;
  t: (key: string, fallback?: string, params?: Record<string, string | number>) => string;
  tStatus: (status: string) => string;
  tPriority: (priority: string) => string;
  tRole: (role: string) => string;
  tStage: (stage: string) => string;
  tActivityType: (type: string) => string;
  tSource: (source: string) => string;
  tPeriod: (period: string) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

const STORAGE_KEY = 'inbox_crm_language';

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    if (typeof localStorage === 'undefined') return 'en';
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'de' || saved === 'en' || saved === 'nl') {
      return saved;
    }
    return 'en';
  });

  const [loadedLocales, setLoadedLocales] = useState<Partial<Record<LanguageCode, Dictionary>>>({
    en,
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
    if (language === 'en' || loadedLocales[language]) return;
    let active = true;
    void localeLoaders[language]()
      .then((dict) => {
        if (!active) return;
        setLoadedLocales((prev) => (prev[language] ? prev : { ...prev, [language]: dict }));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [language, loadedLocales]);

  const setLanguage = useCallback((code: LanguageCode) => {
    setLanguageState(code);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, code);
    }
  }, []);

  const currentLanguage = useMemo(
    () => languages.find((l) => l.code === language) || languages[0],
    [language]
  );

  const activeDict = loadedLocales[language] ?? en;

  const t = useCallback(
    (key: string, fallback?: string, params?: Record<string, string | number>): string => {
      let text = activeDict[key] ?? en[key] ?? fallback ?? key;
      if (params) {
        Object.entries(params).forEach(([paramKey, paramVal]) => {
          text = text.replace(new RegExp(`\\{${paramKey}\\}`, 'g'), String(paramVal));
        });
      }
      return text;
    },
    [activeDict]
  );

  const tStatus = useCallback(
    (status: string): string => activeDict[`status.${status}`] ?? en[`status.${status}`] ?? status,
    [activeDict]
  );

  const tPriority = useCallback(
    (priority: string): string => activeDict[`priority.${priority}`] ?? en[`priority.${priority}`] ?? priority,
    [activeDict]
  );

  const tRole = useCallback(
    (role: string): string => activeDict[`role.${role}`] ?? en[`role.${role}`] ?? role,
    [activeDict]
  );

  const tStage = useCallback(
    (stage: string): string => activeDict[`stage.${stage}`] ?? en[`stage.${stage}`] ?? stage,
    [activeDict]
  );

  const tActivityType = useCallback(
    (type: string): string => activeDict[`activity.${type}`] ?? en[`activity.${type}`] ?? type,
    [activeDict]
  );

  const tSource = useCallback(
    (source: string): string => activeDict[`source.${source}`] ?? en[`source.${source}`] ?? source,
    [activeDict]
  );

  const tPeriod = useCallback(
    (period: string): string => activeDict[`period.${period}`] ?? en[`period.${period}`] ?? period,
    [activeDict]
  );

  const contextValue = useMemo<LanguageContextType>(
    () => ({
      language,
      currentLanguage,
      setLanguage,
      t,
      tStatus,
      tPriority,
      tRole,
      tStage,
      tActivityType,
      tSource,
      tPeriod,
    }),
    [language, currentLanguage, setLanguage, t, tStatus, tPriority, tRole, tStage, tActivityType, tSource, tPeriod]
  );

  return <LanguageContext.Provider value={contextValue}>{children}</LanguageContext.Provider>;
};

export const useLanguage = (): LanguageContextType => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};
