import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { InspectControl } from '../../inspection/InspectControl';
import { MeasureControl } from '../../topo/MeasureControl';
import { OneFingerControl } from '../../topo/OneFingerControl';
import {
	navigationGuide,
	type GuideIcon as GuideIconName,
	type GuideTab,
	type NavigationHelpContext
} from '../navigationGuide';
import { RESET_GLYPH, SURROUNDINGS_GLYPH, ZOOM_IN_GLYPH, ZOOM_OUT_GLYPH } from './controlGlyphs';
import { FullscreenControl } from './FullscreenControl';
import { GuideIcon } from './GuideIcon';
import { MarkerVisibilityControl } from './MarkerVisibilityControl';
import { MountainOrbitControl } from './MountainOrbitControl';
import { ResetControl } from './ResetControl';
import { RotationControl } from './RotationControl';
import { ZoomControls } from './ZoomControls';

const noop = () => {};

/** The geometry inside the first svg of some markup, which is all a glyph is. */
function glyphOf(markup: string): string {
	const match = /<svg[^>]*>(.*?)<\/svg>/s.exec(markup);
	if (!match) throw new Error('No svg in the markup');

	return match[1]!;
}

const guideGlyph = (icon: GuideIconName) =>
	glyphOf(renderToStaticMarkup(<GuideIcon name={icon} />));
const toolbarGlyph = (button: React.ReactElement) => glyphOf(renderToStaticMarkup(button));

function rowIcon(
	context: NavigationHelpContext,
	tab: GuideTab,
	action: string
): GuideIconName | undefined {
	return navigationGuide(context)[tab].rows.find((row) => row.action === action)?.icon;
}

function expectGuideToShow(
	context: NavigationHelpContext,
	tab: GuideTab,
	action: string,
	toolbar: string
) {
	const icon = rowIcon(context, tab, action);
	expect(icon, `${action} row on ${context.kind}`).toBeDefined();
	expect(guideGlyph(icon!)).toBe(toolbar);
}

const ATLAS: NavigationHelpContext = { kind: 'atlas', rotation: true, fullscreen: true };
const MOUNTAIN: NavigationHelpContext = { kind: 'mountain', orbit: true, fullscreen: true };
const TOPO: NavigationHelpContext = {
	kind: 'topo',
	nearby: true,
	surroundings: true,
	measure: true,
	inspect: true,
	oneFinger: false,
	fullscreen: true
};
const CONTEXTS = [ATLAS, MOUNTAIN, TOPO];

