/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{ name: NonNullable<unknown> }} Repositories_Removes_Exclusions_OneInputs */

const en_repositories_removes_exclusions_one = /** @type {(inputs: Repositories_Removes_Exclusions_OneInputs) => LocalizedString} */ (i) => {
	return /** @type {LocalizedString} */ (`Saving removes the exclusions made in ${i?.name}, since it is no longer chosen.`)
};

/**
* | output |
* | --- |
* | "Saving removes the exclusions made in {name}, since it is no longer chosen." |
*
* @param {Repositories_Removes_Exclusions_OneInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_removes_exclusions_one = /** @type {((inputs: Repositories_Removes_Exclusions_OneInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Repositories_Removes_Exclusions_OneInputs, { locale?: "en" }, {}>} */ ((inputs, options = {}) => {
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return en_repositories_removes_exclusions_one(inputs)
});