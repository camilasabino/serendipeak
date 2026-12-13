export const STUB_API_PORT = Number(process.env.STUB_API_PORT ?? 8099);
export const WEB_PORT = 3100;
/**
 * The same build with every language but English off, as a deployment that never configured one.
 * The main server releases Spanish as hidden, which leaves its English pages as they are.
 */
export const LANGUAGES_OFF_WEB_PORT = 3101;

/** A public origin unlike the server's own, so a canonical URL cannot come from the request. */
export const SITE_ORIGIN = 'https://serendipeak.example';

/** The same build with Spanish public, as it is once released: the language the crawlers see. */
export const LANGUAGES_PUBLIC_WEB_PORT = 3102;
