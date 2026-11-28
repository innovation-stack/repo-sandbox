/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{ folder: NonNullable<unknown> }} Exclusions_Covered_ByInputs */

const en_exclusions_covered_by = /** @type {(inputs: Exclusions_Covered_ByInputs) => LocalizedString} */ (i) => {
	return /** @type {LocalizedString} */ (`Covered by ${i?.folder}`)
};

/**
* | output |
* | --- |
* | "Covered by {folder}" |
*
* @param {Exclusions_Covered_ByInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const exclusions_covered_by = /** @type {((inputs: Exclusions_Covered_ByInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Exclusions_Covered_ByInputs, { locale?: "en" }, {}>} */ ((inputs, options = {}) => {
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return en_exclusions_covered_by(inputs)
});