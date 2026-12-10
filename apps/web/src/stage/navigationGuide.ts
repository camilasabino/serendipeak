import type { Catalog } from '../i18n/catalog';
import { DEFAULT_LOCALE, type Locale } from '../i18n/locales';

export type GuideTab = 'mouse' | 'touch' | 'controls';

export const GUIDE_TABS: readonly GuideTab[] = ['mouse', 'touch', 'controls'];

export type GuideIcon =
	| 'move'
	| 'scroll'
	| 'tilt-rotate'
	| 'open'
	| 'drag-one'
	| 'pinch'
	| 'drag-two'
	| 'twist'
	| 'zoom'
	| 'reset'
	| 'surroundings'
	| 'measure'
	| 'inspect'
	| 'rotation'
	| 'pause'
	| 'markers'
	| 'markers-hidden'
	| 'orbit'
	| 'fullscreen'
	| 'fullscreen-exit'
	| 'one-finger-move'
	| 'one-finger-scroll'
	| 'keys';

export interface GuideRow {
	icon: GuideIcon;
	action: string;
	description: string;
}

export interface GuideContent {
	rows: readonly GuideRow[];
	/** One line under the rows, for what a row cannot say on its own. */
	note?: string;
}

type Words<Key extends string> = Readonly<Record<Key, string>>;

export interface GuideCopy {
	tabs: Readonly<Record<GuideTab, string>>;
	/** The name that opens each row; unique within a tab. */
	actions: Words<
		| 'move'
		| 'zoom'
		| 'open'
		| 'group'
		| 'measure'
		| 'pointInfo'
		| 'rightClick'
		| 'oneFinger'
		| 'keyboard'
		| 'tiltRotate'
		| 'tilt'
		| 'turn'
		| 'zoomSteps'
		| 'resetMapView'
		| 'resetView'
		| 'returnToSummit'
		| 'viewSurroundings'
		| 'measureDistance'
		| 'orbit'
		| 'rotation'
		| 'markers'
		| 'fullscreen'
	>;
	/** What each row says the action does. A quoted control is named as the control names itself. */
	descriptions: Words<
		| 'dragMap'
		| 'dragGlobe'
		| 'dragTwoFingers'
		| 'dragOneFinger'
		| 'scrollOrDoubleClick'
		| 'scrollOrRightDrag'
		| 'pinchOrDoubleTap'
		| 'pinch'
		| 'ctrlDrag'
		| 'tiltFingers'
		| 'twistFingers'
		| 'clickNearby'
		| 'tapNearby'
		| 'clickPointOrName'
		| 'tapPointOrName'
		| 'clickCluster'
		| 'tapCluster'
		| 'clickToMeasure'
		| 'tapToMeasure'
		| 'clickMapToInspect'
		| 'tapMapToInspect'
		| 'clickTerrainToInspect'
		| 'tapTerrainToInspect'
		| 'rightClickActions'
		| 'oneFingerMoving'
		| 'oneFingerScrolling'
		| 'keyboardMap'
		| 'zoomStep'
		| 'resetAtlasMap'
		| 'atlasOverview'
		| 'startingView'
		| 'frameNeighbours'
		| 'measureTotal'
		| 'inspectMapPlace'
		| 'inspectViewPlace'
		| 'circleSummit'
		| 'pauseOrResumeTurn'
		| 'showMountainMarkers'
		| 'hideMountainMarkers'
		| 'showSummitAndNearbyMarkers'
		| 'hideSummitAndNearbyMarkers'
		| 'showSummitMarker'
		| 'hideSummitMarker'
		| 'enterFullscreen'
		| 'leaveFullscreen'
	>;
	notes: Words<
		| 'oneFinger'
		| 'overlappingPoints'
		| 'atlasMarkersHidden'
		| 'mapMarkersHidden'
		| 'movingStopsOrbit'
	>;
}

