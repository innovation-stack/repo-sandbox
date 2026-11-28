/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Project_Disconnect_Stays_HeldInputs */



/**
* | output |
* | --- |
* | "What the project holds stays, such as its exclusions." |
*
* @param {Project_Disconnect_Stays_HeldInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_disconnect_stays_held = /** @type {((inputs?: Project_Disconnect_Stays_HeldInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Project_Disconnect_Stays_HeldInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("What the project holds stays, such as its exclusions.")
});