import type { SceneFailure } from './sceneState';

export const FAILURE_MESSAGES: Record<SceneFailure, string> = {
	'missing-token': "The 3D globe isn't available on this site.",
	'initialization-failed': 'The 3D globe could not be loaded.'
};

export const IMAGERY_DEGRADED_MESSAGE = 'Map imagery is temporarily unavailable.';

export const RETRY_LABEL = 'Try again';

export const DETAILS_AVAILABLE_MESSAGE = 'The mountain details are still available.';

export const RESET_VIEW_LABEL = 'Reset view';

export const PAUSE_ROTATION_LABEL = 'Pause globe rotation';
export const RESUME_ROTATION_LABEL = 'Rotate the globe';

export const START_MOUNTAIN_ORBIT_LABEL = 'Start mountain orbit';
export const PAUSE_MOUNTAIN_ORBIT_LABEL = 'Pause mountain orbit';
export const RESUME_MOUNTAIN_ORBIT_LABEL = 'Resume mountain orbit';

export const HIDE_MARKERS_LABEL = 'Hide mountain markers';
export const SHOW_MARKERS_LABEL = 'Show mountain markers';

export const ENTER_FULLSCREEN_LABEL = 'Enter fullscreen';
export const EXIT_FULLSCREEN_LABEL = 'Exit fullscreen';

export const ZOOM_IN_LABEL = 'Zoom in';
export const ZOOM_OUT_LABEL = 'Zoom out';
export const ZOOM_GROUP_LABEL = 'Zoom';

export const NAVIGATION_HELP_LABEL = 'How to navigate';
export const CLOSE_NAVIGATION_HELP_LABEL = 'Close navigation help';

export type GuideTab = 'mouse' | 'touch' | 'controls';

export const GUIDE_TAB_LABELS: Record<GuideTab, string> = {
	mouse: 'Mouse',
	touch: 'Touch',
	controls: 'Controls'
};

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

function fullscreenRow(active: boolean | undefined): GuideRow {
	return active === true
		? { icon: 'fullscreen-exit', action: 'Fullscreen', description: 'Leave fullscreen' }
		: { icon: 'fullscreen', action: 'Fullscreen', description: 'Fill the screen' };
}

function markersIcon(markersHidden: boolean): GuideIcon {
	return markersHidden ? 'markers-hidden' : 'markers';
}

const ZOOM_ROW: GuideRow = { icon: 'zoom', action: '+ and −', description: 'Zoom one step' };

// The map's own bindings: MapLibre's pan and zoom, with rotation and tilt switched off. Where the
// map sits in a page that scrolls, one finger scrolls the page, so two fingers always move the map.
function topoGestureRows(
	tab: 'mouse' | 'touch',
	openable: boolean,
	measurable: boolean,
	inspectable: boolean,
	oneFinger: boolean | undefined
): readonly GuideRow[] {
	if (tab === 'mouse') {
		return [
			{ icon: 'move', action: 'Move', description: 'Drag the map' },
			{ icon: 'scroll', action: 'Zoom', description: 'Scroll, or double-click' },
			...(openable
				? [{ icon: 'open' as const, action: 'Open', description: 'Click a nearby summit' }]
				: []),
			...(measurable
				? [
						{
							icon: 'measure' as const,
							action: 'Measure',
							description: 'With Measure distance on, click points to trace a path'
						}
					]
				: []),
			...(inspectable
				? [
						{
							icon: 'inspect' as const,
							action: 'Point info',
							description: 'With Point info on, click a point'
						},
						{
							icon: 'inspect' as const,
							action: 'Right-click',
							description: 'Point info here, or copy the coordinates under the pointer'
						}
					]
				: [])
		];
	}

	return [
		{ icon: 'drag-two', action: 'Move', description: 'Drag with two fingers' },
		{ icon: 'pinch', action: 'Zoom', description: 'Pinch, or double-tap' },
		...oneFingerRows(oneFinger),
		...(openable
			? [{ icon: 'open' as const, action: 'Open', description: 'Tap a nearby summit' }]
			: []),
		...(measurable
			? [
					{
						icon: 'measure' as const,
						action: 'Measure',
						description:
							'With Measure distance on, tap points to trace a path. Dragging, pinching or scrolling never places one'
					}
				]
			: []),
		...(inspectable
			? [
					{
						icon: 'inspect' as const,
						action: 'Point info',
						description:
							'With Point info on, tap a point. Dragging, pinching or scrolling never selects one'
					}
				]
			: [])
	];
}

const ONE_FINGER_ROWS: Record<'moving' | 'scrolling', GuideRow> = {
	moving: {
		icon: 'one-finger-scroll',
		action: 'One finger',
		description: 'Moves the map. “Scroll the page with one finger” gives it back to the page'
	},
	scrolling: {
		icon: 'one-finger-move',
		action: 'One finger',
		description:
			'Scrolls the page. “Move the map with one finger” lets it move the map; press the button again to scroll'
	}
};

