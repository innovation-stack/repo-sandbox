/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repositories_Search_LabelInputs */
/**
* | output |
* | --- |
* | "Search by name" |
*
* @param {Repositories_Search_LabelInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_search_label: ((inputs?: Repositories_Search_LabelInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_Search_LabelInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_Search_LabelInputs = {};
