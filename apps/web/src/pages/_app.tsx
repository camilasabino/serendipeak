import '@fontsource-variable/archivo/wdth.css';
import '@fontsource/instrument-sans/400.css';
import '@fontsource/instrument-sans/500.css';
import '@fontsource/marcellus/400.css';
import '@fontsource/spectral/400.css';
import type { AppProps } from 'next/app';
import Router from 'next/router';
import { useEffect, useState } from 'react';
import { createBrowserMountainApi } from '../api/browserMountainApi';
import { MountainApiProvider } from '../api/MountainApiContext';
import { AtlasReturn } from '../atlas/AtlasReturn';
import { AtlasReturnProvider } from '../atlas/AtlasReturnContext';
import { LocaleProvider } from '../i18n/LocaleContext';
import { LOCALES, localeOf, type Locale } from '../i18n/locales';
import { ImagePreloaderProvider } from '../media/ImagePreloaderContext';
import { ImagePreloader } from '../media/preload';
import { MountainIndexProvider } from '../mountain-index/MountainIndexContext';
import { MountainIndexStore } from '../mountain-index/MountainIndexStore';
import { AppFrame } from '../mountain-page/AppFrame';
import { browserPreferenceStorage } from '../preferenceStorage';
import '../shell/fontFallbacks.css';
import '../shell/tokens.css';
import { TransitionCoordinator } from '../stage/TransitionCoordinator';
import { TransitionCoordinatorProvider } from '../stage/TransitionCoordinatorContext';
import { UnitPreferenceProvider } from '../units/UnitPreferenceContext';
import { UnitPreferenceStore } from '../units/UnitPreferenceStore';

// Composition root: each of these lives as long as the app, across every client navigation.
export default function App({ Component, pageProps, router }: AppProps) {
	const [api] = useState(createBrowserMountainApi);
	const [preloader] = useState(() => new ImagePreloader());
	const [coordinator] = useState(() => new TransitionCoordinator());
	const [mountainIndexes] = useState(
		() =>
			Object.fromEntries(
				LOCALES.map((locale) => [locale, new MountainIndexStore({ api, locale })])
			) as Record<Locale, MountainIndexStore>
	);
	const locale = localeOf(router.locale);
	const [atlasReturn] = useState(() => new AtlasReturn());
	const [unitPreference] = useState(() => new UnitPreferenceStore(browserPreferenceStorage()));

	// It owns the router's pop hook, so it must listen from the first navigation on.
	useEffect(() => atlasReturn.bind(Router), [atlasReturn]);

	return (
		<LocaleProvider value={locale}>
			<MountainApiProvider value={api}>
				<ImagePreloaderProvider value={preloader}>
					<TransitionCoordinatorProvider value={coordinator}>
						<MountainIndexProvider value={mountainIndexes[locale]}>
							<UnitPreferenceProvider value={unitPreference}>
								<AtlasReturnProvider value={atlasReturn}>
									<AppFrame
										pageProps={pageProps}
										year={new Date().getUTCFullYear()}
										pathname={router.pathname}
									>
										<Component {...pageProps} />
									</AppFrame>
								</AtlasReturnProvider>
							</UnitPreferenceProvider>
						</MountainIndexProvider>
					</TransitionCoordinatorProvider>
				</ImagePreloaderProvider>
			</MountainApiProvider>
		</LocaleProvider>
	);
}
