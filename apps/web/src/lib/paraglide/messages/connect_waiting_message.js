/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Connect_Waiting_MessageInputs */



/**
* | output |
* | --- |
* | "You can connect GitHub as soon as it is ready. This page updates by itself." |
*
* @param {Connect_Waiting_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_waiting_message = /** @type {((inputs?: Connect_Waiting_MessageInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Connect_Waiting_MessageInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("You can connect GitHub as soon as it is ready. This page updates by itself.")
});