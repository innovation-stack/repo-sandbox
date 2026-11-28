/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{ folder: NonNullable<unknown> }} Exclusions_State_CoveredInputs */

const en_exclusions_state_covered = /** @type {(inputs: Exclusions_State_CoveredInputs) => LocalizedString} */ (i) => {
	return /** @type {LocalizedString} */ (`excluded, covered by the folder ${i?.folder}`)
};

/**
* | output |
* | --- |
* | "excluded, covered by the folder {folder}" |
*
* @param {Exclusions_State_CoveredInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const exclusions_state_covered = /** @type {((inputs: Exclusions_State_CoveredInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Exclusions_State_CoveredInputs, { locale?: "en" }, {}>} */ ((inputs, options = {}) => {
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return en_exclusions_state_covered(inputs)
});