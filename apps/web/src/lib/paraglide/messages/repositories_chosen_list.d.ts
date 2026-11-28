/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repositories_Chosen_ListInputs */
/**
* | output |
* | --- |
* | "Chosen repositories" |
*
* @param {Repositories_Chosen_ListInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_chosen_list: ((inputs?: Repositories_Chosen_ListInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_Chosen_ListInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_Chosen_ListInputs = {};
