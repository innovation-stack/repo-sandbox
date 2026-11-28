/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repositories_Unreached_GroupInputs */
/**
* | output |
* | --- |
* | "No longer reached" |
*
* @param {Repositories_Unreached_GroupInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_unreached_group: ((inputs?: Repositories_Unreached_GroupInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_Unreached_GroupInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_Unreached_GroupInputs = {};
