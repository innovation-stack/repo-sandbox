/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Connect_Not_Removed_MessageInputs */



/**
* | output |
* | --- |
* | "GitHub refused the credentials, and the private key could not be removed from your organization's secret store. Try again to remove it." |
*
* @param {Connect_Not_Removed_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_not_removed_message = /** @type {((inputs?: Connect_Not_Removed_MessageInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Connect_Not_Removed_MessageInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("GitHub refused the credentials, and the private key could not be removed from your organization's secret store. Try again to remove it.")
});