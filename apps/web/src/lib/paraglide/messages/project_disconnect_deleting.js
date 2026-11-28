/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Project_Disconnect_DeletingInputs */



/**
* | output |
* | --- |
* | "Deleting the project removes everything it holds." |
*
* @param {Project_Disconnect_DeletingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_disconnect_deleting = /** @type {((inputs?: Project_Disconnect_DeletingInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Project_Disconnect_DeletingInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("Deleting the project removes everything it holds.")
});