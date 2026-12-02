export const STAGE_MODE_GROUP_LABEL = 'Stage view';
export const TERRAIN_MODE_TEXT = '3D';
export const TERRAIN_MODE_LABEL = '3D terrain';
export const TOPO_MODE_TEXT = 'Topo';
export const TOPO_MODE_LABEL = 'Topo map';

export function topoRegionLabel(mountainName: string): string {
	return `Topographic map around ${mountainName}`;
}

export const TOPO_CANVAS_LABEL =
	'Topographic map. Use the arrow keys to pan and plus or minus to zoom.';
export const TOPO_LOADING_MESSAGE = 'Loading the topographic map...';
export const TOPO_FAILURE_MESSAGE = 'The topographic map could not be loaded.';
export const TOPO_FAILURE_HINT = 'The 3D terrain and the mountain details are still available.';
export const TOPO_RETRY_LABEL = 'Try again';
export const TOPO_EXIT_LABEL = 'Back to 3D terrain';
export const TOPO_TWO_FINGER_HINT = 'Use two fingers to move the map';

export const TOPO_ONE_FINGER_ON_LABEL = 'Move the map with one finger';
export const TOPO_ONE_FINGER_OFF_LABEL = 'Scroll the page with one finger';

export const TOPO_ZOOM_GROUP_LABEL = 'Map zoom';
export const TOPO_ZOOM_IN_LABEL = 'Zoom in on the map';
export const TOPO_ZOOM_OUT_LABEL = 'Zoom out on the map';
export const TOPO_RESET_LABEL = 'Return to the summit';
export const TOPO_SURROUNDINGS_LABEL = 'View surroundings';
export const TOPO_SCALE_LABEL = 'Map scale';

export const TOPO_MEASURE_LABEL = 'Measure distance';
export const TOPO_MEASURE_GROUP_LABEL = 'Distance measurement';
export const TOPO_MEASURE_FIRST = 'Select the first point on the map.';
export const TOPO_MEASURE_NEXT = 'Select the next point to extend the path.';
export const TOPO_MEASURE_RESULT_LABEL = 'Total distance';
export const TOPO_MEASURE_FINISHED = 'Measurement finished';
export const TOPO_MEASURE_CENTER_LABEL = 'Use map center';
export const TOPO_MEASURE_UNDO_LABEL = 'Undo';
export const TOPO_MEASURE_UNDO_NAME = 'Undo last point';
export const TOPO_MEASURE_FINISH_LABEL = 'Finish';
export const TOPO_MEASURE_FINISH_NAME = 'Finish measurement';
export const TOPO_MEASURE_CLEAR_LABEL = 'Clear';
export const TOPO_MEASURE_NEW_LABEL = 'New measurement';
export const TOPO_MEASURE_DONE_LABEL = 'Done';

export const TOPO_TOOLS_GROUP_LABEL = 'Map tools';
export const TOPO_INSPECT_LABEL = 'Point info';
export const TOPO_INSPECT_PROMPT =
	'Select a point on the map to view its coordinates and approximate elevation.';
export const TOPO_INSPECT_HEADING = 'Point info';
export const TOPO_INSPECT_COORDINATES_LABEL = 'Coordinates';
export const TOPO_INSPECT_UPDATE_HINT = 'Select another point to update.';
export const TOPO_INSPECT_LATITUDE_LABEL = 'Latitude';
export const TOPO_INSPECT_LONGITUDE_LABEL = 'Longitude';
export const TOPO_INSPECT_DATUM_LABEL = 'WGS 84';
export const TOPO_INSPECT_ELEVATION_LABEL = 'Approx. terrain elevation';
export const TOPO_INSPECT_ELEVATION_LOADING = 'Loading elevation…';
export const TOPO_INSPECT_ELEVATION_UNAVAILABLE = 'Elevation unavailable';
export const TOPO_INSPECT_CENTER_LABEL = 'Use map center';
export const TOPO_INSPECT_COPY_NAME = 'Copy coordinates';
export const TOPO_INSPECT_DONE_LABEL = 'Done';
export const TOPO_INSPECT_COPIED = 'Coordinates copied';
export const TOPO_INSPECT_COPY_FAILED = 'Could not copy coordinates';

export const TOPO_CONTEXT_MENU_LABEL = 'Location actions';
export const TOPO_CONTEXT_INSPECT_LABEL = 'Point info here';
export const TOPO_CONTEXT_COPY_LABEL = 'Copy coordinates';

export function summitMarkerLabel(mountainName: string, elevationText: string): string {
	return `${mountainName} summit, ${elevationText}`;
}
