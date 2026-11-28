/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Repositories_Refused_MessageInputs */



/**
* | output |
* | --- |
* | "GitHub no longer accepts this project's App credentials. Trying again will not help until that is fixed on GitHub." |
*
* @param {Repositories_Refused_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_refused_message = /** @type {((inputs?: Repositories_Refused_MessageInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Repositories_Refused_MessageInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("GitHub no longer accepts this project's App credentials. Trying again will not help until that is fixed on GitHub.")
});