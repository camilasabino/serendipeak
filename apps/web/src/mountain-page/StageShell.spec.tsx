import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SceneStore } from '../stage/SceneStore';
import { StageShell } from './StageShell';

function render(store: SceneStore, label = 'Revealing the mountain...'): string {
	return renderToStaticMarkup(
		<StageShell store={store} label={label}>
			<p>scene</p>
		</StageShell>
	);
}

describe('StageShell', () => {
	it('shows the loader over the scene while the scene is loading', () => {
		const html = render(new SceneStore());

		expect(html).toContain('data-stage-loader');
	});

	it.each([
		['ready', { status: 'ready' } as const],
		['failed', { status: 'failed', failure: 'missing-token', message: 'No token.' } as const]
	])('removes the loader once the scene is %s', (_name, state) => {
		const store = new SceneStore();
		store.setState(state);

		const html = render(store);

		expect(html).not.toContain('data-stage-loader');
		expect(html).toContain('scene');
	});

	it('holds an edge control inside the stage, after the scene and kept out of its inert part', () => {
		const html = renderToStaticMarkup(
			<StageShell store={new SceneStore()} label="Loading" view="topo" edge={<button>Edge</button>}>
				<p>scene</p>
			</StageShell>
		);

		expect(html.indexOf('scene')).toBeLessThan(html.indexOf('Edge'));
		expect(html.indexOf('inert')).toBeLessThan(html.indexOf('Edge'));
		expect(html.slice(html.indexOf('Edge'))).not.toContain('inert');
	});

	it('draws no edge layer without an edge control', () => {
		expect(render(new SceneStore())).not.toContain('edge');
	});

	it('says what the stage is preparing', () => {
		expect(render(new SceneStore(), 'Preparing the atlas...')).toContain('Preparing the atlas...');
	});

	it('is a programmatic focus anchor that is never a tab stop', () => {
		const html = render(new SceneStore());

		expect(html).toMatch(/<div[^>]*tabindex="-1"[^>]*data-stage=""/);
	});

	it('lays the overlay first, outside the 3D stage it does not depend on', () => {
		const html = renderToStaticMarkup(
			<StageShell store={new SceneStore()} label="Revealing..." overlay={<p>switch</p>}>
				<p>scene</p>
			</StageShell>
		);

		expect(html.indexOf('switch')).toBeLessThan(html.indexOf('scene'));
		expect(html.indexOf('switch')).toBeLessThan(html.indexOf('role="status"'));
	});

	it('keeps the hidden 3D stage mounted, but unseen, unreachable and silent', () => {
		const html = renderToStaticMarkup(
			<StageShell store={new SceneStore()} label="Revealing..." overlay={<p>map</p>} view="topo">
				<p>scene</p>
			</StageShell>
		);

		expect(html).toContain('<p>scene</p>');
		expect(html).toMatch(
			/<div[^>]*inert=""[^>]*aria-hidden="true"[^>]*data-hidden=""[^>]*><p>scene/
		);
	});

	it('has one loader, over either view, that waits for the one the reader is on', () => {
		const show = (view: 'terrain' | 'topo', ready: boolean, mapPending: boolean) => {
			const store = new SceneStore();
			if (ready) store.setState({ status: 'ready' });

			return renderToStaticMarkup(
				<StageShell
					store={store}
					label="Preparing..."
					overlay={<p>map</p>}
					view={view}
					mapPending={mapPending}
				/>
			);
		};

		expect(show('terrain', false, false).match(/data-stage-loader/g)).toHaveLength(1);
		expect(show('terrain', true, true)).not.toContain('data-stage-loader');
		expect(show('topo', false, false)).not.toContain('data-stage-loader');
		const html = show('topo', false, true);
		expect(html.match(/data-stage-loader/g)).toHaveLength(1);
		expect(html.indexOf('<p>map</p>')).toBeLessThan(html.indexOf('data-stage-loader'));
	});

	it('shows the 3D stage untouched unless told otherwise', () => {
		const html = render(new SceneStore());

		expect(html).toMatch(/<div class="[^"]*terrain[^"]*"><p>scene/);
	});
});
