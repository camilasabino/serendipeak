import { RELOADED_VIEW_SCRIPT } from '../topo/stageMode';
import { Head, Html, Main, NextScript } from 'next/document';

export default function Document() {
	return (
		<Html>
			<Head>
				<link rel="icon" href="/brand/pass-favicon.ico" sizes="32x32" />
				<link rel="icon" href="/brand/pass-favicon.svg" type="image/svg+xml" sizes="any" />
				<link rel="apple-touch-icon" href="/brand/pass-app-icon-180.png" />
			</Head>
			<body>
				<Main />
				<script dangerouslySetInnerHTML={{ __html: RELOADED_VIEW_SCRIPT }} />
				<NextScript />
			</body>
		</Html>
	);
}
