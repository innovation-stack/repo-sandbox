/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Project_Disconnect_Stays_IdsInputs */



/**
* | output |
* | --- |
* | "The App id and the installation id stay, so connecting again needs only a private key." |
*
* @param {Project_Disconnect_Stays_IdsInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_disconnect_stays_ids = /** @type {((inputs?: Project_Disconnect_Stays_IdsInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Project_Disconnect_Stays_IdsInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("The App id and the installation id stay, so connecting again needs only a private key.")
});