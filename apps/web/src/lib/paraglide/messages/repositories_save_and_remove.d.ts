/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repositories_Save_And_RemoveInputs */
/**
* | output |
* | --- |
* | "Save and remove exclusions" |
*
* @param {Repositories_Save_And_RemoveInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_save_and_remove: ((inputs?: Repositories_Save_And_RemoveInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_Save_And_RemoveInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_Save_And_RemoveInputs = {};
