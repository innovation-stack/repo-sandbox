/* eslint-disable */
import { getLocale, experimentalStaticLocale } from '../runtime.js';

/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */

/** @typedef {{}} Project_Deletion_Retry_Failed_TitleInputs */



/**
* | output |
* | --- |
* | "The deletion cannot be retried" |
*
* @param {Project_Deletion_Retry_Failed_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_deletion_retry_failed_title = /** @type {((inputs?: Project_Deletion_Retry_Failed_TitleInputs, options?: { locale?: "en" }) => LocalizedString) & import('../runtime.js').MessageMetadata<Project_Deletion_Retry_Failed_TitleInputs, { locale?: "en" }, {}>} */ ((inputs = {}, options = {}) => {
	void inputs;
	experimentalStaticLocale ?? options.locale ?? getLocale()
	return /** @type {LocalizedString} */ ("The deletion cannot be retried")
});