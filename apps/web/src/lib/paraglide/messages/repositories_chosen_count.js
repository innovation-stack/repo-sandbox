/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{ count: NonNullable<unknown> }} Repositories_Chosen_CountInputs */

const en_repositories_chosen_count = /** @type {(inputs: Repositories_Chosen_CountInputs) => LocalizedString} */ (i) => {
	return /** @type {LocalizedString} */ (`${i?.count} chosen`)
};

/**
* | output |
* | --- |
* | "{count} chosen" |
*
* @param {Repositories_Chosen_CountInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_chosen_count = /** @type {((inputs: Repositories_Chosen_CountInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Repositories_Chosen_CountInputs, { locale?: "en" }, {}>} */ ((inputs, options = {}) => {
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return en_repositories_chosen_count(inputs)
});