/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Organization_Status_Out_Of_DateInputs */



/**
* | output |
* | --- |
* | "Warning: this status may be out of date. Trying again." |
*
* @param {Organization_Status_Out_Of_DateInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_status_out_of_date = /** @type {((inputs?: Organization_Status_Out_Of_DateInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Organization_Status_Out_Of_DateInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("Warning: this status may be out of date. Trying again.")
});