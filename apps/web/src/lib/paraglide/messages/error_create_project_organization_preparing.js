/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Error_Create_Project_Organization_PreparingInputs */



/**
* | output |
* | --- |
* | "This organization is still being prepared, so projects cannot be created yet. Try again once it is ready or has failed." |
*
* @param {Error_Create_Project_Organization_PreparingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const error_create_project_organization_preparing = /** @type {((inputs?: Error_Create_Project_Organization_PreparingInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Error_Create_Project_Organization_PreparingInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("This organization is still being prepared, so projects cannot be created yet. Try again once it is ready or has failed.")
});