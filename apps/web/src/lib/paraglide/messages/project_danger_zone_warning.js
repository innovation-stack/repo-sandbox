/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Project_Danger_Zone_WarningInputs */



/**
* | output |
* | --- |
* | "The project is deleted for good and all the artifacts of all its activities are removed with it. This cannot be undone. Its name can then be used again." |
*
* @param {Project_Danger_Zone_WarningInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_danger_zone_warning = /** @type {((inputs?: Project_Danger_Zone_WarningInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Project_Danger_Zone_WarningInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("The project is deleted for good and all the artifacts of all its activities are removed with it. This cannot be undone. Its name can then be used again.")
});