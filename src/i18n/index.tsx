import { createContext, useContext, type ReactNode } from 'react'

export type Lang = 'zh' | 'en'

const locales = {
  zh: { lang: 'zh', t: (zh: string, _en: string) => zh },
  en: { lang: 'en', t: (_zh: string, en: string) => en },
} as const

const I18nContext = createContext<(typeof locales)[Lang]>(locales.zh)

export function I18nProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  return <I18nContext.Provider value={locales[lang]}>{children}</I18nContext.Provider>
}

export const useI18n = () => useContext(I18nContext)
