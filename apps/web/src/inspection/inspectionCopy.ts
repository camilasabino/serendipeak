import type { Catalog } from '../i18n/catalog';
import { DEFAULT_LOCALE, type Locale } from '../i18n/locales';
import type { UnitSystem } from '../units/unitSystem';
import { elevationOf, type TerrainElevationState } from './elevation/terrainElevation';
import type { InspectionState } from './inspection';
import { formatCoordinates, formatTerrainElevation } from './inspectionFormat';

export interface InspectionCopy {
	label: string;
	heading: string;
	prompt: string;
	coordinates: string;
	updateHint: string;
	latitude: string;
	longitude: string;
	datum: string;
	elevation: string;
	elevationLoading: string;
	elevationUnavailable: string;
	center: string;
	copyName: string;
	done: string;
	noTerrain: string;
	copied: string;
	copyFailed: string;
	contextMenu: string;
	contextInspect: string;
	contextCopy: string;
	selected: (coordinates: string) => string;
	selectedElevation: (place: string, elevation: string) => string;
	selectedWithoutElevation: (place: string) => string;
	/** A position as it is said aloud, from figures written in the technical notation. */
	spokenPosition: (latitude: string, longitude: string) => string;
	degrees: (magnitude: string) => string;
	hemispheres: Record<'north' | 'south' | 'east' | 'west', string>;
	/** A terrain height as it is said aloud, from its figure. */
	/** Said in place of a figure's hyphen. */
	minus: string;
	spokenElevation: (figure: string, unit: UnitSystem) => string;
}

export const INSPECTION_COPY: Catalog<InspectionCopy> = {
	en: {
		label: 'Point info',
		heading: 'Point info',
		prompt: 'Select a point on the map to view its coordinates and approximate elevation.',
		coordinates: 'Coordinates',
		updateHint: 'Select another point to update.',
		latitude: 'Latitude',
		longitude: 'Longitude',
		datum: 'WGS 84',
		elevation: 'Approx. terrain elevation',
		elevationLoading: 'Loading elevation…',
		elevationUnavailable: 'Elevation unavailable',
		center: 'Use map center',
		copyName: 'Copy coordinates',
		done: 'Done',
		noTerrain: 'No terrain at the center of the view.',
		copied: 'Coordinates copied',
		copyFailed: 'Could not copy coordinates',
		contextMenu: 'Location actions',
		contextInspect: 'Point info here',
		contextCopy: 'Copy coordinates',
		selected: (coordinates) => `Selected location: ${coordinates}`,
		selectedElevation: (place, elevation) => `${place}. Approximate terrain elevation ${elevation}`,
		selectedWithoutElevation: (place) => `${place}. Terrain elevation unavailable`,
		spokenPosition: (latitude, longitude) => `latitude ${latitude}, longitude ${longitude}`,
		degrees: (magnitude) => `${magnitude} degrees`,
		hemispheres: { north: 'north', south: 'south', east: 'east', west: 'west' },
		minus: 'minus ',
		spokenElevation: (figure, unit) => `${figure} ${unit === 'imperial' ? 'feet' : 'meters'}`
	},
	es: {
		label: 'Información del punto',
		heading: 'Información del punto',
		prompt: 'Selecciona un punto del mapa para ver sus coordenadas y su altitud aproximada.',
		coordinates: 'Coordenadas',
		updateHint: 'Selecciona otro punto para actualizar.',
		latitude: 'Latitud',
		longitude: 'Longitud',
		datum: 'WGS 84',
		elevation: 'Altitud aprox. del terreno',
		elevationLoading: 'Cargando altitud…',
		elevationUnavailable: 'Altitud no disponible',
		center: 'Usar el centro',
		copyName: 'Copiar coordenadas',
		done: 'Listo',
		noTerrain: 'No hay terreno en el centro de la vista.',
		copied: 'Coordenadas copiadas',
		copyFailed: 'No se pudieron copiar las coordenadas',
		contextMenu: 'Acciones del lugar',
		contextInspect: 'Información de este punto',
		contextCopy: 'Copiar coordenadas',
		selected: (coordinates) => `Lugar seleccionado: ${coordinates}`,
		selectedElevation: (place, elevation) =>
			`${place}. Altitud aproximada del terreno: ${elevation}`,
		selectedWithoutElevation: (place) => `${place}. Altitud del terreno no disponible`,
		spokenPosition: (latitude, longitude) => `latitud ${latitude}, longitud ${longitude}`,
		degrees: (magnitude) => `${magnitude} grados`,
		hemispheres: { north: 'norte', south: 'sur', east: 'este', west: 'oeste' },
		minus: 'menos ',
		spokenElevation: (figure, unit) => `${figure} ${unit === 'imperial' ? 'pies' : 'metros'}`
	}
};

/** What the reader is asked to do; undefined once a place is selected, or while not inspecting. */
export function inspectionPrompt(
	state: InspectionState,
	locale: Locale = DEFAULT_LOCALE
): string | undefined {
	return state.phase === 'awaiting' ? INSPECTION_COPY[locale].prompt : undefined;
}

/**
 * What a screen reader hears as the inspection moves on: the prompt, then each place selected, once.
 * Selecting the same place again words the same and is not heard again. The terrain height is said
 * once, as it arrives, after the place it belongs to; while it loads nothing is added, so a lookup
 * is never announced as it begins.
 */
export function inspectionAnnouncement(
	state: InspectionState,
	elevation: TerrainElevationState = { phase: 'idle' },
	system: UnitSystem = 'metric',
	locale: Locale = DEFAULT_LOCALE
): string {
	if (state.phase !== 'selected') {
		return inspectionPrompt(state, locale) ?? '';
	}
	const copy = INSPECTION_COPY[locale];
	const place = copy.selected(formatCoordinates(state.place, locale).spoken);
	const height = elevationOf(elevation, state.place);
	if (height.phase === 'available') {
		const { spoken } = formatTerrainElevation(height.meters, system, locale);

		return copy.selectedElevation(place, spoken);
	}

	return height.phase === 'unavailable' ? copy.selectedWithoutElevation(place) : place;
}
