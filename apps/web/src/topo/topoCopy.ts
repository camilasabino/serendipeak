import type { Catalog } from '../i18n/catalog';
import type { MeasuredDistance } from './measurementFormat';

export interface TopoCopy {
	stageViewGroup: string;
	/** The mode switch: the short text it shows, and the name that says what the view is. */
	terrainModeText: string;
	terrainModeLabel: string;
	topoModeText: string;
	topoModeLabel: string;
	regionLabel: (mountainName: string) => string;
	summitMarkerLabel: (mountainName: string, elevationText: string) => string;
	loading: string;
	failure: string;
	failureHint: string;
	retry: string;
	exit: string;
	oneFingerOn: string;
	oneFingerOff: string;
	zoomGroup: string;
	zoomIn: string;
	zoomOut: string;
	reset: string;
	surroundings: string;
	scaleLabel: string;
	toolsGroup: string;
	/** What MapLibre writes itself: the canvas's name and its notices about a blocked gesture. */
	canvasLabel: string;
	twoFingerHint: string;
	ctrlScrollHint: string;
	commandScrollHint: string;
	measure: {
		label: string;
		group: string;
		first: string;
		next: string;
		total: string;
		finished: string;
		center: string;
		undo: string;
		undoName: string;
		finish: string;
		finishName: string;
		clear: string;
		newMeasurement: string;
		done: string;
		segments: (count: number) => string;
		/** Each unit as it is said aloud, one and many. */
		units: Record<MeasuredDistance['unit'], readonly [string, string]>;
		lessThanOne: (unit: string) => string;
	};
}

export const TOPO_COPY: Catalog<TopoCopy> = {
	en: {
		stageViewGroup: 'Stage view',
		terrainModeText: '3D',
		terrainModeLabel: '3D terrain',
		topoModeText: 'Topo',
		topoModeLabel: 'Topo map',
		regionLabel: (mountainName) => `Topographic map around ${mountainName}`,
		summitMarkerLabel: (mountainName, elevationText) => `${mountainName} summit, ${elevationText}`,
		loading: 'Loading the topographic map...',
		failure: 'The topographic map could not be loaded.',
		failureHint: 'The 3D terrain and the mountain details are still available.',
		retry: 'Try again',
		exit: 'Back to 3D terrain',
		oneFingerOn: 'Move the map with one finger',
		oneFingerOff: 'Scroll the page with one finger',
		zoomGroup: 'Map zoom',
		zoomIn: 'Zoom in on the map',
		zoomOut: 'Zoom out on the map',
		reset: 'Return to the summit',
		surroundings: 'View surroundings',
		scaleLabel: 'Map scale',
		toolsGroup: 'Map tools',
		canvasLabel: 'Topographic map. Use the arrow keys to pan and plus or minus to zoom.',
		twoFingerHint: 'Use two fingers to move the map',
		ctrlScrollHint: 'Use Ctrl + scroll to zoom the map',
		commandScrollHint: 'Use ⌘ + scroll to zoom the map',
		measure: {
			label: 'Measure distance',
			group: 'Distance measurement',
			first: 'Select the first point on the map.',
			next: 'Select the next point to extend the path.',
			total: 'Total distance',
			finished: 'Measurement finished',
			center: 'Use map center',
			undo: 'Undo',
			undoName: 'Undo last point',
			finish: 'Finish',
			finishName: 'Finish measurement',
			clear: 'Clear',
			newMeasurement: 'New measurement',
			done: 'Done',
			segments: (count) => `${count} ${count === 1 ? 'segment' : 'segments'}`,
			units: {
				m: ['meter', 'meters'],
				km: ['kilometer', 'kilometers'],
				ft: ['foot', 'feet'],
				mi: ['mile', 'miles']
			},
			lessThanOne: (unit) => `less than 1 ${unit}`
		}
	},
	es: {
		stageViewGroup: 'Vista del mapa',
		terrainModeText: '3D',
		terrainModeLabel: 'Terreno 3D',
		topoModeText: 'Topo',
		topoModeLabel: 'Mapa topográfico',
		regionLabel: (mountainName) => `Mapa topográfico alrededor de ${mountainName}`,
		summitMarkerLabel: (mountainName, elevationText) =>
			`Cumbre de ${mountainName}, ${elevationText}`,
		loading: 'Cargando el mapa topográfico...',
		failure: 'No se pudo cargar el mapa topográfico.',
		failureHint: 'El terreno 3D y los detalles de la montaña siguen disponibles.',
		retry: 'Reintentar',
		exit: 'Volver al terreno 3D',
		oneFingerOn: 'Mover el mapa con un dedo',
		oneFingerOff: 'Desplazar la página con un dedo',
		zoomGroup: 'Zoom del mapa',
		zoomIn: 'Acercar el mapa',
		zoomOut: 'Alejar el mapa',
		reset: 'Volver a la cumbre',
		surroundings: 'Ver el entorno',
		scaleLabel: 'Escala del mapa',
		toolsGroup: 'Herramientas del mapa',
		canvasLabel: 'Mapa topográfico. Las flechas lo desplazan; más y menos acercan o alejan.',
		twoFingerHint: 'Usa dos dedos para mover el mapa',
		ctrlScrollHint: 'Usa Ctrl + desplazamiento para acercar o alejar el mapa',
		commandScrollHint: 'Usa ⌘ + desplazamiento para acercar o alejar el mapa',
		measure: {
			label: 'Medir distancia',
			group: 'Medición de distancia',
			first: 'Selecciona el primer punto en el mapa.',
			next: 'Selecciona el siguiente punto para extender el recorrido.',
			total: 'Distancia total',
			finished: 'Medición finalizada',
			center: 'Usar el centro',
			undo: 'Deshacer',
			undoName: 'Deshacer el último punto',
			finish: 'Finalizar',
			finishName: 'Finalizar la medición',
			clear: 'Limpiar',
			newMeasurement: 'Nueva medición',
			done: 'Listo',
			segments: (count) => `${count} ${count === 1 ? 'tramo' : 'tramos'}`,
			units: {
				m: ['metro', 'metros'],
				km: ['kilómetro', 'kilómetros'],
				ft: ['pie', 'pies'],
				mi: ['milla', 'millas']
			},
			lessThanOne: (unit) => `menos de 1 ${unit}`
		}
	}
};
