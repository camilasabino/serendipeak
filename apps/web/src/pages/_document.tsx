import { Head, Html, Main, NextScript } from 'next/document';

export default function Document() {
	return (
		<Html>
			<Head>
				<link rel="icon" href="/favicon.ico" sizes="32x32" />
				<link rel="icon" href="/brand/favicon-96x96.png" type="image/png" sizes="96x96" />
				<link rel="icon" href="/favicon.svg" type="image/svg+xml" sizes="any" />
				<link rel="apple-touch-icon" href="/brand/apple-touch-icon.png" />
			</Head>
			<body>
				<Main />
				<NextScript />
			</body>
		</Html>
	);
}
