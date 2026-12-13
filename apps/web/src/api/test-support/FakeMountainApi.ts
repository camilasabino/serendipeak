import type { Locale } from '../../i18n/locales';
import type {
	DailyMountainResult,
	MountainIndexResult,
	MountainResult,
	PastDiscoveriesResult,
	RandomMountainResult
} from '../contract';
import type { DiscoveryArchiveApi, MountainApi, MountainPreviewApi } from '../MountainApi';

export interface FakeMountainApiResults {
	mountain?: MountainResult;
	daily?: DailyMountainResult;
	random?: RandomMountainResult;
	preview?: MountainResult;
	translationPreview?: MountainResult;
	index?: MountainIndexResult;
	/** What a read in a named language answers instead of `index`, for the languages given. */
	indexes?: Partial<Record<Locale, MountainIndexResult>>;
	pastDiscoveries?: PastDiscoveriesResult;
}

export class FakeMountainApi implements MountainApi, MountainPreviewApi, DiscoveryArchiveApi {
	readonly getMountainCalls: string[] = [];
	readonly getMountainPreviewCalls: string[] = [];
	readonly getTranslationPreviewCalls: string[] = [];
	getDailyMountainCalls = 0;
	getMountainIndexCalls = 0;
	readonly getMountainIndexOptions: ({ fresh?: boolean; locale?: Locale } | undefined)[] = [];
	/** The locale of every call that can take one, in call order. */
	readonly locales: (Locale | undefined)[] = [];
	readonly getRandomMountainCalls: (string | undefined)[] = [];
	readonly getPastDiscoveriesCalls: (string | undefined)[] = [];

	constructor(private readonly results: FakeMountainApiResults = {}) {}

	async getMountain(slug: string, locale?: Locale): Promise<MountainResult> {
		this.getMountainCalls.push(slug);
		this.locales.push(locale);
		return this.results.mountain ?? { kind: 'unreachable' };
	}

	async getMountainIndex(options?: {
		fresh?: boolean;
		locale?: Locale;
	}): Promise<MountainIndexResult> {
		this.getMountainIndexCalls += 1;
		this.getMountainIndexOptions.push(options);
		this.locales.push(options?.locale);
		const localized = options?.locale && this.results.indexes?.[options.locale];

		return localized ?? this.results.index ?? { kind: 'unreachable' };
	}

	async getMountainPreview(token: string): Promise<MountainResult> {
		this.getMountainPreviewCalls.push(token);
		return this.results.preview ?? { kind: 'unreachable' };
	}

	async getTranslationPreview(token: string): Promise<MountainResult> {
		this.getTranslationPreviewCalls.push(token);
		return this.results.translationPreview ?? { kind: 'unreachable' };
	}

	async getDailyMountain(locale?: Locale): Promise<DailyMountainResult> {
		this.getDailyMountainCalls += 1;
		this.locales.push(locale);
		return this.results.daily ?? { kind: 'unreachable' };
	}

	async getRandomMountain(exclude?: string, locale?: Locale): Promise<RandomMountainResult> {
		this.getRandomMountainCalls.push(exclude);
		this.locales.push(locale);
		return this.results.random ?? { kind: 'unreachable' };
	}

	async getPastDiscoveries(before?: string, locale?: Locale): Promise<PastDiscoveriesResult> {
		this.getPastDiscoveriesCalls.push(before);
		this.locales.push(locale);
		return this.results.pastDiscoveries ?? { kind: 'unreachable' };
	}
}
