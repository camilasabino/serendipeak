import { describe, expect, it } from 'vitest';
import { ABOUT_COPY } from '../about/aboutCopy';
import { ATLAS_COPY } from '../atlas/atlasCopy';
import { ATLAS_MAP_COPY } from '../atlas/map/atlasMapCopy';
import { DISCOVERIES_COPY } from '../discoveries/discoveriesCopy';
import { EXPLORE_COPY } from '../explore/exploreCopy';
import { INSPECTION_COPY } from '../inspection/inspectionCopy';
import { PHOTO_COPY } from '../media/photoCopy';
import { DETAILS_COPY } from '../mountain-page/detailsCopy';
import { INFO_COPY } from '../mountain-page/infoCopy';
import { METADATA_COPY } from '../mountain-page/metadataCopy';
import { PAGE_COPY } from '../mountain-page/pageCopy';
import { SHARE_COPY } from '../mountain-page/shareCopy';
import { NEARBY_COPY } from '../nearby/nearbyCopy';
import { SEARCH_COPY } from '../search/searchCopy';
import { FOOTER_COPY } from '../shell/footerCopy';
import { HEADER_COPY } from '../shell/headerCopy';
import { GUIDE_COPY } from '../stage/navigationGuide';
import { STAGE_COPY } from '../stage/stageCopy';
import { TOPO_COPY } from '../topo/topoCopy';
import { UNIT_COPY } from '../units/unitCopy';
import type { Catalog } from './catalog';

const CATALOGS: Record<string, Catalog<object>> = {
	about: ABOUT_COPY,
	atlas: ATLAS_COPY,
	atlasDetails: DETAILS_COPY.atlas,
	atlasMap: ATLAS_MAP_COPY,
	details: DETAILS_COPY.mountain,
	discoveries: DISCOVERIES_COPY,
	explore: EXPLORE_COPY,
	footer: FOOTER_COPY,
	guide: GUIDE_COPY,
	header: HEADER_COPY,
	info: INFO_COPY,
	inspection: INSPECTION_COPY,
	metadata: METADATA_COPY,
	nearby: NEARBY_COPY,
	page: PAGE_COPY,
	photo: PHOTO_COPY,
	search: SEARCH_COPY,
	share: SHARE_COPY,
	stage: STAGE_COPY,
	topo: TOPO_COPY,
	units: UNIT_COPY
};

// Words Spanish writes the same way, and paths, which are not words.
const SHARED = [/^(Atlas|3D|Topo|Zoom|Mouse|N|NE|E|SE|S|WGS 84)$/, /^\/about\//];

// Message builders are called with a count of two and a stand-in text, which most accept; those
// that take a place or a trail of places are given one.
const PLACE = { code: 'EU', name: '2', article: 'los' };
const PLACE_ARGUMENTS: Record<string, unknown[]> = {
	'atlas.browseRangesIn': [PLACE],
	'atlas.continentMountains': [PLACE],
	'atlas.continentRanges': [PLACE],
	'atlas.backToPlace': [PLACE],
	'atlas.withinTrail': [['2'], 'los']
};

function textsOf(value: unknown, path: string): [string, string][] {
	if (typeof value === 'string') {
		return [[path, value]];
	}
	if (typeof value === 'function') {
		return textsOf(value(...(PLACE_ARGUMENTS[path] ?? [2, '2', 'metric'])), `${path}()`);
	}
	if (typeof value === 'object' && value !== null) {
		return Object.entries(value).flatMap(([key, child]) => textsOf(child, `${path}.${key}`));
	}

	return [];
}

describe('the Spanish catalogs', () => {
	it.each(Object.entries(CATALOGS))('leaves nothing of %s in English', (name, catalog) => {
		const english = new Map(textsOf(catalog.en, name));
		const untranslated = textsOf(catalog.es, name).filter(
			([path, text]) => english.get(path) === text && !SHARED.some((word) => word.test(text))
		);

		expect(untranslated).toEqual([]);
	});

	it('addresses the reader without voseo, vosotros or usted', () => {
		const spanish = Object.entries(CATALOGS)
			.flatMap(([name, catalog]) => textsOf(catalog.es, name))
			.map(([, text]) => text)
			.join(' ');

		expect(spanish).not.toMatch(
			/(?<!\p{L})(vos|vosotros|usted|ustedes|tenés|podés|querés|explorá|descubrí|mirá)(?!\p{L})/iu
		);
	});
});
