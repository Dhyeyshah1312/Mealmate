/**
 * Bump whenever the calculation changes in a way that can move a date. Kept apart from the
 * tithi engine so modules that only need the version don't load the astronomy library.
 */
export const COMPUTATION_VERSION = 'tithi-engine/1';
