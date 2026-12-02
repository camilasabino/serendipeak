/**
 * The one mountain the atlas list points at, for whichever map surface is drawn to read. A plain
 * store, so a hover reaches the map without rendering the page again.
 */
export class MarkerEmphasis {
	private slug: string | undefined;
	private readonly listeners = new Set<(slug: string | undefined) => void>();

	set(slug: string | undefined): void {
		if (slug === this.slug) {
			return;
		}
		this.slug = slug;
		for (const listener of [...this.listeners]) {
			listener(slug);
		}
	}

	/** Hears the current mountain at once, then each change; the returned function stops it. */
	subscribe(listener: (slug: string | undefined) => void): () => void {
		this.listeners.add(listener);
		listener(this.slug);

		return () => {
			this.listeners.delete(listener);
		};
	}
}