function oneFingerRows(oneFinger: boolean | undefined): readonly GuideRow[] {
	return oneFinger === undefined ? [] : [ONE_FINGER_ROWS[oneFinger ? 'moving' : 'scrolling']];
}

const ONE_FINGER_NOTE = 'In fullscreen, or on a wider screen, one finger moves the map directly.';
const KEYBOARD_ROW: GuideRow = {
	icon: 'keys',
	action: 'Keyboard',
	description: 'Arrow keys move, + and − zoom, once the map has focus'
};

type AtlasMapContext = Extract<NavigationHelpContext, { kind: 'atlas-map' }>;

function atlasMapGuide(context: AtlasMapContext): Record<GuideTab, GuideContent> {
	const hidden = context.markersHidden === true;
	const openRows = (verb: 'Click' | 'Tap'): readonly GuideRow[] =>
		hidden
			? []
			: [
					{ icon: 'open', action: 'Open', description: `${verb} a point or name` },
					{ icon: 'open', action: 'Group', description: `${verb} a number to zoom in on it` }
				];
	const note = hidden ? undefined : 'Where points overlap, a short list opens.';

	return {
		mouse: {
			rows: [
				{ icon: 'move', action: 'Move', description: 'Drag the map' },
				{ icon: 'scroll', action: 'Zoom', description: 'Scroll, or double-click' },
				...openRows('Click')
			],
			note
		},
		touch: {
			rows: [
				{ icon: 'drag-two', action: 'Move', description: 'Drag with two fingers' },
				{ icon: 'pinch', action: 'Zoom', description: 'Pinch, or double-tap' },
				...oneFingerRows(context.oneFinger),
				...openRows('Tap')
			],
			note: ONE_FINGER_NOTE
		},
		controls: {
			rows: [
				ZOOM_ROW,
				{
					icon: 'reset',
					action: 'Reset the map view',
					description: 'The whole world, or the places you have narrowed the atlas to'
				},
				...(context.markersHidden === undefined
					? []
					: [
							{
								icon: markersIcon(context.markersHidden),
								action: 'Markers',
								description: context.markersHidden
									? 'Show the mountain markers'
									: 'Hide the mountain markers'
							}
						]),
				...(context.fullscreen ? [fullscreenRow(context.fullscreenActive)] : []),
				KEYBOARD_ROW
			],
			note: hidden
				? 'Markers are hidden. Every mountain is still in the list and in Search.'
				: undefined
		}
	};
}

// Each gesture is a camera binding this stage actually has: Cesium's defaults, plus a trackpad
// pinch, which browsers report as Ctrl and the wheel.
function gestureRows(
	tab: 'mouse' | 'touch',
	context: Exclude<NavigationHelpContext, AtlasMapContext>
): readonly GuideRow[] {
	if (context.kind === 'topo') {
		return topoGestureRows(
			tab,
			context.nearby && context.markersHidden !== true,
			context.measure === true,
			context.inspect === true,
			context.oneFinger
		);
	}
	const openable = context.kind === 'atlas' && context.markersHidden !== true;
	const inspectable = context.kind === 'mountain' && context.inspect === true;
	if (tab === 'mouse') {
		return [
			{ icon: 'move', action: 'Move', description: 'Drag the globe' },
			{ icon: 'scroll', action: 'Zoom', description: 'Scroll, or right-drag' },
			{ icon: 'tilt-rotate', action: 'Tilt & rotate', description: 'Ctrl + drag' },
			...(openable
				? [{ icon: 'open' as const, action: 'Open', description: 'Click a point or name' }]
				: []),
			...(inspectable
				? [
						{
							icon: 'inspect' as const,
							action: 'Point info',
							description: 'With Point info on, click the terrain'
						},
						{
							icon: 'inspect' as const,
							action: 'Right-click',
							description: 'Point info here, or copy the coordinates under the pointer'
						}
					]
				: [])
		];
	}

	return [
		{ icon: 'drag-one', action: 'Move', description: 'Drag with one finger' },
		{ icon: 'pinch', action: 'Zoom', description: 'Pinch' },
		{ icon: 'drag-two', action: 'Tilt', description: 'Drag two fingers up or down' },
		{ icon: 'twist', action: 'Turn', description: 'Twist two fingers' },
		...(openable
			? [{ icon: 'open' as const, action: 'Open', description: 'Tap a point or name' }]
			: []),
		...(inspectable
			? [
					{
						icon: 'inspect' as const,
						action: 'Point info',
						description:
							'With Point info on, tap the terrain. Dragging or pinching never selects a point'
					}
				]
			: [])
	];
}

