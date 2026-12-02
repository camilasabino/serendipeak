import { MapterhornElevationSource } from './MapterhornElevationSource';

// One for the page: the 3D stage and the topographic map answer from the same tiles, which outlive a
// map that is closed and opened again.
export const pageElevationSource = new MapterhornElevationSource();
