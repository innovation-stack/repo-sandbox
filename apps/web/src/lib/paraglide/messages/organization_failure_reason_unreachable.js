/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Organization_Failure_Reason_UnreachableInputs */



/**
* | output |
* | --- |
* | "The cloud could not be reached" |
*
* @param {Organization_Failure_Reason_UnreachableInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_failure_reason_unreachable = /** @type {((inputs?: Organization_Failure_Reason_UnreachableInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Organization_Failure_Reason_UnreachableInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("The cloud could not be reached")
});