function controlRows(
	context: Exclude<NavigationHelpContext, AtlasMapContext>
): readonly GuideRow[] {
	if (context.kind === 'topo') {
		return [
			ZOOM_ROW,
			{ icon: 'reset', action: 'Return to the summit', description: 'Back to the starting view' },
			...(context.surroundings === true
				? [
						{
							icon: 'surroundings' as const,
							action: 'View surroundings',
							description: 'Frame the summit with its nearest neighbours'
						}
					]
				: []),
			...(context.markersHidden === undefined
				? []
				: [
						{
							icon: markersIcon(context.markersHidden),
							action: 'Markers',
							description: context.markersHidden
								? 'Show the summit and nearby markers'
								: 'Hide the summit and nearby markers'
						}
					]),
			...(context.measure === true
				? [
						{
							icon: 'measure' as const,
							action: 'Measure distance',
							description:
								'Total distance along the points you place, in a straight line from one to the next. Use map center, or Enter on the map, takes its middle'
						}
					]
				: []),
			...(context.inspect === true
				? [
						{
							icon: 'inspect' as const,
							action: 'Point info',
							description:
								'Coordinates in WGS 84 and approximate terrain elevation of a point. Use map center, or Enter on the map, takes its middle'
						}
					]
				: []),
			...(context.fullscreen ? [fullscreenRow(context.fullscreenActive)] : []),
			KEYBOARD_ROW
		];
	}

	if (context.kind === 'mountain') {
		return [
			ZOOM_ROW,
			{ icon: 'reset', action: 'Reset view', description: 'Back to the starting view' },
			...(context.orbit
				? [
						{
							icon: context.orbiting === true ? ('pause' as const) : ('orbit' as const),
							action: '360° orbit',
							description: 'Circle the summit'
						}
					]
				: []),
			...(context.markersHidden === undefined
				? []
				: [
						{
							icon: markersIcon(context.markersHidden),
							action: 'Markers',
							description: context.markersHidden
								? 'Show the summit marker'
								: 'Hide the summit marker'
						}
					]),
			...(context.inspect === true
				? [
						{
							icon: 'inspect' as const,
							action: 'Point info',
							description:
								'Coordinates in WGS 84 and approximate terrain elevation of a point. Use map center takes the middle of the view'
						}
					]
				: []),
			...(context.fullscreen ? [fullscreenRow(context.fullscreenActive)] : [])
		];
	}

	return [
		ZOOM_ROW,
		{ icon: 'reset', action: 'Reset view', description: 'Back to the Atlas overview' },
		...(context.rotation
			? [
					{
						icon: context.rotating === true ? ('pause' as const) : ('rotation' as const),
						action: 'Rotation',
						description: 'Pause or resume the turn'
					}
				]
			: []),
		...(context.markersHidden === undefined
			? []
			: [
					{
						icon: markersIcon(context.markersHidden),
						action: 'Markers',
						description: context.markersHidden
							? 'Show the mountain markers'
							: 'Hide the mountain markers'
					}
				]),
		...(context.fullscreen ? [fullscreenRow(context.fullscreenActive)] : [])
	];
}

export function navigationGuide(context: NavigationHelpContext): Record<GuideTab, GuideContent> {
	if (context.kind === 'atlas-map') {
		return atlasMapGuide(context);
	}
	if (context.kind === 'topo') {
		return {
			mouse: { rows: gestureRows('mouse', context) },
			touch: {
				rows: gestureRows('touch', context),
				note: ONE_FINGER_NOTE
			},
			controls: {
				rows: controlRows(context),
				note:
					context.markersHidden === true
						? 'Markers are hidden. The map keeps its own names and trails.'
						: undefined
			}
		};
	}

	const gestureNote =
		context.kind === 'atlas' && context.markersHidden !== true
			? 'Where points overlap, a short list opens.'
			: undefined;
	const controlsNote =
		context.kind === 'atlas'
			? context.markersHidden === true
				? 'Markers are hidden. Every mountain is still in the list and in Search.'
				: undefined
			: context.orbit
				? 'Moving the map yourself stops the orbit.'
				: undefined;

	return {
		mouse: { rows: gestureRows('mouse', context), note: gestureNote },
		touch: { rows: gestureRows('touch', context), note: gestureNote },
		controls: { rows: controlRows(context), note: controlsNote }
	};
}

// Each tooltip says what pressing the button does now, so it follows the state the label follows.
export const TOOLTIP_UNAVAILABLE = 'Available once the view settles';
export const ZOOM_IN_TOOLTIP = 'Zoom in — Move closer';
export const ZOOM_OUT_TOOLTIP = 'Zoom out — Move farther away';
export const RESET_VIEW_TOOLTIP = 'Reset to the original view';
export const NAVIGATION_HELP_TOOLTIP = 'View navigation instructions';
export const PAUSE_ROTATION_TOOLTIP = 'Pause globe rotation';
export const RESUME_ROTATION_TOOLTIP = 'Resume globe rotation';
export const START_MOUNTAIN_ORBIT_TOOLTIP = 'Start 360° orbit';
export const PAUSE_MOUNTAIN_ORBIT_TOOLTIP = 'Pause 360° orbit';
export const RESUME_MOUNTAIN_ORBIT_TOOLTIP = 'Resume 360° orbit';
export const HIDE_MARKERS_TOOLTIP = 'Hide mountain markers';
export const SHOW_MARKERS_TOOLTIP = 'Show mountain markers';
export const ENTER_FULLSCREEN_TOOLTIP = 'Enter fullscreen';
export const EXIT_FULLSCREEN_TOOLTIP = 'Exit fullscreen';
