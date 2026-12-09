import Router from 'next/router';
import { useEffect, useRef, useState, type Ref } from 'react';
import { useAtlasReturn } from '../atlas/AtlasReturnContext';
import { bindRouteChanges, createNavigate } from '../explore/navigate';
import { useCopy } from '../i18n/catalog';
import { focusMountainHeading } from '../mountain-page/focusMountainHeading';
import { useMountainIndex } from '../mountain-index/MountainIndexContext';
import { SEARCH_COPY } from './searchCopy';
import styles from './SearchControl.module.css';
import { SearchDialog } from './SearchDialog';

function reportNavigationError(error: unknown): void {
	console.error('Opening a search result failed', error);
}

export function SearchButton({
	onOpen,
	buttonRef
}: {
	onOpen: () => void;
	buttonRef?: Ref<HTMLButtonElement>;
}) {
	const copy = useCopy(SEARCH_COPY);

	return (
		<button
			ref={buttonRef}
			type="button"
			className={styles.button}
			aria-haspopup="dialog"
			onClick={onOpen}
		>
			<svg className={styles.icon} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
				<circle cx="8.5" cy="8.5" r="5.5" />
				<path d="m12.6 12.6 4.6 4.6" />
			</svg>
			<span className={styles.label}>{copy.button}</span>
			<span className={styles.hidden}>{copy.buttonSuffix}</span>
		</button>
	);
}

// The index store belongs to the app, so whatever one search or page loaded serves every later
// search.
export function SearchControl() {
	const store = useMountainIndex();
	const atlasReturn = useAtlasReturn();
	const [navigate] = useState(() => createNavigate(() => Router));
	const [open, setOpen] = useState(false);
	const buttonRef = useRef<HTMLButtonElement>(null);

	// A navigation that starts elsewhere (browser Back, a link) leaves no search over the new page.
	useEffect(() => bindRouteChanges(Router.events, () => setOpen(false)), []);

	const openSearch = () => {
		void store.request();
		setOpen(true);
	};

	const dismiss = () => {
		setOpen(false);
		buttonRef.current?.focus();
	};

	// Focus returns to the button first, so the heading of the destination can claim it once shown
	// unless the user moved on meanwhile. A navigation that a newer one replaced moves nothing. A
	// result is not an atlas visit even when the atlas is open behind the dialog.
	const select = (slug: string) => {
		dismiss();
		const navigation = () => navigate(slug);
		(atlasReturn ? atlasReturn.navigateApart(navigation) : navigation())
			.then((navigated) => {
				if (navigated) {
					focusMountainHeading(buttonRef.current);
				}
			})
			.catch(reportNavigationError);
	};

	return (
		<>
			<SearchButton onOpen={openSearch} buttonRef={buttonRef} />
			{open && <SearchDialog store={store} onClose={dismiss} onSelect={select} />}
		</>
	);
}
