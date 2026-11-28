/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Organization_Danger_Zone_PreparingInputs */



/**
* | output |
* | --- |
* | "It can be deleted once it is ready or has failed." |
*
* @param {Organization_Danger_Zone_PreparingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_danger_zone_preparing = /** @type {((inputs?: Organization_Danger_Zone_PreparingInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Organization_Danger_Zone_PreparingInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("It can be deleted once it is ready or has failed.")
});