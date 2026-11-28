/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Project_Disconnect_Failed_MessageInputs */



/**
* | output |
* | --- |
* | "RepoSandbox could not delete its copy of the private key, so nothing was changed. Try again to disconnect." |
*
* @param {Project_Disconnect_Failed_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_disconnect_failed_message = /** @type {((inputs?: Project_Disconnect_Failed_MessageInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Project_Disconnect_Failed_MessageInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("RepoSandbox could not delete its copy of the private key, so nothing was changed. Try again to disconnect.")
});