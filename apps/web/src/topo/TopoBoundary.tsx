import { Component, type ReactNode } from 'react';
import { TopoFailure } from './TopoFailure';
import { useReportMapLoading } from './useMapLoading';

/** Carries the loader's own reload, the one recovery that can bring a failed chunk back. */
export class TopoChunkLoadError extends Error {
	constructor(
		cause: unknown,
		readonly reload: (() => void) | undefined
	) {
		super('The topographic map code failed to load.', { cause });
		this.name = 'TopoChunkLoadError';
	}
}

interface TopoBoundaryProps {
	onExit: () => void;
	/** Told that nothing is due any more once the map has failed. */
	onLoadingChange: (loading: boolean) => void;
	hint?: string;
	exitLabel?: string;
	children: ReactNode;
}

function BoundaryFailure({
	onLoadingChange,
	...failure
}: Omit<TopoBoundaryProps, 'children'> & { onRetry: () => void }) {
	useReportMapLoading(false, onLoadingChange);

	return <TopoFailure {...failure} />;
}

interface TopoBoundaryState {
	failed: { reload: (() => void) | undefined } | undefined;
}

/**
 * Keeps a map failure inside the map layer: the 3D stage, which lives under its own boundary, and
 * the page around it never see it, and the way back to 3D stays offered.
 */
export class TopoBoundary extends Component<TopoBoundaryProps, TopoBoundaryState> {
	state: TopoBoundaryState = { failed: undefined };

	static getDerivedStateFromError(error: unknown): TopoBoundaryState {
		return { failed: { reload: error instanceof TopoChunkLoadError ? error.reload : undefined } };
	}

	componentDidCatch(error: unknown): void {
		console.error('The topographic map failed', error);
	}

	// An arrow property because it is handed to a button as a detached callback.
	readonly retry = (): void => {
		this.state.failed?.reload?.();
		this.setState({ failed: undefined });
	};

	render(): ReactNode {
		if (this.state.failed) {
			const { onExit, onLoadingChange, hint, exitLabel } = this.props;
			return (
				<BoundaryFailure
					onRetry={this.retry}
					onExit={onExit}
					onLoadingChange={onLoadingChange}
					hint={hint}
					exitLabel={exitLabel}
				/>
			);
		}

		return this.props.children;
	}
}
