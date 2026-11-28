/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Repository_Files_Gone_MessageInputs */



/**
* | output |
* | --- |
* | "The installation no longer includes this repository. Add it on GitHub again, then open it again here." |
*
* @param {Repository_Files_Gone_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repository_files_gone_message = /** @type {((inputs?: Repository_Files_Gone_MessageInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Repository_Files_Gone_MessageInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("The installation no longer includes this repository. Add it on GitHub again, then open it again here.")
});