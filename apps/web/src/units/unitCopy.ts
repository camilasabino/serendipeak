import type { Catalog } from '../i18n/catalog';
import type { UnitSystem } from './unitSystem';

export interface UnitCopy {
	group: string;
	systems: Readonly<Record<UnitSystem, string>>;
}

export const UNIT_COPY: Catalog<UnitCopy> = {
	en: { group: 'Units', systems: { metric: 'Metric, meters', imperial: 'Imperial, feet' } },
	es: { group: 'Unidades', systems: { metric: 'Métrico, metros', imperial: 'Imperial, pies' } }
};
