/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Project_Create_Final_NoticeInputs */



/**
* | output |
* | --- |
* | "A name cannot be changed later. To correct it, delete the project and create it again." |
*
* @param {Project_Create_Final_NoticeInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_create_final_notice = /** @type {((inputs?: Project_Create_Final_NoticeInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Project_Create_Final_NoticeInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("A name cannot be changed later. To correct it, delete the project and create it again.")
});