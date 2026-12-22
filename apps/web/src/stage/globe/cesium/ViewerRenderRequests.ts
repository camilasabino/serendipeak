type Remove = () => void;

interface ChangeEvent {
	addEventListener(listener: () => void): Remove;
}

interface WatchedEntities {
	readonly collectionChanged: ChangeEvent;
}

interface WatchedDataSource {
	readonly entities: WatchedEntities;
}

interface DataSourceEvent {
	addEventListener(listener: (collection: unknown, dataSource: WatchedDataSource) => void): Remove;
}

/** The parts of a Viewer this watches. */
export interface RenderedViewer {
	readonly entities: WatchedEntities;
	readonly dataSources: {
		readonly length: number;
		get(index: number): WatchedDataSource;
		readonly dataSourceAdded: DataSourceEvent;
		readonly dataSourceRemoved: DataSourceEvent;
	};
	readonly scene: { requestRender(): void };
	isDestroyed(): boolean;
}

export interface VisibilityHost {
	readonly visibilityState: DocumentVisibilityState;
	addEventListener(type: 'visibilitychange', listener: () => void): void;
	removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

/**
 * Asks an on-demand Viewer for the frames Cesium does not ask for by itself.
 *
 * An entity added, changed, shown, hidden or removed, in the Viewer's own collection or in any data
 * source, and a data source that comes or goes: every marker, pill, label and mark the stage draws
 * is an entity, and Cesium would draw such a change only once something else asked for a frame.
 * The frame asked for is drawn after the Viewer has carried the change to its primitives.
 *
 * The page coming back into view: a browser may drop a hidden page's canvas, and a still scene
 * would not draw it again.
 *
 * Requests made within one frame are one frame.
 */
export class ViewerRenderRequests {
	private readonly watched = new Map<WatchedDataSource, Remove>();
	private readonly removers: Remove[];
	private readonly onVisibility = () => {
		if (this.host.visibilityState === 'visible') {
			this.request();
		}
	};
	private released = false;

	constructor(
		private readonly viewer: RenderedViewer,
		private readonly host: VisibilityHost = document
	) {
		const request = () => this.request();
		const { entities, dataSources } = viewer;
		this.removers = [
			entities.collectionChanged.addEventListener(request),
			dataSources.dataSourceAdded.addEventListener((_collection, dataSource) => {
				this.watch(dataSource);
				this.request();
			}),
			dataSources.dataSourceRemoved.addEventListener((_collection, dataSource) => {
				this.unwatch(dataSource);
				this.request();
			})
		];
		for (let index = 0; index < dataSources.length; index += 1) {
			this.watch(dataSources.get(index));
		}
		host.addEventListener('visibilitychange', this.onVisibility);
	}

	/** Idempotent. Leaves no listener on the Viewer, its data sources or the page. */
	release(): void {
		if (this.released) {
			return;
		}
		this.released = true;
		this.host.removeEventListener('visibilitychange', this.onVisibility);
		for (const remove of this.removers.splice(0)) {
			remove();
		}
		for (const remove of this.watched.values()) {
			remove();
		}
		this.watched.clear();
	}

	private watch(dataSource: WatchedDataSource): void {
		if (this.watched.has(dataSource)) {
			return;
		}
		this.watched.set(
			dataSource,
			dataSource.entities.collectionChanged.addEventListener(() => this.request())
		);
	}

	private unwatch(dataSource: WatchedDataSource): void {
		this.watched.get(dataSource)?.();
		this.watched.delete(dataSource);
	}

	private request(): void {
		if (!this.released && !this.viewer.isDestroyed()) {
			this.viewer.scene.requestRender();
		}
	}
}
