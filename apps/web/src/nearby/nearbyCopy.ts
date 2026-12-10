import type { Catalog } from '../i18n/catalog';
import type { UnitSystem } from '../units/unitSystem';

export interface NearbyCopy {
	heading: string;
	/** Names the group of marks laid over the stage. */
	onStageLabel: string;
	/** A distance as it is said aloud; `value` is the figure already written in the language. */
	distanceAway: (figure: number, value: string, system: UnitSystem) => string;
}

export const NEARBY_COPY: Catalog<NearbyCopy> = {
	en: {
		heading: 'Nearby mountains',
		onStageLabel: 'Nearby mountains on the stage',
		distanceAway: (figure, value, system) => {
			const unit = system === 'imperial' ? 'mile' : 'kilometer';

			return `about ${value} ${figure === 1 ? unit : `${unit}s`} away`;
		}
	},
	es: {
		heading: 'Montañas cercanas',
		onStageLabel: 'Montañas cercanas en la vista',
		distanceAway: (figure, value, system) => {
			const unit = system === 'imperial' ? 'milla' : 'kilómetro';

			return `a aproximadamente ${value} ${figure === 1 ? unit : `${unit}s`}`;
		}
	}
};
