/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Project_Deletion_ProgressInputs */



/**
* | output |
* | --- |
* | "The project is being deleted: its code host connection, its exclusions and its key are being removed. Nothing on this page can be changed. The project leaves..." |
*
* @param {Project_Deletion_ProgressInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_deletion_progress = /** @type {((inputs?: Project_Deletion_ProgressInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Project_Deletion_ProgressInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("The project is being deleted: its code host connection, its exclusions and its key are being removed. Nothing on this page can be changed. The project leaves the list once they are gone.")
});