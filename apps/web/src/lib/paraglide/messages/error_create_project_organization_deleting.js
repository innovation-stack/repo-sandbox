/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Error_Create_Project_Organization_DeletingInputs */



/**
* | output |
* | --- |
* | "This organization is being deleted or its deletion failed, so projects cannot be created in it." |
*
* @param {Error_Create_Project_Organization_DeletingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const error_create_project_organization_deleting = /** @type {((inputs?: Error_Create_Project_Organization_DeletingInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Error_Create_Project_Organization_DeletingInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("This organization is being deleted or its deletion failed, so projects cannot be created in it.")
});