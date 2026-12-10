import { describe, expect, it } from 'vitest';
import type { Mountain } from '../api/contract';
import { contractFixture } from '../api/test-support/contractFixtures';
import { editorialLanguage, untranslatedText } from './contentLanguage';

const complete: Mountain = {
	...(contractFixture('mountain-complete.json') as Mountain),
	description: 'A longer text.'
};
const withoutSummary: Mountain = { ...complete, summary: undefined };

describe('editorialLanguage', () => {
	it('takes English for a document read without a named language', () => {
		expect(editorialLanguage(complete, 'summary')).toBe('en');
	});

	it('takes the language the document was served in', () => {
		expect(editorialLanguage({ ...complete, contentLocale: 'es' }, 'summary')).toBe('es');
		expect(editorialLanguage({ ...complete, contentLocale: 'en' }, 'summary')).toBe('en');
	});

	it('takes English for a text served as a fallback', () => {
		const partly: Mountain = { ...complete, contentLocale: 'es', fallbackFields: ['description'] };

		expect(editorialLanguage(partly, 'summary')).toBe('es');
		expect(editorialLanguage(partly, 'description')).toBe('en');
	});
});

describe('untranslatedText', () => {
	it('says nothing on a page in the language of every text', () => {
		expect(untranslatedText(complete, 'en')).toBe('none');
		expect(untranslatedText({ ...complete, contentLocale: 'es' }, 'es')).toBe('none');
	});

	it('says all of it when the whole document is in English', () => {
		expect(untranslatedText({ ...complete, contentLocale: 'en' }, 'es')).toBe('all');
	});

	it('takes a document without a content language for English on another language’s page', () => {
		expect(untranslatedText(complete, 'es')).toBe('all');
	});

	it('says some of it when one text fell back to English', () => {
		const partly: Mountain = { ...complete, contentLocale: 'es', fallbackFields: ['summary'] };

		expect(untranslatedText(partly, 'es')).toBe('some');
	});

	it('says all of it when the only text present fell back', () => {
		const partly: Mountain = {
			...withoutSummary,
			contentLocale: 'es',
			fallbackFields: ['description']
		};

		expect(untranslatedText(partly, 'es')).toBe('all');
	});

	it('says nothing for a mountain with no editorial text, whatever language its name is in', () => {
		const bare: Mountain = { ...withoutSummary, description: undefined, contentLocale: 'en' };

		expect(untranslatedText(bare, 'es')).toBe('none');
	});
});
