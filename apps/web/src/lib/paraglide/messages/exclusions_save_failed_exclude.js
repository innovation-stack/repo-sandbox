/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{ name: NonNullable<unknown> }} Exclusions_Save_Failed_ExcludeInputs */

const en_exclusions_save_failed_exclude = /** @type {(inputs: Exclusions_Save_Failed_ExcludeInputs) => LocalizedString} */ (i) => {
	return /** @type {LocalizedString} */ (`${i?.name} is shown as it was saved, still included. Try again to exclude it.`)
};

/**
* | output |
* | --- |
* | "{name} is shown as it was saved, still included. Try again to exclude it." |
*
* @param {Exclusions_Save_Failed_ExcludeInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const exclusions_save_failed_exclude = /** @type {((inputs: Exclusions_Save_Failed_ExcludeInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Exclusions_Save_Failed_ExcludeInputs, { locale?: "en" }, {}>} */ ((inputs, options = {}) => {
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return en_exclusions_save_failed_exclude(inputs)
});