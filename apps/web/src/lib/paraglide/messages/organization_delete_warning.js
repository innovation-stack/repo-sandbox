/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Organization_Delete_WarningInputs */



/**
* | output |
* | --- |
* | "This cannot be undone. The name and the address name can be used for a new organization afterwards." |
*
* @param {Organization_Delete_WarningInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_delete_warning = /** @type {((inputs?: Organization_Delete_WarningInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Organization_Delete_WarningInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("This cannot be undone. The name and the address name can be used for a new organization afterwards.")
});