export const GUIDE_COPY: Catalog<GuideCopy> = {
	en: {
		tabs: { mouse: 'Mouse', touch: 'Touch', controls: 'Controls' },
		actions: {
			move: 'Move',
			zoom: 'Zoom',
			open: 'Open',
			group: 'Group',
			measure: 'Measure',
			pointInfo: 'Point info',
			rightClick: 'Right-click',
			oneFinger: 'One finger',
			keyboard: 'Keyboard',
			tiltRotate: 'Tilt & rotate',
			tilt: 'Tilt',
			turn: 'Turn',
			zoomSteps: '+ and −',
			resetMapView: 'Reset the map view',
			resetView: 'Reset view',
			returnToSummit: 'Return to the summit',
			viewSurroundings: 'View surroundings',
			measureDistance: 'Measure distance',
			orbit: '360° orbit',
			rotation: 'Rotation',
			markers: 'Markers',
			fullscreen: 'Fullscreen'
		},
		descriptions: {
			dragMap: 'Drag the map',
			dragGlobe: 'Drag the globe',
			dragTwoFingers: 'Drag with two fingers',
			dragOneFinger: 'Drag with one finger',
			scrollOrDoubleClick: 'Scroll, or double-click',
			scrollOrRightDrag: 'Scroll, or right-drag',
			pinchOrDoubleTap: 'Pinch, or double-tap',
			pinch: 'Pinch',
			ctrlDrag: 'Ctrl + drag',
			tiltFingers: 'Drag two fingers up or down',
			twistFingers: 'Twist two fingers',
			clickNearby: 'Click a nearby summit',
			tapNearby: 'Tap a nearby summit',
			clickPointOrName: 'Click a point or name',
			tapPointOrName: 'Tap a point or name',
			clickCluster: 'Click a number to zoom in on it',
			tapCluster: 'Tap a number to zoom in on it',
			clickToMeasure: 'With Measure distance on, click points to trace a path',
			tapToMeasure:
				'With Measure distance on, tap points to trace a path. Dragging, pinching or scrolling never places one',
			clickMapToInspect: 'With Point info on, click a point',
			tapMapToInspect:
				'With Point info on, tap a point. Dragging, pinching or scrolling never selects one',
			clickTerrainToInspect: 'With Point info on, click the terrain',
			tapTerrainToInspect:
				'With Point info on, tap the terrain. Dragging or pinching never selects a point',
			rightClickActions: 'Point info here, or copy the coordinates under the pointer',
			oneFingerMoving: 'Moves the map. “Scroll the page with one finger” gives it back to the page',
			oneFingerScrolling:
				'Scrolls the page. “Move the map with one finger” lets it move the map; press the button again to scroll',
			keyboardMap: 'Arrow keys move, + and − zoom, once the map has focus',
			zoomStep: 'Zoom one step',
			resetAtlasMap: 'The whole world, or the places you have narrowed the atlas to',
			atlasOverview: 'Back to the Atlas overview',
			startingView: 'Back to the starting view',
			frameNeighbours: 'Frame the summit with its nearest neighbours',
			measureTotal:
				'Total distance along the points you place, in a straight line from one to the next. Use map center, or Enter on the map, takes its middle',
			inspectMapPlace:
				'Coordinates in WGS 84 and approximate terrain elevation of a point. Use map center, or Enter on the map, takes its middle',
			inspectViewPlace:
				'Coordinates in WGS 84 and approximate terrain elevation of a point. Use map center takes the middle of the view',
			circleSummit: 'Circle the summit',
			pauseOrResumeTurn: 'Pause or resume the turn',
			showMountainMarkers: 'Show the mountain markers',
			hideMountainMarkers: 'Hide the mountain markers',
			showSummitAndNearbyMarkers: 'Show the summit and nearby markers',
			hideSummitAndNearbyMarkers: 'Hide the summit and nearby markers',
			showSummitMarker: 'Show the summit marker',
			hideSummitMarker: 'Hide the summit marker',
			enterFullscreen: 'Fill the screen',
			leaveFullscreen: 'Leave fullscreen'
		},
		notes: {
			oneFinger: 'In fullscreen, or on a wider screen, one finger moves the map directly.',
			overlappingPoints: 'Where points overlap, a short list opens.',
			atlasMarkersHidden: 'Markers are hidden. Every mountain is still in the list and in Search.',
			mapMarkersHidden: 'Markers are hidden. The map keeps its own names and trails.',
			movingStopsOrbit: 'Moving the map yourself stops the orbit.'
		}
	},
	es: {
		tabs: { mouse: 'Mouse', touch: 'Táctil', controls: 'Controles' },
		actions: {
			move: 'Mover',
			zoom: 'Zoom',
			open: 'Abrir',
			group: 'Grupo',
			measure: 'Medir',
			pointInfo: 'Información del punto',
			rightClick: 'Clic derecho',
			oneFinger: 'Un dedo',
			keyboard: 'Teclado',
			tiltRotate: 'Inclinar y girar',
			tilt: 'Inclinar',
			turn: 'Girar',
			zoomSteps: '+ y −',
			resetMapView: 'Restablecer la vista del mapa',
			resetView: 'Restablecer vista',
			returnToSummit: 'Volver a la cumbre',
			viewSurroundings: 'Ver el entorno',
			measureDistance: 'Medir distancia',
			orbit: 'Órbita de 360°',
			rotation: 'Rotación',
			markers: 'Marcadores',
			fullscreen: 'Pantalla completa'
		},
		descriptions: {
			dragMap: 'Arrastrar el mapa',
			dragGlobe: 'Arrastrar el globo',
			dragTwoFingers: 'Arrastrar con dos dedos',
			dragOneFinger: 'Arrastrar con un dedo',
			scrollOrDoubleClick: 'Usar la rueda o hacer doble clic',
			scrollOrRightDrag: 'Usar la rueda o arrastrar con el botón derecho',
			pinchOrDoubleTap: 'Pellizcar o tocar dos veces',
			pinch: 'Pellizcar',
			ctrlDrag: 'Ctrl + arrastrar',
			tiltFingers: 'Arrastrar dos dedos hacia arriba o hacia abajo',
			twistFingers: 'Rotar dos dedos',
			clickNearby: 'Hacer clic en una cumbre cercana',
			tapNearby: 'Tocar una cumbre cercana',
			clickPointOrName: 'Hacer clic en un punto o un nombre',
			tapPointOrName: 'Tocar un punto o un nombre',
			clickCluster: 'Hacer clic en un número para acercar ese grupo',
			tapCluster: 'Tocar un número para acercar ese grupo',
			clickToMeasure: 'Con Medir distancia activado, hacer clic en puntos para trazar un recorrido',
			tapToMeasure:
				'Con Medir distancia activado, tocar puntos para trazar un recorrido. Arrastrar, pellizcar o desplazar la página nunca marca un punto',
			clickMapToInspect: 'Con Información del punto activada, hacer clic en un punto',
			tapMapToInspect:
				'Con Información del punto activada, tocar un punto. Arrastrar, pellizcar o desplazar la página nunca selecciona uno',
			clickTerrainToInspect: 'Con Información del punto activada, hacer clic en el terreno',
			tapTerrainToInspect:
				'Con Información del punto activada, tocar el terreno. Arrastrar o pellizcar nunca selecciona un punto',
			rightClickActions: 'Ver la información de ese punto o copiar sus coordenadas',
			oneFingerMoving:
				'Mueve el mapa. “Desplazar la página con un dedo” devuelve ese gesto a la página',
			oneFingerScrolling:
				'Desplaza la página. “Mover el mapa con un dedo” permite mover el mapa; el mismo botón vuelve a desplazar',
			keyboardMap: 'Con el foco en el mapa, las flechas lo mueven y + y − acercan o alejan',
			zoomStep: 'Acercar o alejar un paso',
			resetAtlasMap: 'El mundo entero o los lugares a los que se haya acotado el atlas',
			atlasOverview: 'Volver a la vista general del atlas',
			startingView: 'Volver a la vista inicial',
			frameNeighbours: 'Encuadrar la cumbre con sus vecinas más cercanas',
			measureTotal:
				'Distancia total entre los puntos marcados, en línea recta de uno al siguiente. Usar el centro, o Enter sobre el mapa, toma ese punto',
			inspectMapPlace:
				'Coordenadas en WGS 84 y altitud aproximada del terreno de un punto. Usar el centro, o Enter sobre el mapa, toma ese punto',
			inspectViewPlace:
				'Coordenadas en WGS 84 y altitud aproximada del terreno de un punto. Usar el centro toma el centro de la vista',
			circleSummit: 'Girar alrededor de la cumbre',
			pauseOrResumeTurn: 'Pausar o reanudar el giro',
			showMountainMarkers: 'Mostrar los marcadores de montañas',
			hideMountainMarkers: 'Ocultar los marcadores de montañas',
			showSummitAndNearbyMarkers: 'Mostrar los marcadores de la cumbre y de las montañas cercanas',
			hideSummitAndNearbyMarkers: 'Ocultar los marcadores de la cumbre y de las montañas cercanas',
			showSummitMarker: 'Mostrar el marcador de la cumbre',
			hideSummitMarker: 'Ocultar el marcador de la cumbre',
			enterFullscreen: 'Ocupar toda la pantalla',
			leaveFullscreen: 'Salir de pantalla completa'
		},
		notes: {
			oneFinger:
				'En pantalla completa, o en una pantalla más ancha, un dedo mueve el mapa directamente.',
			overlappingPoints: 'Donde los puntos se superponen, se abre una lista breve.',
			atlasMarkersHidden:
				'Los marcadores están ocultos. Todas las montañas siguen en la lista y en Buscar.',
			mapMarkersHidden:
				'Los marcadores están ocultos. El mapa conserva sus propios nombres y senderos.',
			movingStopsOrbit: 'Mover la vista manualmente detiene la órbita.'
		}
	}
};