describe('navigation guide icons match the toolbar', () => {
	it('draws Markers as the button does, struck through while the markers are hidden', () => {
		for (const base of CONTEXTS) {
			for (const markersHidden of [false, true]) {
				expectGuideToShow(
					{ ...base, markersHidden },
					'controls',
					'Markers',
					toolbarGlyph(<MarkerVisibilityControl shown={!markersHidden} onToggle={noop} />)
				);
			}
		}
		expect(guideGlyph('markers-hidden')).toContain('M4 4l16 16');
		expect(guideGlyph('markers')).not.toContain('M4 4l16 16');
	});

	it('draws Fullscreen as the button does in each of its two states', () => {
		for (const base of CONTEXTS) {
			for (const active of [false, true]) {
				expectGuideToShow(
					{ ...base, fullscreenActive: active },
					'controls',
					'Fullscreen',
					toolbarGlyph(<FullscreenControl active={active} onToggle={noop} />)
				);
			}
		}
		expect(guideGlyph('fullscreen')).not.toBe(guideGlyph('fullscreen-exit'));
	});

	it('draws the atlas Rotation as the button does: a pause while turning, the arrow otherwise', () => {
		for (const rotating of [false, true]) {
			expectGuideToShow(
				{ ...ATLAS, rotating },
				'controls',
				'Rotation',
				toolbarGlyph(<RotationControl rotating={rotating} onToggle={noop} />)
			);
		}
		expect(rowIcon({ ...ATLAS, rotating: true }, 'controls', 'Rotation')).toBe('pause');
		expect(rowIcon(ATLAS, 'controls', 'Rotation')).toBe('rotation');
	});

	it('draws the mountain orbit as the button does: a pause only while orbiting', () => {
		const states = ['unavailable', 'idle', 'orbiting', 'paused'] as const;
		for (const state of states) {
			expectGuideToShow(
				{ ...MOUNTAIN, orbiting: state === 'orbiting' },
				'controls',
				'360° orbit',
				toolbarGlyph(<MountainOrbitControl state={state} onToggle={noop} />)
			);
		}
	});

	it('draws the topographic One finger as the button does in each state', () => {
		for (const active of [false, true]) {
			expectGuideToShow(
				{ ...TOPO, oneFinger: active },
				'touch',
				'One finger',
				toolbarGlyph(<OneFingerControl active={active} onToggle={noop} />)
			);
		}
		expect(rowIcon({ ...TOPO, oneFinger: true }, 'touch', 'One finger')).toBe('one-finger-scroll');
		expect(rowIcon(TOPO, 'touch', 'One finger')).toBe('one-finger-move');
	});

	it('draws Measure distance and Point info as their buttons do, in both tabs of the map', () => {
		const measure = toolbarGlyph(<MeasureControl active={false} onToggle={noop} />);
		const inspect = toolbarGlyph(<InspectControl active={false} onToggle={noop} />);

		expectGuideToShow(TOPO, 'controls', 'Measure distance', measure);
		expectGuideToShow(TOPO, 'mouse', 'Measure', measure);
		expectGuideToShow(TOPO, 'touch', 'Measure', measure);
		expectGuideToShow(TOPO, 'controls', 'Point info', inspect);
		expectGuideToShow(TOPO, 'mouse', 'Point info', inspect);
		expectGuideToShow(TOPO, 'touch', 'Point info', inspect);
	});

	it('keeps no pointer arrow for Point info', () => {
		const pointer = 'M5 3.5l14 6.5-6 2.2-2.2 6.3z';
		const icons = [
			...navigationGuide(TOPO).controls.rows,
			...navigationGuide(TOPO).mouse.rows,
			...navigationGuide(TOPO).touch.rows
		].map((row) => row.icon);

		for (const icon of icons) {
			expect(guideGlyph(icon)).not.toContain(pointer);
		}
		expect(guideGlyph('inspect')).toContain('M12 11v5.5M12 7.8v.01');
	});

	it('draws Reset, Zoom and View surroundings from the toolbar definitions', () => {
		const reset = toolbarGlyph(<ResetControl enabled onReset={noop} />);
		const zoom = renderToStaticMarkup(<ZoomControls enabled onZoom={noop} />);
		const [zoomIn, zoomOut] = [...zoom.matchAll(/<svg[^>]*>(.*?)<\/svg>/gs)].map(
			(match) => match[1]
		);

		for (const context of CONTEXTS) {
			expectGuideToShow(
				context,
				'controls',
				context.kind === 'topo' ? 'Return to the summit' : 'Reset view',
				reset
			);
			expectGuideToShow(context, 'controls', '+ and −', zoomIn!);
		}
		expect(zoomOut).toBe(glyphOf(renderToStaticMarkup(<svg>{ZOOM_OUT_GLYPH}</svg>)));
		expect(zoomIn).toBe(glyphOf(renderToStaticMarkup(<svg>{ZOOM_IN_GLYPH}</svg>)));
		expect(reset).toBe(glyphOf(renderToStaticMarkup(<svg>{RESET_GLYPH}</svg>)));
		expectGuideToShow(
			TOPO,
			'controls',
			'View surroundings',
			glyphOf(renderToStaticMarkup(<svg>{SURROUNDINGS_GLYPH}</svg>))
		);
	});
});

