import Link from 'next/link';
import { useRouter } from 'next/router';
import { useState } from 'react';
import { useCopy } from '../i18n/catalog';
import { ContourMotif } from '../shell/ContourMotif';
import { ERROR_CONTOURS } from '../shell/contourPatterns';
import styles from './ErrorView.module.css';
import { PAGE_COPY, type ErrorContent } from './pageCopy';

export function ErrorView({ content }: { content: ErrorContent }) {
	const router = useRouter();
	const [retrying, setRetrying] = useState(false);
	const copy = useCopy(PAGE_COPY);

	async function retry() {
		if (retrying) {
			return;
		}

		setRetrying(true);
		try {
			await router.replace(router.asPath);
		} finally {
			setRetrying(false);
		}
	}

	return (
		<main className={styles.missing}>
			<section aria-labelledby="error-title" className={styles.content}>
				<h1 id="error-title" className={styles.title}>
					{content.title}
				</h1>
				<p role="alert" className={styles.message}>
					{content.message}
				</p>
				<div className={styles.actions}>
					{content.retryable && (
						<button
							type="button"
							className={styles.action}
							aria-disabled={retrying}
							aria-busy={retrying}
							onClick={retry}
						>
							{retrying ? copy.retrying : copy.retry}
						</button>
					)}
					{router.pathname !== '/' && (
						<Link href="/" className={content.retryable ? styles.quiet : styles.action}>
							{copy.goToToday}
						</Link>
					)}
				</div>
			</section>
			<ContourMotif pattern={ERROR_CONTOURS} align="center" className={styles.motif} />
		</main>
	);
}
