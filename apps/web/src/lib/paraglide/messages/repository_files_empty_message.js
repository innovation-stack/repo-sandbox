/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Repository_Files_Empty_MessageInputs */



/**
* | output |
* | --- |
* | "This repository tracks no file on its default branch, so there is nothing to analyse." |
*
* @param {Repository_Files_Empty_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repository_files_empty_message = /** @type {((inputs?: Repository_Files_Empty_MessageInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Repository_Files_Empty_MessageInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("This repository tracks no file on its default branch, so there is nothing to analyse.")
});