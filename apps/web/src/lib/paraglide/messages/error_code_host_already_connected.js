/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Error_Code_Host_Already_ConnectedInputs */



/**
* | output |
* | --- |
* | "This project is already connected to GitHub." |
*
* @param {Error_Code_Host_Already_ConnectedInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const error_code_host_already_connected = /** @type {((inputs?: Error_Code_Host_Already_ConnectedInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Error_Code_Host_Already_ConnectedInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("This project is already connected to GitHub.")
});