/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{ name: NonNullable<unknown> }} Project_Open_In_TabInputs */

const en_project_open_in_tab = /** @type {(inputs: Project_Open_In_TabInputs) => LocalizedString} */ (i) => {
	return /** @type {LocalizedString} */ (`Open ${i?.name} in a tab`)
};

/**
* | output |
* | --- |
* | "Open {name} in a tab" |
*
* @param {Project_Open_In_TabInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_open_in_tab = /** @type {((inputs: Project_Open_In_TabInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Project_Open_In_TabInputs, { locale?: "en" }, {}>} */ ((inputs, options = {}) => {
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return en_project_open_in_tab(inputs)
});