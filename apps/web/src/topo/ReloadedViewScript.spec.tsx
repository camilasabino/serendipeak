import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ReloadedViewScript } from './ReloadedViewScript';
import { RELOADED_VIEW_SCRIPT } from './stageMode';

describe('ReloadedViewScript', () => {
	it('is part of the server’s markup, as it is written', () => {
		expect(renderToStaticMarkup(<ReloadedViewScript />)).toBe(
			`<script>${RELOADED_VIEW_SCRIPT}</script>`
		);
	});
});
