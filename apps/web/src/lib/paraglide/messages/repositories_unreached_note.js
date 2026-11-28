/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Repositories_Unreached_NoteInputs */



/**
* | output |
* | --- |
* | "GitHub no longer reaches this repository. Untick it to save the rest." |
*
* @param {Repositories_Unreached_NoteInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_unreached_note = /** @type {((inputs?: Repositories_Unreached_NoteInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Repositories_Unreached_NoteInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("GitHub no longer reaches this repository. Untick it to save the rest.")
});