/**
 * What the guide may describe: the atlas explains its rotation and overview, a mountain its orbit
 * and starting view, the topographic map its flat, north-up gestures, and none mentions another's
 * controls. The buttons listed are those the stage shows now. Each explains the markers switch in
 * its own words wherever the stage offers one: `markersHidden` is absent where it does not. On the
 * map, `nearby` says whether any neighbouring summit is marked there to be opened. Where a button's
 * glyph changes with its state (rotation, orbit, fullscreen, one finger), the guide draws the glyph
 * the button shows now, so each carries that state beside whether the button exists.
 */
export type NavigationHelpContext =
	| {
			kind: 'atlas';
			markersHidden?: boolean;
			rotation: boolean;
			/** Whether the globe is turning now, so the button offers a pause. */
			rotating?: boolean;
			fullscreen: boolean;
			fullscreenActive?: boolean;
	  }
	| {
			kind: 'mountain';
			markersHidden?: boolean;
			orbit: boolean;
			/** Whether the camera is circling the summit now, so the button offers a pause. */
			orbiting?: boolean;
			/** Whether the stage offers Point info. */
			inspect?: boolean;
			fullscreen: boolean;
			fullscreenActive?: boolean;
	  }
	| {
			kind: 'atlas-map';
			markersHidden?: boolean;
			/** As on the mountain's map: absent where one finger moves the map already. */
			oneFinger?: boolean;
			fullscreen: boolean;
			fullscreenActive?: boolean;
	  }
	| {
			kind: 'topo';
			markersHidden?: boolean;
			nearby: boolean;
			/** Whether the map offers View surroundings: some neighbour can share a frame with the summit. */
			surroundings?: boolean;
			/** Whether the map offers Measure distance. */
			measure?: boolean;
			/** Whether the map offers Point info. */
			inspect?: boolean;
			/**
			 * Whether one finger moves the map now. Absent where the map offers no such button: there one
			 * finger already moves the map, which the note says.
			 */
			oneFinger?: boolean;
			fullscreen: boolean;
			fullscreenActive?: boolean;
	  };

