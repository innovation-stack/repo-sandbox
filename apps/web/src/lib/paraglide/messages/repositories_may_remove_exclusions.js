/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Repositories_May_Remove_ExclusionsInputs */



/**
* | output |
* | --- |
* | "Saving may remove exclusions made in a repository you untick" |
*
* @param {Repositories_May_Remove_ExclusionsInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_may_remove_exclusions = /** @type {((inputs?: Repositories_May_Remove_ExclusionsInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Repositories_May_Remove_ExclusionsInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("Saving may remove exclusions made in a repository you untick")
});