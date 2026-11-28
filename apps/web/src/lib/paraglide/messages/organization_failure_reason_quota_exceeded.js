/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Organization_Failure_Reason_Quota_ExceededInputs */



/**
* | output |
* | --- |
* | "The cloud account reached a limit" |
*
* @param {Organization_Failure_Reason_Quota_ExceededInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_failure_reason_quota_exceeded = /** @type {((inputs?: Organization_Failure_Reason_Quota_ExceededInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Organization_Failure_Reason_Quota_ExceededInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("The cloud account reached a limit")
});