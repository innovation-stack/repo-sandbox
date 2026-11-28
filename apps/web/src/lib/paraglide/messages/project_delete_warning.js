/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Project_Delete_WarningInputs */



/**
* | output |
* | --- |
* | "This cannot be undone. The name can be used for a new project afterwards." |
*
* @param {Project_Delete_WarningInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_delete_warning = /** @type {((inputs?: Project_Delete_WarningInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Project_Delete_WarningInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("This cannot be undone. The name can be used for a new project afterwards.")
});