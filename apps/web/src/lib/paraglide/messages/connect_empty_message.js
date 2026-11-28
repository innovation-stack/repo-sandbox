/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Connect_Empty_MessageInputs */



/**
* | output |
* | --- |
* | "Connect this project to GitHub so RepoSandbox can reach the code you want analysed." |
*
* @param {Connect_Empty_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_empty_message = /** @type {((inputs?: Connect_Empty_MessageInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Connect_Empty_MessageInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("Connect this project to GitHub so RepoSandbox can reach the code you want analysed.")
});