type ActionName = keyof GuideCopy['actions'];
type DescriptionName = keyof GuideCopy['descriptions'];
type Row = (icon: GuideIcon, action: ActionName, description: DescriptionName) => GuideRow;

type AtlasMapContext = Extract<NavigationHelpContext, { kind: 'atlas-map' }>;
type TopoContext = Extract<NavigationHelpContext, { kind: 'topo' }>;
type GlobeContext = Extract<NavigationHelpContext, { kind: 'atlas' | 'mountain' }>;

function fullscreenRow(row: Row, active: boolean | undefined): GuideRow {
	return active === true
		? row('fullscreen-exit', 'fullscreen', 'leaveFullscreen')
		: row('fullscreen', 'fullscreen', 'enterFullscreen');
}

/** The markers switch, where the stage has one, saying what pressing it would do. */
function markerRows(
	row: Row,
	markersHidden: boolean | undefined,
	show: DescriptionName,
	hide: DescriptionName
): readonly GuideRow[] {
	if (markersHidden === undefined) {
		return [];
	}

	return [markersHidden ? row('markers-hidden', 'markers', show) : row('markers', 'markers', hide)];
}

function zoomRow(row: Row): GuideRow {
	return row('zoom', 'zoomSteps', 'zoomStep');
}

function oneFingerRows(row: Row, oneFinger: boolean | undefined): readonly GuideRow[] {
	if (oneFinger === undefined) {
		return [];
	}

	return [
		oneFinger
			? row('one-finger-scroll', 'oneFinger', 'oneFingerMoving')
			: row('one-finger-move', 'oneFinger', 'oneFingerScrolling')
	];
}

