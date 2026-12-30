import type { Catalog } from '../i18n/catalog';
import type { CardinalLabel } from './globe/orientation';
import type { SceneFailure } from './sceneState';

export interface StageCopy {
	failures: Record<SceneFailure, string>;
	imageryDegraded: string;
	retry: string;
	detailsAvailable: string;
	resetView: string;
	pauseRotation: string;
	resumeRotation: string;
	startOrbit: string;
	pauseOrbit: string;
	resumeOrbit: string;
	hideMarkers: string;
	showMarkers: string;
	enterFullscreen: string;
	exitFullscreen: string;
	zoomIn: string;
	zoomOut: string;
	zoomGroup: string;
	navigationHelp: string;
	closeNavigationHelp: string;
	guideSections: string;
	moreControls: string;
	fewerControls: string;
	/** Each tooltip says what pressing the button does now, so it follows the state its name follows. */
	tooltips: {
		unavailable: string;
		zoomIn: string;
		zoomOut: string;
		resetView: string;
		navigationHelp: string;
		pauseRotation: string;
		resumeRotation: string;
		startOrbit: string;
		pauseOrbit: string;
		resumeOrbit: string;
		hideMarkers: string;
		showMarkers: string;
		enterFullscreen: string;
		exitFullscreen: string;
	};
	/** Said before the scale bar's figure. */
	scale: string;
	compass: {
		spoken: (degrees: number, direction: string) => string;
		/** The letters shown for each direction. */
		letters: Record<CardinalLabel, string>;
		/** The same directions as they are said aloud. */
		directions: Record<CardinalLabel, string>;
	};
}

export const STAGE_COPY: Catalog<StageCopy> = {
	en: {
		failures: {
			'missing-token': "The 3D globe isn't available on this site.",
			'initialization-failed': 'The 3D globe could not be loaded.'
		},
		imageryDegraded: 'Map imagery is temporarily unavailable.',
		retry: 'Try again',
		detailsAvailable: 'The mountain details are still available.',
		resetView: 'Reset view',
		pauseRotation: 'Pause globe rotation',
		resumeRotation: 'Rotate the globe',
		startOrbit: 'Start mountain orbit',
		pauseOrbit: 'Pause mountain orbit',
		resumeOrbit: 'Resume mountain orbit',
		hideMarkers: 'Hide mountain markers',
		showMarkers: 'Show mountain markers',
		enterFullscreen: 'Enter fullscreen',
		exitFullscreen: 'Exit fullscreen',
		zoomIn: 'Zoom in',
		zoomOut: 'Zoom out',
		zoomGroup: 'Zoom',
		navigationHelp: 'How to navigate',
		closeNavigationHelp: 'Close navigation help',
		guideSections: 'Guide sections',
		moreControls: 'More controls',
		fewerControls: 'Fewer controls',
		tooltips: {
			unavailable: 'Available once the view settles',
			zoomIn: 'Zoom in — Move closer',
			zoomOut: 'Zoom out — Move farther away',
			resetView: 'Reset to the original view',
			navigationHelp: 'View navigation instructions',
			pauseRotation: 'Pause globe rotation',
			resumeRotation: 'Resume globe rotation',
			startOrbit: 'Start 360° orbit',
			pauseOrbit: 'Pause 360° orbit',
			resumeOrbit: 'Resume 360° orbit',
			hideMarkers: 'Hide mountain markers',
			showMarkers: 'Show mountain markers',
			enterFullscreen: 'Enter fullscreen',
			exitFullscreen: 'Exit fullscreen'
		},
		scale: 'Scale:',
		compass: {
			spoken: (degrees, direction) => `Compass. Looking ${degrees} degrees ${direction}.`,
			letters: { N: 'N', NE: 'NE', E: 'E', SE: 'SE', S: 'S', SW: 'SW', W: 'W', NW: 'NW' },
			directions: {
				N: 'north',
				NE: 'northeast',
				E: 'east',
				SE: 'southeast',
				S: 'south',
				SW: 'southwest',
				W: 'west',
				NW: 'northwest'
			}
		}
	},
	es: {
		failures: {
			'missing-token': 'El globo 3D no está disponible en este sitio.',
			'initialization-failed': 'No se pudo cargar el globo 3D.'
		},
		imageryDegraded: 'Las imágenes del mapa no están disponibles por el momento.',
		retry: 'Reintentar',
		detailsAvailable: 'Los detalles de la montaña siguen disponibles.',
		resetView: 'Restablecer vista',
		pauseRotation: 'Pausar rotación',
		resumeRotation: 'Rotar el globo',
		startOrbit: 'Iniciar órbita de la montaña',
		pauseOrbit: 'Pausar órbita de la montaña',
		resumeOrbit: 'Reanudar órbita de la montaña',
		hideMarkers: 'Ocultar marcadores de montañas',
		showMarkers: 'Mostrar marcadores de montañas',
		enterFullscreen: 'Pantalla completa',
		exitFullscreen: 'Salir de pantalla completa',
		zoomIn: 'Acercar',
		zoomOut: 'Alejar',
		zoomGroup: 'Zoom',
		navigationHelp: 'Cómo navegar',
		closeNavigationHelp: 'Cerrar la ayuda de navegación',
		guideSections: 'Secciones de la guía',
		moreControls: 'Más controles',
		fewerControls: 'Menos controles',
		tooltips: {
			unavailable: 'Disponible cuando la vista se detenga',
			zoomIn: 'Acercar la vista',
			zoomOut: 'Alejar la vista',
			resetView: 'Restablecer la vista original',
			navigationHelp: 'Ver instrucciones de navegación',
			pauseRotation: 'Pausar rotación',
			resumeRotation: 'Reanudar rotación',
			startOrbit: 'Iniciar órbita de 360°',
			pauseOrbit: 'Pausar órbita de 360°',
			resumeOrbit: 'Reanudar órbita de 360°',
			hideMarkers: 'Ocultar marcadores de montañas',
			showMarkers: 'Mostrar marcadores de montañas',
			enterFullscreen: 'Pantalla completa',
			exitFullscreen: 'Salir de pantalla completa'
		},
		scale: 'Escala:',
		compass: {
			spoken: (degrees, direction) =>
				`Brújula. Orientación: ${degrees} ${degrees === 1 ? 'grado' : 'grados'}, ${direction}.`,
			letters: { N: 'N', NE: 'NE', E: 'E', SE: 'SE', S: 'S', SW: 'SO', W: 'O', NW: 'NO' },
			directions: {
				N: 'norte',
				NE: 'noreste',
				E: 'este',
				SE: 'sureste',
				S: 'sur',
				SW: 'suroeste',
				W: 'oeste',
				NW: 'noroeste'
			}
		}
	}
};
