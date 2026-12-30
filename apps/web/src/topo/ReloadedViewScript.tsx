import { useSyncExternalStore } from 'react';
import { RELOADED_VIEW_SCRIPT } from './stageMode';

const subscribeNothing = () => () => {};

/**
 * The reload script, for whoever renders a stage with a view to restore: it goes after that stage.
 * It is part of the server's markup and of the hydration that matches it, and of nothing else: a
 * script React creates in the browser never runs, and React warns about it.
 */
export function ReloadedViewScript() {
	const fromServer = useSyncExternalStore(
		subscribeNothing,
		() => false,
		() => true
	);

	return fromServer && <script dangerouslySetInnerHTML={{ __html: RELOADED_VIEW_SCRIPT }} />;
}
