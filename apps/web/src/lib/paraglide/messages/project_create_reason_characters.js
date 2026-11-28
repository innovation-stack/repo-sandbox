/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Project_Create_Reason_CharactersInputs */



/**
* | output |
* | --- |
* | "Use letters, digits and spaces only." |
*
* @param {Project_Create_Reason_CharactersInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_create_reason_characters = /** @type {((inputs?: Project_Create_Reason_CharactersInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Project_Create_Reason_CharactersInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("Use letters, digits and spaces only.")
});