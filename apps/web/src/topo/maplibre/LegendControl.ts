import {
	LegendControl as ProviderLegendControl,
	type LegendControlOptions
} from '@maptoolkit/maplibre-legend-control';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Locale } from '../../i18n/locales';
import { LegendTooltip } from './LegendTooltip';
import { LEGEND_WORDING, wordLegend } from './legendWording';

/**
 * The provider's legend in the reader's language, with the stage's tooltip in place of the browser's
 * own. A change of language redraws an open legend at once; a closed one is redrawn when opened.
 */
export class LegendControl extends ProviderLegendControl {
	private element: HTMLElement | undefined;
	private tooltip: LegendTooltip | undefined;

	constructor(
		private locale: Locale,
		options: LegendControlOptions
	) {
		super(options);
	}

	override onAdd(map: MapLibreMap): HTMLElement {
		const element = super.onAdd(map);
		const button = element.querySelector<HTMLButtonElement>(
			'.maplibre-legend-control-toggle button'
		);
		if (button?.parentElement) {
			button.removeAttribute('title');
			this.tooltip = new LegendTooltip(button.parentElement, button);
		}
		this.element = element;
		this.word();

		return element;
	}

	override onRemove(): void {
		this.tooltip?.dispose();
		this.tooltip = undefined;
		this.element = undefined;
		super.onRemove();
	}

	// The control calls this itself whenever it draws its rows.
	override update(): void {
		super.update();
		this.word();
	}

	setLocale(locale: Locale): void {
		this.locale = locale;
		this.update();
	}

	private word(): void {
		if (!this.element) {
			return;
		}
		wordLegend(this.element, this.locale);
		this.tooltip?.setText(LEGEND_WORDING[this.locale].chrome['LegendControl.Toggle']);
	}
}
