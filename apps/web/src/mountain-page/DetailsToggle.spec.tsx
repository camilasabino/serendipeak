import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DetailsToggle } from './DetailsToggle';
import { DETAILS_PANEL_ID, type DetailsContext } from './detailsCopy';

// One test calls the component as a plain function, where React has no context to read.
vi.mock('../i18n/LocaleContext', () => ({ useLocale: () => 'en' }));

const render = (collapsed: boolean, context: DetailsContext = 'mountain') =>
	renderToStaticMarkup(
		<DetailsToggle context={context} collapsed={collapsed} onToggle={() => {}} />
	);

describe('DetailsToggle', () => {
	it('is a native button that owns the sheet and says whether it is open', () => {
		const open = render(false);
		const closed = render(true);

		expect(open).toMatch(/<button[^>]*type="button"/);
		expect(open).toContain(`aria-controls="${DETAILS_PANEL_ID}"`);
		expect(open).toContain('aria-expanded="true"');
		expect(closed).toContain(`aria-controls="${DETAILS_PANEL_ID}"`);
		expect(closed).toContain('aria-expanded="false"');
		for (const html of [open, closed]) {
			expect(html).not.toContain('aria-pressed');
			expect(html).not.toContain('role=');
		}
	});

	it('keeps one accessible name and puts the action in the tooltip only', () => {
		const open = render(false);
		const closed = render(true);

		expect(open).toContain('Mountain details</span>');
		expect(closed).toContain('Mountain details</span>');
		expect(open).toContain('>Hide mountain details</span>');
		expect(closed).toContain('>Show mountain details</span>');
		expect(open).toMatch(/<span[^>]*aria-hidden="true"[^>]*>Hide mountain details<\/span>/);
		expect(open).not.toMatch(/<button[^>]*>[^]*Hide mountain details[^]*<\/button>/);
	});

	it('names the atlas panel for the atlas, in its own words', () => {
		expect(render(false, 'atlas')).toContain('Atlas panel</span>');
		expect(render(false, 'atlas')).toContain('>Hide Atlas panel</span>');
		expect(render(true, 'atlas')).toContain('>Show Atlas panel</span>');
		expect(render(false, 'atlas')).not.toContain('ountain');
	});

	it('points the chevron toward where the sheet goes, and hides it from assistive technology', () => {
		const icon = (collapsed: boolean) => render(collapsed).match(/<path d="([^"]+)"/)?.[1];

		expect(icon(false)).toBeDefined();
		expect(icon(false)).not.toBe(icon(true));
		expect(render(false)).toMatch(/<span[^>]*aria-hidden="true"[^>]*><svg/);
	});

	it('is an obstacle the stage keeps its marks clear of', () => {
		expect(render(false)).toContain('data-stage-obstacle=""');
	});

	it('runs the toggle command once per activation', () => {
		const onToggle = vi.fn();
		const dock = DetailsToggle({ context: 'mountain', collapsed: false, onToggle });
		const [first] = (dock as unknown as { props: { children: unknown[] } }).props.children;
		const tooltip = (first as { props: { children: { props: { onClick: () => void } } } }).props;
		tooltip.children.props.onClick();

		expect(onToggle).toHaveBeenCalledTimes(1);
	});

	const widening = (expanded: boolean, collapsed = false) =>
		renderToStaticMarkup(
			<DetailsToggle
				context="mountain"
				collapsed={collapsed}
				onToggle={() => {}}
				expanded={expanded}
				onWidthToggle={() => {}}
			/>
		);

	it('offers to widen an open sheet and then to restore it, under one name', () => {
		expect(widening(false)).toContain('aria-pressed="false"');
		expect(widening(false)).toContain('>Widen the panel</span>');
		expect(widening(true)).toContain('aria-pressed="true"');
		expect(widening(true)).toContain('>Restore the panel width</span>');
		for (const html of [widening(false), widening(true)]) {
			expect(html).toContain('Wide panel</span>');
		}
	});

	it('offers no width for a closed sheet, or for one that has a single width', () => {
		expect(widening(false, true)).not.toContain('Wide panel');
		expect(render(false, 'atlas')).not.toContain('aria-pressed');
	});
});
