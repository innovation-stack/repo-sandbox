/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Repositories_Not_Connected_MessageInputs */



/**
* | output |
* | --- |
* | "This project is not connected to GitHub, so there are no repositories to show." |
*
* @param {Repositories_Not_Connected_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_not_connected_message = /** @type {((inputs?: Repositories_Not_Connected_MessageInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Repositories_Not_Connected_MessageInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("This project is not connected to GitHub, so there are no repositories to show.")
});