// The map's own bindings: MapLibre's pan and zoom, with rotation and tilt switched off. Where the
// map sits in a page that scrolls, one finger scrolls the page, so two fingers always move the map.
function topoGestureRows(
	row: Row,
	tab: 'mouse' | 'touch',
	context: TopoContext
): readonly GuideRow[] {
	const openable = context.nearby && context.markersHidden !== true;
	const measurable = context.measure === true;
	const inspectable = context.inspect === true;

	if (tab === 'mouse') {
		return [
			row('move', 'move', 'dragMap'),
			row('scroll', 'zoom', 'scrollOrDoubleClick'),
			...(openable ? [row('open', 'open', 'clickNearby')] : []),
			...(measurable ? [row('measure', 'measure', 'clickToMeasure')] : []),
			...(inspectable
				? [
						row('inspect', 'pointInfo', 'clickMapToInspect'),
						row('inspect', 'rightClick', 'rightClickActions')
					]
				: [])
		];
	}

	return [
		row('drag-two', 'move', 'dragTwoFingers'),
		row('pinch', 'zoom', 'pinchOrDoubleTap'),
		...oneFingerRows(row, context.oneFinger),
		...(openable ? [row('open', 'open', 'tapNearby')] : []),
		...(measurable ? [row('measure', 'measure', 'tapToMeasure')] : []),
		...(inspectable ? [row('inspect', 'pointInfo', 'tapMapToInspect')] : [])
	];
}

function topoControlRows(row: Row, context: TopoContext): readonly GuideRow[] {
	return [
		zoomRow(row),
		row('reset', 'returnToSummit', 'startingView'),
		...(context.surroundings === true
			? [row('surroundings', 'viewSurroundings', 'frameNeighbours')]
			: []),
		...markerRows(
			row,
			context.markersHidden,
			'showSummitAndNearbyMarkers',
			'hideSummitAndNearbyMarkers'
		),
		...(context.measure === true ? [row('measure', 'measureDistance', 'measureTotal')] : []),
		...(context.inspect === true ? [row('inspect', 'pointInfo', 'inspectMapPlace')] : []),
		...(context.fullscreen ? [fullscreenRow(row, context.fullscreenActive)] : []),
		row('keys', 'keyboard', 'keyboardMap')
	];
}

function atlasMapGuide(
	row: Row,
	notes: GuideCopy['notes'],
	context: AtlasMapContext
): Record<GuideTab, GuideContent> {
	const hidden = context.markersHidden === true;
	const note = hidden ? undefined : notes.overlappingPoints;

	return {
		mouse: {
			rows: [
				row('move', 'move', 'dragMap'),
				row('scroll', 'zoom', 'scrollOrDoubleClick'),
				...(hidden
					? []
					: [row('open', 'open', 'clickPointOrName'), row('open', 'group', 'clickCluster')])
			],
			note
		},
		touch: {
			rows: [
				row('drag-two', 'move', 'dragTwoFingers'),
				row('pinch', 'zoom', 'pinchOrDoubleTap'),
				...oneFingerRows(row, context.oneFinger),
				...(hidden
					? []
					: [row('open', 'open', 'tapPointOrName'), row('open', 'group', 'tapCluster')])
			],
			note: notes.oneFinger
		},
		controls: {
			rows: [
				zoomRow(row),
				row('reset', 'resetMapView', 'resetAtlasMap'),
				...markerRows(row, context.markersHidden, 'showMountainMarkers', 'hideMountainMarkers'),
				...(context.fullscreen ? [fullscreenRow(row, context.fullscreenActive)] : []),
				row('keys', 'keyboard', 'keyboardMap')
			],
			note: hidden ? notes.atlasMarkersHidden : undefined
		}
	};
}

