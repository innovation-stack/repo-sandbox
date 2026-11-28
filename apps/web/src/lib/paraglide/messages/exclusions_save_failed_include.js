/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{ name: NonNullable<unknown> }} Exclusions_Save_Failed_IncludeInputs */

const en_exclusions_save_failed_include = /** @type {(inputs: Exclusions_Save_Failed_IncludeInputs) => LocalizedString} */ (i) => {
	return /** @type {LocalizedString} */ (`${i?.name} is shown as it was saved, still excluded. Try again to include it.`)
};

/**
* | output |
* | --- |
* | "{name} is shown as it was saved, still excluded. Try again to include it." |
*
* @param {Exclusions_Save_Failed_IncludeInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const exclusions_save_failed_include = /** @type {((inputs: Exclusions_Save_Failed_IncludeInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Exclusions_Save_Failed_IncludeInputs, { locale?: "en" }, {}>} */ ((inputs, options = {}) => {
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return en_exclusions_save_failed_include(inputs)
});