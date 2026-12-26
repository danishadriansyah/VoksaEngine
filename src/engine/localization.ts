import type {
  LocaleCode,
  LocalizationConfig,
  LocalizationEntry,
} from '../types/project';

export const LOCALE_ORDER: LocaleCode[] = ['en', 'id', 'jp'];

export function createDefaultLocalization(): LocalizationConfig {
  return {
    activeLocale: 'en',
    entries: [
      {
        key: 'ui.hp',
        en: 'HP',
        id: 'Darah',
        jp: '体力',
      },
      {
        key: 'ui.score',
        en: 'SCORE',
        id: 'SKOR',
        jp: 'スコア',
      },
      {
        key: 'banner.welcome',
        en: 'Welcome to the Forge Sanctum',
        id: 'Selamat Datang di Forge Sanctum',
        jp: '鍛冶の聖域へようこそ',
      },
      {
        key: 'npc.shrine_greet',
        en: 'Push the crate onto the pressure plate to unseal the gate!',
        id: 'Dorong peti ke atas pelat tekan untuk membuka gerbang!',
        jp: '木箱を感圧板に押して門を開けよう！',
      },
    ],
  };
}

export function getEffectiveLocalization(
  loc?: LocalizationConfig
): LocalizationConfig {
  if (!loc) return createDefaultLocalization();
  return {
    activeLocale: LOCALE_ORDER.includes(loc.activeLocale)
      ? loc.activeLocale
      : 'en',
    entries: Array.isArray(loc.entries) ? loc.entries : [],
  };
}

export function cycleLocale(current: LocaleCode): LocaleCode {
  const idx = LOCALE_ORDER.indexOf(current);
  return LOCALE_ORDER[(idx + 1) % LOCALE_ORDER.length];
}

/**
 * Resolves `@key` tokens using the active locale (falling back to English, then raw text).
 * Regular strings not starting with `@` pass through untouched for 100% backward compatibility.
 */
export function resolveLocalizedText(
  raw: string,
  localization?: LocalizationConfig
): string {
  if (!raw || !raw.startsWith('@')) return raw;
  const key = raw.slice(1).trim();
  if (!key) return raw;
  const eff = getEffectiveLocalization(localization);
  const entry: LocalizationEntry | undefined = eff.entries.find(
    (e) => e.key === key
  );
  if (!entry) return raw;
  const val = entry[eff.activeLocale]?.trim();
  return val || entry.en || raw;
}
