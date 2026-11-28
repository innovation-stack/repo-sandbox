/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Organization_Create_Reason_ReservedInputs */



/**
* | output |
* | --- |
* | "This name makes an address the product keeps for itself. Choose another name." |
*
* @param {Organization_Create_Reason_ReservedInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_create_reason_reserved = /** @type {((inputs?: Organization_Create_Reason_ReservedInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Organization_Create_Reason_ReservedInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("This name makes an address the product keeps for itself. Choose another name.")
});