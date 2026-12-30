import Head from 'next/head';
import { useState, type ReactNode } from 'react';
import { pageLanguages } from '../i18n/languageProps';
import { useLocale } from '../i18n/LocaleContext';
import { SiteShell } from '../shell/SiteShell';
import { mountainOf, nearbyOf, pageModelOf } from './pageModel';
import { changeDetails } from './panelWidthChange';
import { StageLayout } from './StageLayout';

interface AppFrameProps {
	pageProps: object;
	year: number;
	pathname?: string;
	children: ReactNode;
}

export function AppFrame({ pageProps, year, pathname, children }: AppFrameProps) {
	const model = pageModelOf(pageProps);
	const languages = pageLanguages(pageProps, useLocale());
	const stageModel = model?.kind === 'error' ? undefined : model;
	// Kept here, above the shell and the stage, because both lay themselves out by it. Closing a
	// sheet is a way to look at the stage for now, never a reason to hide what a newly opened page
	// is about: each sheet is open on arrival, a different mountain's and the atlas's alike, and
	// the choice lasts only while the reader stays on that page. What does not change the
	// destination, such as the stage's view, fullscreen, units or resizing, never touches it.
	const [mountainClosed, setMountainClosed] = useState(false);
	const [atlasClosed, setAtlasClosed] = useState(false);
	// A width to read at, kept while the sheet is closed; each new page starts at the usual one.
	const [mountainWide, setMountainWide] = useState(false);
	const onAtlas = stageModel?.kind === 'atlas';
	const destination =
		stageModel === undefined ? null : onAtlas ? 'atlas' : `mountain:${mountainOf(stageModel).slug}`;
	const [arrivedAt, setArrivedAt] = useState(destination);
	// Adjusted while rendering, not in an effect, so the new page never paints with the old choice.
	if (destination !== arrivedAt) {
		setArrivedAt(destination);
		setMountainClosed(false);
		setAtlasClosed(false);
		setMountainWide(false);
	}
	const toggleMountain = () => changeDetails(() => setMountainClosed((closed) => !closed));
	const toggleAtlas = () => setAtlasClosed((closed) => !closed);
	const toggleMountainWidth = () => changeDetails(() => setMountainWide((wide) => !wide));
	const detailsClosed = onAtlas ? atlasClosed : mountainClosed;

	return (
		<SiteShell
			layout={stageModel ? 'split' : 'plain'}
			year={year}
			pathname={pathname}
			languages={languages?.choices}
			detailsCollapsed={stageModel !== undefined && detailsClosed}
			detailsExpanded={stageModel !== undefined && !onAtlas && mountainWide}
		>
			{languages?.indexable === false && (
				<Head>
					<meta key="robots" name="robots" content="noindex, nofollow" />
				</Head>
			)}
			{stageModel ? (
				<StageLayout
					model={stageModel}
					nearby={nearbyOf(pageProps)}
					detailsCollapsed={detailsClosed}
					onDetailsToggle={onAtlas ? toggleAtlas : toggleMountain}
					detailsExpanded={mountainWide}
					onDetailsWidthToggle={onAtlas ? undefined : toggleMountainWidth}
				>
					{children}
				</StageLayout>
			) : (
				children
			)}
		</SiteShell>
	);
}
