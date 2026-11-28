/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Organization_Failure_Reason_UnauthorizedInputs */



/**
* | output |
* | --- |
* | "The cloud refused our sign-in" |
*
* @param {Organization_Failure_Reason_UnauthorizedInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_failure_reason_unauthorized = /** @type {((inputs?: Organization_Failure_Reason_UnauthorizedInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Organization_Failure_Reason_UnauthorizedInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("The cloud refused our sign-in")
});