import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LocaleProvider } from '../i18n/LocaleContext';
import type { Locale } from '../i18n/locales';
import { effectiveUnitSystem, unitSystemsFor } from './localeUnits';
import { fixedPreference } from './test-support';
import { UnitPreferenceProvider, useUnitSystem } from './UnitPreferenceContext';

function Displayed() {
	return <>{useUnitSystem()}</>;
}

function displayed(locale: Locale): string {
	return renderToStaticMarkup(
		<LocaleProvider value={locale}>
			<UnitPreferenceProvider value={fixedPreference('imperial')}>
				<Displayed />
			</UnitPreferenceProvider>
		</LocaleProvider>
	);
}

describe('units by language', () => {
	it('offers both systems in English and only metric in Spanish', () => {
		expect(unitSystemsFor('en')).toEqual(['metric', 'imperial']);
		expect(unitSystemsFor('es')).toEqual(['metric']);
	});

	it("displays the preference where it is offered and the language's own where it is not", () => {
		expect(effectiveUnitSystem('imperial', 'en')).toBe('imperial');
		expect(effectiveUnitSystem('metric', 'en')).toBe('metric');
		expect(effectiveUnitSystem('imperial', 'es')).toBe('metric');
	});

	it('reaches every component through the one hook', () => {
		expect(displayed('en')).toBe('imperial');
		expect(displayed('es')).toBe('metric');
	});
});
