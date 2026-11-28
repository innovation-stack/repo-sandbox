/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Connect_Private_Key_HintInputs */



/**
* | output |
* | --- |
* | "Saved before GitHub checks it and removed if GitHub refuses it. Once accepted, it is kept in your organization's secret store and never shown again." |
*
* @param {Connect_Private_Key_HintInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_private_key_hint = /** @type {((inputs?: Connect_Private_Key_HintInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Connect_Private_Key_HintInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("Saved before GitHub checks it and removed if GitHub refuses it. Once accepted, it is kept in your organization's secret store and never shown again.")
});