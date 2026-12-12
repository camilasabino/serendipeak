import { describe, expect, it } from 'vitest';
import type { DailyMountain, Mountain } from '../api/contract';
import { contractFixture } from '../api/test-support/contractFixtures';
import { formatElevation } from '../formatElevation';
import {
	describeFailure,
	pageTitle,
	previewNotice,
	previewTitle,
	PREVIEW_NOTICE
} from './pageCopy';
import type { FailureReason } from './pageModel';

const mountain = contractFixture('mountain-complete.json') as Mountain;
const daily = contractFixture('daily-mountain.json') as DailyMountain;

describe('pageTitle', () => {
	it('titles a permalink with the mountain name', () => {
		expect(pageTitle({ kind: 'mountain', mountain })).toBe(
			`${mountain.name} (${formatElevation(mountain.elevationMeters)}) · SerendiPeak`
		);
	});

	it("titles the daily page with today's discovery", () => {
		expect(pageTitle({ kind: 'daily', daily })).toBe('SerendiPeak — Discover & Explore Mountains');
	});

	it.each<[FailureReason, string]>([
		['not-found', 'Mountain not found · SerendiPeak'],
		['unreachable', "We couldn't load the mountain · SerendiPeak"],
		['no-eligible-mountains', "We couldn't load the mountain · SerendiPeak"],
		['api-error', "We couldn't load the mountain · SerendiPeak"]
	])('titles a %s failure', (reason, title) => {
		expect(pageTitle({ kind: 'error', reason })).toBe(title);
	});
});

describe('describeFailure', () => {
	it('offers no retry for a missing mountain', () => {
		expect(describeFailure('not-found').retryable).toBe(false);
	});

	it.each<FailureReason>(['unreachable', 'no-eligible-mountains', 'api-error'])(
		'offers a retry for %s',
		(reason) => {
			expect(describeFailure(reason).retryable).toBe(true);
		}
	);

	it('never exposes status codes or backend wording', () => {
		const reasons: FailureReason[] = [
			'not-found',
			'unreachable',
			'no-eligible-mountains',
			'api-error'
		];
		for (const reason of reasons) {
			const { title, message } = describeFailure(reason);
			expect(`${title} ${message}`).not.toMatch(/\b(404|502|503)\b|API|backend/i);
		}
	});
});

describe('previewNotice', () => {
	const translated = (translationPreview: Mountain['translationPreview']): Mountain => ({
		...mountain,
		contentLocale: 'es',
		translationPreview
	});

	it('keeps the notice of an unpublished English draft', () => {
		expect(previewNotice(mountain)).toEqual({ headline: PREVIEW_NOTICE, details: [] });
	});

	it('says which language is previewed and that it is not published, even for a public mountain', () => {
		const { headline } = previewNotice(
			translated({ locale: 'es', inEnglish: [], needingReview: [], withoutEnglish: [] })
		);

		expect(headline).toContain('saved Spanish translation draft');
		expect(headline).toContain('not published');
		expect(headline).not.toContain('This mountain is not published');
	});

	it('states nothing about a complete, current draft beyond the headline', () => {
		expect(
			previewNotice(
				translated({ locale: 'es', inEnglish: [], needingReview: [], withoutEnglish: [] })
			).details
		).toEqual([]);
	});

	it('lists what the draft leaves in English, what needs review and what it leaves out', () => {
		const { details } = previewNotice(
			translated({
				locale: 'es',
				inEnglish: ['name', 'summary'],
				needingReview: ['description'],
				withoutEnglish: ['summary']
			})
		);

		expect(details).toEqual([
			'Shown in English, the draft has no text for it: name, summary.',
			'Written against English that has since changed, so it needs review: description.',
			'Left out, the English no longer has it: summary.'
		]);
	});
});

describe('previewTitle', () => {
	it('titles an English draft preview as before', () => {
		expect(previewTitle(mountain)).toBe(`Preview: ${mountain.name}`);
	});

	it('names the language of a translation preview', () => {
		const translated: Mountain = {
			...mountain,
			translationPreview: { locale: 'es', inEnglish: [], needingReview: [], withoutEnglish: [] }
		};

		expect(previewTitle(translated)).toBe(`Preview (Spanish): ${mountain.name}`);
		expect(pageTitle({ kind: 'mountain', mountain: translated, preview: true }, 'es')).toBe(
			`Preview (Spanish): ${mountain.name} · SerendiPeak`
		);
	});
});
