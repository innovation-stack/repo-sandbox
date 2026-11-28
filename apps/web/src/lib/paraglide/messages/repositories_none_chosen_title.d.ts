/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repositories_None_Chosen_TitleInputs */
/**
* | output |
* | --- |
* | "No repository is chosen" |
*
* @param {Repositories_None_Chosen_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_none_chosen_title: ((inputs?: Repositories_None_Chosen_TitleInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_None_Chosen_TitleInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_None_Chosen_TitleInputs = {};
