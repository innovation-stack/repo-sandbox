/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Connect_Guide_LabelInputs */



/**
* | output |
* | --- |
* | "Learn more: how to create a GitHub App, on GitHub's documentation (opens in a new tab)" |
*
* @param {Connect_Guide_LabelInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const connect_guide_label = /** @type {((inputs?: Connect_Guide_LabelInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Connect_Guide_LabelInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("Learn more: how to create a GitHub App, on GitHub's documentation (opens in a new tab)")
});