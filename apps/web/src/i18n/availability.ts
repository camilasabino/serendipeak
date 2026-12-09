import { DEFAULT_LOCALE, LOCALES, type Locale } from './locales';

/**
 * How far a language is released. `off`: its pages do not exist. `hidden`: its pages answer at
 * their address for review, but nothing links to them and search engines are asked not to index
 * them; it hides nothing from anyone who has the address. `public`: offered and indexable.
 */
export type LocaleStage = 'off' | 'hidden' | 'public';

export type LocaleStages = Readonly<Record<Locale, LocaleStage>>;

const STAGES: readonly LocaleStage[] = ['off', 'hidden', 'public'];

type StageEnv = Readonly<Record<string, string | undefined>>;

const reported = new Set<string>();

// Stages are read on every request; a misconfigured value is worth one log line, not one per page.
function warnOnce(message: string): void {
	if (!reported.has(message)) {
		reported.add(message);
		console.warn(message);
	}
}

/** The runtime variable that releases a language, such as `LOCALE_STAGE_ES`. */
export function stageVariable(locale: Locale): string {
	return `LOCALE_STAGE_${locale.toUpperCase()}`;
}

/**
 * Each language's stage, read on the server at request time so a release needs a restart and no
 * build. The default language is always public. Any other language is off unless its variable
 * names a stage: a missing value is the normal state, and a malformed one is reported and read as
 * off, because exposing an unfinished language by mistake is worse than withholding it.
 */
export function readLocaleStages(
	env: StageEnv,
	warn: (message: string) => void = warnOnce
): LocaleStages {
	const entries = LOCALES.map((locale): [Locale, LocaleStage] => {
		if (locale === DEFAULT_LOCALE) {
			return [locale, 'public'];
		}

		const name = stageVariable(locale);
		const raw = env[name];
		if (raw === undefined || raw.trim() === '') {
			return [locale, 'off'];
		}

		const value = raw.trim().toLowerCase();
		if (!(STAGES as readonly string[]).includes(value)) {
			warn(`${name} must be one of ${STAGES.join(', ')}: "${raw}". The language stays off.`);
			return [locale, 'off'];
		}

		return [locale, value as LocaleStage];
	});

	return Object.fromEntries(entries) as Record<Locale, LocaleStage>;
}

export function isServed(locale: Locale, stages: LocaleStages): boolean {
	return stages[locale] !== 'off';
}

export function isIndexable(locale: Locale, stages: LocaleStages): boolean {
	return stages[locale] === 'public';
}

/**
 * The languages a page offers, in a fixed order: every public one, and the page's own. A page in a
 * hidden language therefore always offers a way back to the default one. A single choice is no
 * choice, so the selector is then left out.
 */
export function languageChoices(current: Locale, stages: LocaleStages): Locale[] {
	const choices = LOCALES.filter((locale) => locale === current || isIndexable(locale, stages));

	return choices.length > 1 ? choices : [];
}
