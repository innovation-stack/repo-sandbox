/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Repository_Files_Folder_Gone_MessageInputs */



/**
* | output |
* | --- |
* | "It was removed or renamed after its parent folder was shown. Try again to read the folder again, or open its parent folder." |
*
* @param {Repository_Files_Folder_Gone_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repository_files_folder_gone_message = /** @type {((inputs?: Repository_Files_Folder_Gone_MessageInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Repository_Files_Folder_Gone_MessageInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("It was removed or renamed after its parent folder was shown. Try again to read the folder again, or open its parent folder.")
});