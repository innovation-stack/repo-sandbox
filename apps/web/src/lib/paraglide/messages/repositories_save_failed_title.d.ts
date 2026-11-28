/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repositories_Save_Failed_TitleInputs */
/**
* | output |
* | --- |
* | "Your choice was not saved" |
*
* @param {Repositories_Save_Failed_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_save_failed_title: ((inputs?: Repositories_Save_Failed_TitleInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_Save_Failed_TitleInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_Save_Failed_TitleInputs = {};
