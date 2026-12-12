import type { GetServerSideProps, GetServerSidePropsContext } from 'next';
import { isIndexable, languageChoices, readLocaleStages } from './availability';
import type { LanguageAvailability, LanguageProps } from './languageProps';
import { localeOf } from './locales';

type StageEnv = Parameters<typeof readLocaleStages>[0];

export function languageAvailability(
	context: Pick<GetServerSidePropsContext, 'locale' | 'preview'>,
	env: StageEnv = process.env
): LanguageAvailability {
	const locale = localeOf(context.locale);
	const stages = readLocaleStages(env);

	return {
		// A preview offers no language switch: it is private, and a link to another language would
		// lead to a page the visitor has no grant for.
		choices: context.preview ? [] : languageChoices(locale, stages),
		indexable: isIndexable(locale, stages)
	};
}

/**
 * Adds the page's language availability to the props of a page that renders. Whether the language
 * is served at all is the proxy's decision, made before any page runs.
 */
export function withLanguages<P extends object>(
	getServerSideProps: GetServerSideProps<P>
): GetServerSideProps<P & LanguageProps> {
	return async (context) => {
		const result = await getServerSideProps(context);
		if (!('props' in result)) {
			return result;
		}

		return { props: { ...(await result.props), languages: languageAvailability(context) } };
	};
}
