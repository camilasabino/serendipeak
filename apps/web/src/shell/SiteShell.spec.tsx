import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TestExperience } from '../test/TestExperience';
import { SiteShell } from './SiteShell';

function render(layout: 'split' | 'plain', detailsCollapsed?: boolean): string {
	return renderToStaticMarkup(
		<TestExperience>
			<SiteShell layout={layout} year={2031} detailsCollapsed={detailsCollapsed}>
				<main />
			</SiteShell>
		</TestExperience>
	);
}

describe('SiteShell details column', () => {
	it('keeps the column unless the sheet was closed', () => {
		expect(render('split')).not.toContain('data-details');
		expect(render('split', false)).not.toContain('data-details');
	});

	it('gives the column to the stage when a split layout is closed', () => {
		expect(render('split', true)).toContain('data-details="collapsed"');
	});

	it('has no column to close on a plain page', () => {
		expect(render('plain', true)).not.toContain('data-details');
	});
});
