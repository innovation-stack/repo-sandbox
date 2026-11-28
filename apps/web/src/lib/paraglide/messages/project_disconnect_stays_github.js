/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Project_Disconnect_Stays_GithubInputs */



/**
* | output |
* | --- |
* | "Nothing changes on GitHub: the App and its key stay there." |
*
* @param {Project_Disconnect_Stays_GithubInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_disconnect_stays_github = /** @type {((inputs?: Project_Disconnect_Stays_GithubInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Project_Disconnect_Stays_GithubInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("Nothing changes on GitHub: the App and its key stay there.")
});