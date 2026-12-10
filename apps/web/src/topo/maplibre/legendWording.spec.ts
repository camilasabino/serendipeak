import { describe, expect, it } from 'vitest';
import { LEGEND_WORDING, wordLegend } from './legendWording';

function fakeElement(dataset: Record<string, string> = {}, child?: object) {
	const attributes = new Map<string, string>();

	return {
		dataset,
		attributes,
		title: '',
		textContent: '',
		setAttribute: (name: string, value: string) => attributes.set(name, value),
		querySelector: () => child ?? null
	};
}

/** A drawn legend, holding the elements the provider's control writes text into. */
function drawnLegend() {
	const heading = { textContent: 'Water' };
	const known = { textContent: 'Water surface' };
	const unknown = { textContent: 'Lava field' };
	const elements: Record<string, ReturnType<typeof fakeElement>[]> = {
		'-toggle button': [fakeElement()],
		'-panel': [fakeElement()],
		'-close': [fakeElement()],
		'-info': [fakeElement()],
		'-empty': [fakeElement()],
		'-group': [fakeElement({ group: 'water' }, heading)],
		'-entry': [
			fakeElement({ key: 'water:area_inland' }, { firstChild: known }),
			fakeElement({ key: 'nature:lava_field' }, { firstChild: unknown })
		]
	};
	const root = {
		querySelectorAll: (selector: string) =>
			elements[selector.replace('.maplibre-legend-control', '')] ?? []
	} as unknown as ParentNode;

	return { root, elements, heading, known, unknown };
}

describe('legend wording', () => {
	it('writes the controls and the rows in Spanish', () => {
		const { root, elements, heading, known, unknown } = drawnLegend();

		wordLegend(root, 'es');

		expect(elements['-toggle button']![0]!.attributes.get('aria-label')).toBe(
			'Mostrar u ocultar la leyenda'
		);
		expect(elements['-toggle button']![0]!.title).toBe('');
		expect(elements['-close']![0]!.title).toBe('Cerrar la leyenda');
		expect(elements['-empty']![0]!.textContent).toBe(
			LEGEND_WORDING.es.chrome['LegendControl.Empty']
		);
		expect(heading.textContent).toBe('Hidrografía');
		expect(known.textContent).toBe('Superficie de agua');
		expect(unknown.textContent).toBe('Lava field');
	});

	it("keeps the provider's own English", () => {
		const { root, elements, heading, known } = drawnLegend();

		wordLegend(root, 'en');

		expect(elements['-toggle button']![0]!.attributes.get('aria-label')).toBe(
			'Show or hide the legend'
		);
		expect(heading.textContent).toBe('Water');
		expect(known.textContent).toBe('Water surface');
	});
});
