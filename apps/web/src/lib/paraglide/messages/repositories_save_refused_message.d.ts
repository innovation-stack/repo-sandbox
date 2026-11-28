/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repositories_Save_Refused_MessageInputs */
/**
* | output |
* | --- |
* | "GitHub no longer reaches a repository you chose, so the list was read again. Your other choices are kept: untick the repository under No longer reached and s..." |
*
* @param {Repositories_Save_Refused_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_save_refused_message: ((inputs?: Repositories_Save_Refused_MessageInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_Save_Refused_MessageInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_Save_Refused_MessageInputs = {};
