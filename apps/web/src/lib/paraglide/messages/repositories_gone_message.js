/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Repositories_Gone_MessageInputs */



/**
* | output |
* | --- |
* | "The App was uninstalled or suspended on GitHub. Install it again or lift the suspension on GitHub, then refresh the list." |
*
* @param {Repositories_Gone_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_gone_message = /** @type {((inputs?: Repositories_Gone_MessageInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Repositories_Gone_MessageInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("The App was uninstalled or suspended on GitHub. Install it again or lift the suspension on GitHub, then refresh the list.")
});