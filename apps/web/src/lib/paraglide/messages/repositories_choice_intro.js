/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Repositories_Choice_IntroInputs */



/**
* | output |
* | --- |
* | "Tick the repositories RepoSandbox analyses. Your choice stays while you search and move between pages, and nothing changes until you save." |
*
* @param {Repositories_Choice_IntroInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_choice_intro = /** @type {((inputs?: Repositories_Choice_IntroInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Repositories_Choice_IntroInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("Tick the repositories RepoSandbox analyses. Your choice stays while you search and move between pages, and nothing changes until you save.")
});