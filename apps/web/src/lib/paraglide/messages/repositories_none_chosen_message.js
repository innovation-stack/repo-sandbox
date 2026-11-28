/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Repositories_None_Chosen_MessageInputs */



/**
* | output |
* | --- |
* | "Choose the repositories of this project that RepoSandbox analyses. Nothing is analysed until you do." |
*
* @param {Repositories_None_Chosen_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_none_chosen_message = /** @type {((inputs?: Repositories_None_Chosen_MessageInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Repositories_None_Chosen_MessageInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("Choose the repositories of this project that RepoSandbox analyses. Nothing is analysed until you do.")
});