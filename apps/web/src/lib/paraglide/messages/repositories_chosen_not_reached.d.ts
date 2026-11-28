/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repositories_Chosen_Not_ReachedInputs */
/**
* | output |
* | --- |
* | "No longer reached" |
*
* @param {Repositories_Chosen_Not_ReachedInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_chosen_not_reached: ((inputs?: Repositories_Chosen_Not_ReachedInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_Chosen_Not_ReachedInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_Chosen_Not_ReachedInputs = {};
