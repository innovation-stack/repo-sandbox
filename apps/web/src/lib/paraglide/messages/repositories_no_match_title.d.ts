/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repositories_No_Match_TitleInputs */
/**
* | output |
* | --- |
* | "No repository matches" |
*
* @param {Repositories_No_Match_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_no_match_title: ((inputs?: Repositories_No_Match_TitleInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_No_Match_TitleInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_No_Match_TitleInputs = {};
