/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Organization_Status_Message_Deletion_FailedInputs */



/**
* | output |
* | --- |
* | "This organization could not be removed. Delete it again to try again." |
*
* @param {Organization_Status_Message_Deletion_FailedInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_status_message_deletion_failed = /** @type {((inputs?: Organization_Status_Message_Deletion_FailedInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Organization_Status_Message_Deletion_FailedInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("This organization could not be removed. Delete it again to try again.")
});