/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Organization_Create_Project_Unavailable_PreparingInputs */



/**
* | output |
* | --- |
* | "Projects can be created once the organization is ready." |
*
* @param {Organization_Create_Project_Unavailable_PreparingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_create_project_unavailable_preparing = /** @type {((inputs?: Organization_Create_Project_Unavailable_PreparingInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Organization_Create_Project_Unavailable_PreparingInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("Projects can be created once the organization is ready.")
});