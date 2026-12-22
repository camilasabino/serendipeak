import { describe, expect, it } from 'vitest';
import {
	ViewerRenderRequests,
	type RenderedViewer,
	type VisibilityHost
} from './ViewerRenderRequests';

// Cesium's Event: adding returns the remover.
class FakeEvent<Args extends unknown[] = []> {
	readonly listeners = new Set<(...args: Args) => void>();

	addEventListener(listener: (...args: Args) => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	raise(...args: Args): void {
		for (const listener of [...this.listeners]) {
			listener(...args);
		}
	}
}

class FakeDataSource {
	readonly entities = { collectionChanged: new FakeEvent() };
}

class FakeHost implements VisibilityHost {
	visibilityState: DocumentVisibilityState = 'visible';
	readonly listeners = new Set<() => void>();

	addEventListener(_type: 'visibilitychange', listener: () => void): void {
		this.listeners.add(listener);
	}

	removeEventListener(_type: 'visibilitychange', listener: () => void): void {
		this.listeners.delete(listener);
	}

	change(state: DocumentVisibilityState): void {
		this.visibilityState = state;
		for (const listener of [...this.listeners]) {
			listener();
		}
	}
}

function setup(existing: FakeDataSource[] = []) {
	let requests = 0;
	let destroyed = false;
	const sources = [...existing];
	const added = new FakeEvent<[unknown, FakeDataSource]>();
	const removed = new FakeEvent<[unknown, FakeDataSource]>();
	const entities = { collectionChanged: new FakeEvent() };
	const viewer = {
		entities,
		dataSources: {
			get length() {
				return sources.length;
			},
			get: (index: number) => sources[index]!,
			dataSourceAdded: added,
			dataSourceRemoved: removed
		},
		scene: {
			requestRender: () => {
				requests += 1;
			}
		},
		isDestroyed: () => destroyed
	};
	const host = new FakeHost();
	const requestsMade = new ViewerRenderRequests(viewer as unknown as RenderedViewer, host);

	return {
		requestsMade,
		entities,
		host,
		add(source: FakeDataSource) {
			sources.push(source);
			added.raise(viewer.dataSources, source);
		},
		remove(source: FakeDataSource) {
			sources.splice(sources.indexOf(source), 1);
			removed.raise(viewer.dataSources, source);
		},
		destroy() {
			destroyed = true;
		},
		listening() {
			return (
				entities.collectionChanged.listeners.size +
				added.listeners.size +
				removed.listeners.size +
				host.listeners.size
			);
		},
		get requests() {
			return requests;
		}
	};
}

describe('ViewerRenderRequests', () => {
	it('asks for no frame while nothing changes', () => {
		const context = setup([new FakeDataSource()]);

		expect(context.requests).toBe(0);
	});

	it("asks for a frame when the Viewer's own entities change", () => {
		const context = setup();

		context.entities.collectionChanged.raise();

		expect(context.requests).toBe(1);
	});

	it('asks for a frame when the entities of a data source that was already there change', () => {
		const source = new FakeDataSource();
		const context = setup([source]);

		source.entities.collectionChanged.raise();

		expect(context.requests).toBe(1);
	});

	it('asks for a frame when a data source comes, and for each change to its entities', () => {
		const context = setup();
		const source = new FakeDataSource();

		context.add(source);
		source.entities.collectionChanged.raise();

		expect(context.requests).toBe(2);
	});

	it('asks for a frame when a data source goes, and stops hearing its entities', () => {
		const source = new FakeDataSource();
		const context = setup([source]);

		context.remove(source);
		source.entities.collectionChanged.raise();

		expect(context.requests).toBe(1);
		expect(source.entities.collectionChanged.listeners.size).toBe(0);
	});

	it('hears a data source added twice only once', () => {
		const source = new FakeDataSource();
		const context = setup([source]);

		context.add(source);
		source.entities.collectionChanged.raise();

		expect(source.entities.collectionChanged.listeners.size).toBe(1);
		expect(context.requests).toBe(2);
	});

	it('asks for a frame when the page shows again, not when it hides', () => {
		const context = setup();

		context.host.change('hidden');
		expect(context.requests).toBe(0);

		context.host.change('visible');
		expect(context.requests).toBe(1);
	});

	it('asks a destroyed Viewer for nothing', () => {
		const context = setup();
		context.destroy();

		context.entities.collectionChanged.raise();
		context.host.change('visible');

		expect(context.requests).toBe(0);
	});

	it('leaves no listener behind and asks for nothing once released, however often', () => {
		const source = new FakeDataSource();
		const context = setup([source]);

		context.requestsMade.release();
		context.requestsMade.release();
		context.entities.collectionChanged.raise();
		source.entities.collectionChanged.raise();

		expect(context.listening()).toBe(0);
		expect(source.entities.collectionChanged.listeners.size).toBe(0);
		expect(context.requests).toBe(0);
	});
});
