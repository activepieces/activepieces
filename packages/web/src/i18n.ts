import { LocalesEnum } from '@activepieces/core-utils';
import i18n from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import Backend from 'i18next-http-backend';
import ICU from 'i18next-icu';
import { initReactI18next } from 'react-i18next';

import { localeUtils } from '@/lib/locale-utils';

i18n.on('languageChanged', (language) => {
  localeUtils.applyDocumentLocale(language);
});

i18n
  .use(ICU)
  .use(Backend)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    fallbackLng: 'en',
    debug: false,
    interpolation: {
      escapeValue: false, // not needed for react as it escapes by default
    },
    supportedLngs: Object.values(LocalesEnum),
    keySeparator: false,
    nsSeparator: false,
    returnEmptyString: false,
  })
  .then(() => {
    localeUtils.applyDocumentLocale(i18n.resolvedLanguage ?? i18n.language);
  });
