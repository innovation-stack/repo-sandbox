/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Connect_Refused_MessageInputs */



/**
* | output |
* | --- |
* | "GitHub did not accept the App id, the installation id or the private key, or the App lacks read-only access to the code. Nothing was kept." |
*
* @param {Connect_Refused_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_refused_message = /** @type {((inputs?: Connect_Refused_MessageInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Connect_Refused_MessageInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("GitHub did not accept the App id, the installation id or the private key, or the App lacks read-only access to the code. Nothing was kept.")
});