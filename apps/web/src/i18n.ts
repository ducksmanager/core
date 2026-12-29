import { createI18n } from "vue-i18n";

let instance: ReturnType<typeof createI18n>;

export default (
  locale: string,
  defaultLocale: string,
  translations: Record<string, Record<string, string>>,
) => {
  if (!instance) {
    const messages = {
      ...translations,
      [defaultLocale]: Object.fromEntries(
        Object.keys(translations[Object.keys(translations)[0]]).map((key) => [
          key,
          key,
        ]),
      ),
    };

    const fallbackLocale = defaultLocale;
    // Regional locales such as en-US are resolved to their language by vue-i18n
    if (!locale || !(locale.split("-")[0] in messages)) {
      locale = fallbackLocale;
    }
    instance = createI18n({
      legacy: false,
      locale,
      fallbackLocale,
      formatFallbackMessages: true,
      silentTranslationWarn: true,
      messages,
      globalInjection: true,
    });
  }
  return { instance, i18n: instance.global };
};
