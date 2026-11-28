/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Project_Create_Reason_Letters_Or_DigitsInputs */



/**
* | output |
* | --- |
* | "Use at least one letter or digit from the Latin alphabet." |
*
* @param {Project_Create_Reason_Letters_Or_DigitsInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_create_reason_letters_or_digits = /** @type {((inputs?: Project_Create_Reason_Letters_Or_DigitsInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Project_Create_Reason_Letters_Or_DigitsInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("Use at least one letter or digit from the Latin alphabet.")
});