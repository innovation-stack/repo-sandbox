/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Organization_Status_Message_DeletingInputs */



/**
* | output |
* | --- |
* | "This organization is being removed. This page updates by itself and opens the list of organizations when it is done. There is nothing to do meanwhile." |
*
* @param {Organization_Status_Message_DeletingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_status_message_deleting = /** @type {((inputs?: Organization_Status_Message_DeletingInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Organization_Status_Message_DeletingInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("This organization is being removed. This page updates by itself and opens the list of organizations when it is done. There is nothing to do meanwhile.")
});