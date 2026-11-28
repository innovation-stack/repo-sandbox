/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{ search: NonNullable<unknown> }} Repositories_No_Match_MessageInputs */

const en_repositories_no_match_message = /** @type {(inputs: Repositories_No_Match_MessageInputs) => LocalizedString} */ (i) => {
	return /** @type {LocalizedString} */ (`No available repository has a name containing "${i?.search}".`)
};

/**
* | output |
* | --- |
* | "No available repository has a name containing \"{search}\"." |
*
* @param {Repositories_No_Match_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_no_match_message = /** @type {((inputs: Repositories_No_Match_MessageInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Repositories_No_Match_MessageInputs, { locale?: "en" }, {}>} */ ((inputs, options = {}) => {
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return en_repositories_no_match_message(inputs)
});