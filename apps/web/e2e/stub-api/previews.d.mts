export const ENGLISH_GRANT: string;
export const SPANISH_GRANT: string;
export const GONE_GRANT: string;
export const ENGLISH_PREVIEW_PATH: string;
export const TRANSLATION_PREVIEW_PATH: string;
export const DRAFT_SLUG: string;
export const SPANISH_DRAFT: { name: string; summary: string };
export function previewAnswer(
	pathname: string,
	token: string | undefined,
	mountainsBySlug: Map<string, Record<string, unknown>>
): { status: number; body: unknown } | null;
