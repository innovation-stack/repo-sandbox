/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Repositories_Busy_MessageInputs */



/**
* | output |
* | --- |
* | "GitHub is busy or cannot be reached. Trying again in a minute can help." |
*
* @param {Repositories_Busy_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_busy_message = /** @type {((inputs?: Repositories_Busy_MessageInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Repositories_Busy_MessageInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("GitHub is busy or cannot be reached. Trying again in a minute can help.")
});