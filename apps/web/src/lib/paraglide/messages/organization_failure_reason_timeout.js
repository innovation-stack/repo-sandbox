/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Organization_Failure_Reason_TimeoutInputs */



/**
* | output |
* | --- |
* | "It took longer than allowed, so it was stopped" |
*
* @param {Organization_Failure_Reason_TimeoutInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_failure_reason_timeout = /** @type {((inputs?: Organization_Failure_Reason_TimeoutInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Organization_Failure_Reason_TimeoutInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("It took longer than allowed, so it was stopped")
});