// Each gesture is a camera binding this stage actually has: Cesium's defaults, plus a trackpad
// pinch, which browsers report as Ctrl and the wheel.
function globeGestureRows(
	row: Row,
	tab: 'mouse' | 'touch',
	context: GlobeContext
): readonly GuideRow[] {
	const openable = context.kind === 'atlas' && context.markersHidden !== true;
	const inspectable = context.kind === 'mountain' && context.inspect === true;

	if (tab === 'mouse') {
		return [
			row('move', 'move', 'dragGlobe'),
			row('scroll', 'zoom', 'scrollOrRightDrag'),
			row('tilt-rotate', 'tiltRotate', 'ctrlDrag'),
			...(openable ? [row('open', 'open', 'clickPointOrName')] : []),
			...(inspectable
				? [
						row('inspect', 'pointInfo', 'clickTerrainToInspect'),
						row('inspect', 'rightClick', 'rightClickActions')
					]
				: [])
		];
	}

	return [
		row('drag-one', 'move', 'dragOneFinger'),
		row('pinch', 'zoom', 'pinch'),
		row('drag-two', 'tilt', 'tiltFingers'),
		row('twist', 'turn', 'twistFingers'),
		...(openable ? [row('open', 'open', 'tapPointOrName')] : []),
		...(inspectable ? [row('inspect', 'pointInfo', 'tapTerrainToInspect')] : [])
	];
}

function globeControlRows(row: Row, context: GlobeContext): readonly GuideRow[] {
	const fullscreen = context.fullscreen ? [fullscreenRow(row, context.fullscreenActive)] : [];

	if (context.kind === 'mountain') {
		return [
			zoomRow(row),
			row('reset', 'resetView', 'startingView'),
			...(context.orbit
				? [row(context.orbiting === true ? 'pause' : 'orbit', 'orbit', 'circleSummit')]
				: []),
			...markerRows(row, context.markersHidden, 'showSummitMarker', 'hideSummitMarker'),
			...(context.inspect === true ? [row('inspect', 'pointInfo', 'inspectViewPlace')] : []),
			...fullscreen
		];
	}

	return [
		zoomRow(row),
		row('reset', 'resetView', 'atlasOverview'),
		...(context.rotation
			? [row(context.rotating === true ? 'pause' : 'rotation', 'rotation', 'pauseOrResumeTurn')]
			: []),
		...markerRows(row, context.markersHidden, 'showMountainMarkers', 'hideMountainMarkers'),
		...fullscreen
	];
}

export function navigationGuide(
	context: NavigationHelpContext,
	locale: Locale = DEFAULT_LOCALE
): Record<GuideTab, GuideContent> {
	const { actions, descriptions, notes } = GUIDE_COPY[locale];
	const row: Row = (icon, action, description) => ({
		icon,
		action: actions[action],
		description: descriptions[description]
	});

	if (context.kind === 'atlas-map') {
		return atlasMapGuide(row, notes, context);
	}
	if (context.kind === 'topo') {
		return {
			mouse: { rows: topoGestureRows(row, 'mouse', context) },
			touch: { rows: topoGestureRows(row, 'touch', context), note: notes.oneFinger },
			controls: {
				rows: topoControlRows(row, context),
				note: context.markersHidden === true ? notes.mapMarkersHidden : undefined
			}
		};
	}

	const gestureNote =
		context.kind === 'atlas' && context.markersHidden !== true
			? notes.overlappingPoints
			: undefined;
	const controlsNote =
		context.kind === 'atlas'
			? context.markersHidden === true
				? notes.atlasMarkersHidden
				: undefined
			: context.orbit
				? notes.movingStopsOrbit
				: undefined;

	return {
		mouse: { rows: globeGestureRows(row, 'mouse', context), note: gestureNote },
		touch: { rows: globeGestureRows(row, 'touch', context), note: gestureNote },
		controls: { rows: globeControlRows(row, context), note: controlsNote }
	};
}
