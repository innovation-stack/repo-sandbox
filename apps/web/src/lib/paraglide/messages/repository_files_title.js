/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{ repository: NonNullable<unknown> }} Repository_Files_TitleInputs */

const en_repository_files_title = /** @type {(inputs: Repository_Files_TitleInputs) => LocalizedString} */ (i) => {
	return /** @type {LocalizedString} */ (`Files of ${i?.repository}`)
};

/**
* | output |
* | --- |
* | "Files of {repository}" |
*
* @param {Repository_Files_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repository_files_title = /** @type {((inputs: Repository_Files_TitleInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Repository_Files_TitleInputs, { locale?: "en" }, {}>} */ ((inputs, options = {}) => {
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return en_repository_files_title(inputs)
});