/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{ names: NonNullable<unknown> }} Repositories_Removes_Exclusions_ManyInputs */

const en_repositories_removes_exclusions_many = /** @type {(inputs: Repositories_Removes_Exclusions_ManyInputs) => LocalizedString} */ (i) => {
	return /** @type {LocalizedString} */ (`Saving removes the exclusions made in ${i?.names}, since they are no longer chosen.`)
};

/**
* | output |
* | --- |
* | "Saving removes the exclusions made in {names}, since they are no longer chosen." |
*
* @param {Repositories_Removes_Exclusions_ManyInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_removes_exclusions_many = /** @type {((inputs: Repositories_Removes_Exclusions_ManyInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Repositories_Removes_Exclusions_ManyInputs, { locale?: "en" }, {}>} */ ((inputs, options = {}) => {
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return en_repositories_removes_exclusions_many(inputs)
});