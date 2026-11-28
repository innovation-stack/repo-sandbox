/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repositories_Unreached_NoteInputs */
/**
* | output |
* | --- |
* | "GitHub no longer reaches this repository. Untick it to save the rest." |
*
* @param {Repositories_Unreached_NoteInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_unreached_note: ((inputs?: Repositories_Unreached_NoteInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_Unreached_NoteInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_Unreached_NoteInputs = {};
