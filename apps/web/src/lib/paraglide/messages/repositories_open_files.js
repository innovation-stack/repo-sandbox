/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{ name: NonNullable<unknown> }} Repositories_Open_FilesInputs */

const en_repositories_open_files = /** @type {(inputs: Repositories_Open_FilesInputs) => LocalizedString} */ (i) => {
	return /** @type {LocalizedString} */ (`Open the files of ${i?.name}`)
};

/**
* | output |
* | --- |
* | "Open the files of {name}" |
*
* @param {Repositories_Open_FilesInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_open_files = /** @type {((inputs: Repositories_Open_FilesInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Repositories_Open_FilesInputs, { locale?: "en" }, {}>} */ ((inputs, options = {}) => {
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return en_repositories_open_files(inputs)
});