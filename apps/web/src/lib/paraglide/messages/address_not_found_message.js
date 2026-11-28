/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Address_Not_Found_MessageInputs */



/**
* | output |
* | --- |
* | "This address does not exist. Check it, or go back and open the place you want from there." |
*
* @param {Address_Not_Found_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const address_not_found_message = /** @type {((inputs?: Address_Not_Found_MessageInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Address_Not_Found_MessageInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("This address does not exist. Check it, or go back and open the place you want from there.")
});