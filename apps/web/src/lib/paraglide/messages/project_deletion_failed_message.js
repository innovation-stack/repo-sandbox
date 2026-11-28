/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Project_Deletion_Failed_MessageInputs */



/**
* | output |
* | --- |
* | "Removing the project's secrets did not finish, so the project is still here and may still hold a key. Nothing on this page can be changed except trying again." |
*
* @param {Project_Deletion_Failed_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_deletion_failed_message = /** @type {((inputs?: Project_Deletion_Failed_MessageInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Project_Deletion_Failed_MessageInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("Removing the project's secrets did not finish, so the project is still here and may still hold a key. Nothing on this page can be changed except trying again.")
});