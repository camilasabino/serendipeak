import type { GetServerSideProps, GetServerSidePropsContext } from 'next';
import { isIndexable, languageChoices, readLocaleStages } from './availability';
import type { LanguageAvailability, LanguageProps } from './languageProps';
import { localeOf, type Locale } from './locales';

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
 * is served at all is the proxy's decision, made before any page runs. A page whose content is not
 * in its language (a mountain still in English) says so with `isIndexed`: it is then shown, and
 * kept out of the index like every page of a language that is not public.
 */
export function withLanguages<P extends object>(
	getServerSideProps: GetServerSideProps<P>,
	isIndexed: (props: P, locale: Locale) => boolean = () => true
): GetServerSideProps<P & LanguageProps> {
	return async (context) => {
		const result = await getServerSideProps(context);
		if (!('props' in result)) {
			return result;
		}

		const props = await result.props;
		const languages = languageAvailability(context);

		return {
			props: {
				...props,
				languages: {
					...languages,
					indexable: languages.indexable && isIndexed(props, localeOf(context.locale))
				}
			}
		};
	};
}
