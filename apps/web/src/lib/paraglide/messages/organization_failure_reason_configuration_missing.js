/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Organization_Failure_Reason_Configuration_MissingInputs */



/**
* | output |
* | --- |
* | "This organization has no limits set, so it cannot be prepared. Delete it and create it again, and contact the RepoSandbox team if it fails again" |
*
* @param {Organization_Failure_Reason_Configuration_MissingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_failure_reason_configuration_missing = /** @type {((inputs?: Organization_Failure_Reason_Configuration_MissingInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Organization_Failure_Reason_Configuration_MissingInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("This organization has no limits set, so it cannot be prepared. Delete it and create it again, and contact the RepoSandbox team if it fails again")
});