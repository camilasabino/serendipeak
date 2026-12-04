import { TopoChunkLoadError } from './TopoBoundary';

interface LoadingProps {
	error?: Error | null;
	retry?: () => void;
}

// Draws nothing: the stage's cover is already up. It hands a failed chunk to the map's boundary,
// without which that cover would stay up forever.
export function TopoMapLoading({ error, retry }: LoadingProps) {
	if (error) {
		throw new TopoChunkLoadError(error, retry);
	}

	return null;
}