describe('navigation guide shows only the controls the stage offers', () => {
	const actions = (context: NavigationHelpContext, tab: GuideTab) =>
		navigationGuide(context)[tab].rows.map((row) => row.action);

	it('lists One finger only while the map offers that button', () => {
		expect(actions({ ...TOPO, oneFinger: undefined }, 'touch')).not.toContain('One finger');
		expect(actions({ ...TOPO, oneFinger: false }, 'touch')).toContain('One finger');
		expect(actions({ ...TOPO, oneFinger: true }, 'touch')).toContain('One finger');
	});

	it('words the One finger row for the state the button is in', () => {
		const description = (oneFinger: boolean) =>
			navigationGuide({ ...TOPO, oneFinger }).touch.rows.find((row) => row.action === 'One finger')!
				.description;

		expect(description(false)).toMatch(/^Scrolls the page.*Move the map with one finger/);
		expect(description(true)).toMatch(/^Moves the map.*Scroll the page with one finger/);
	});

	it('words Fullscreen for entering and for leaving', () => {
		const description = (fullscreenActive: boolean) =>
			navigationGuide({ ...MOUNTAIN, fullscreenActive }).controls.rows.find(
				(row) => row.action === 'Fullscreen'
			)!.description;

		expect(description(false)).toBe('Fill the screen');
		expect(description(true)).toBe('Leave fullscreen');
	});

	it('drops the controls a stage lacks', () => {
		expect(actions({ ...ATLAS, rotation: false }, 'controls')).not.toContain('Rotation');
		expect(actions({ ...MOUNTAIN, orbit: false }, 'controls')).not.toContain('360° orbit');
		expect(actions({ ...TOPO, surroundings: false }, 'controls')).not.toContain(
			'View surroundings'
		);
		expect(actions({ ...TOPO, measure: false }, 'controls')).not.toContain('Measure distance');
		expect(actions({ ...TOPO, inspect: false }, 'controls')).not.toContain('Point info');
		expect(actions({ ...TOPO, fullscreen: false }, 'controls')).not.toContain('Fullscreen');
		expect(actions({ ...ATLAS, markersHidden: undefined }, 'controls')).not.toContain('Markers');
	});

	it('describes Measure distance as a path of points, not a pair', () => {
		const { controls, mouse, touch } = navigationGuide(TOPO);
		const text = (rows: typeof controls.rows, action: string) =>
			rows.find((row) => row.action === action)!.description;

		expect(text(controls.rows, 'Measure distance')).toMatch(/^Total distance along the points/);
		expect(text(mouse.rows, 'Measure')).toBe(
			'With Measure distance on, click points to trace a path'
		);
		expect(text(touch.rows, 'Measure')).toMatch(/^With Measure distance on, tap points/);
		expect(JSON.stringify(navigationGuide(TOPO))).not.toMatch(/two points/i);
	});
});

describe('the atlas map’s guide', () => {
	const context: NavigationHelpContext = { kind: 'atlas-map', fullscreen: true };
	const actions = (guide: ReturnType<typeof navigationGuide>) =>
		[...guide.mouse.rows, ...guide.touch.rows, ...guide.controls.rows].map((row) => row.action);

	it('describes a flat map and its clusters, with none of the globe’s or a mountain’s controls', () => {
		const guide = navigationGuide({ ...context, markersHidden: false });

		expect(actions(guide)).toEqual(expect.arrayContaining(['Move', 'Open', 'Group']));
		expect(JSON.stringify(guide)).not.toMatch(
			/globe|tilt|rotat|summit|surroundings|measure|point info|right-click/i
		);
	});

	it('offers nothing to open while the markers are hidden, and says where the mountains are', () => {
		const guide = navigationGuide({ ...context, markersHidden: true });

		expect(actions(guide)).not.toContain('Open');
		expect(actions(guide)).not.toContain('Group');
		expect(guide.controls.note).toMatch(/still in the list/);
	});

	it('explains the one-finger button only where the map offers it', () => {
		expect(actions(navigationGuide(context))).not.toContain('One finger');
		expect(actions(navigationGuide({ ...context, oneFinger: false }))).toContain('One finger');
	});
});
