/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Connect_Busy_MessageInputs */



/**
* | output |
* | --- |
* | "Something went wrong on our side. Try again in a minute. Nothing was kept." |
*
* @param {Connect_Busy_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_busy_message = /** @type {((inputs?: Connect_Busy_MessageInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Connect_Busy_MessageInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("Something went wrong on our side. Try again in a minute. Nothing was kept.")
});