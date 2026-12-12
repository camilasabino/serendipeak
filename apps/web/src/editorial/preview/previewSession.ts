// The cookies Next's Preview Mode sets and reads, by the names Next gives them.
const PREVIEW_COOKIES = ['__prerender_bypass', '__next_preview_data'] as const;

/**
 * Whether a request carries the cookies of a preview session. This is presence only: the proxy
 * cannot tell a real session from a made-up one, so nothing may be decided on it beyond letting
 * the page judge the request.
 */
export function hasPreviewSession(cookies: { has(name: string): boolean }): boolean {
	return PREVIEW_COOKIES.every((name) => cookies.has(name));
}
