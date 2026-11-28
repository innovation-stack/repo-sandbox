/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{ name: NonNullable<unknown> }} Exclusions_ExcludeInputs */

const en_exclusions_exclude = /** @type {(inputs: Exclusions_ExcludeInputs) => LocalizedString} */ (i) => {
	return /** @type {LocalizedString} */ (`Exclude ${i?.name}`)
};

/**
* | output |
* | --- |
* | "Exclude {name}" |
*
* @param {Exclusions_ExcludeInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const exclusions_exclude = /** @type {((inputs: Exclusions_ExcludeInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Exclusions_ExcludeInputs, { locale?: "en" }, {}>} */ ((inputs, options = {}) => {
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return en_exclusions_exclude(inputs)
});