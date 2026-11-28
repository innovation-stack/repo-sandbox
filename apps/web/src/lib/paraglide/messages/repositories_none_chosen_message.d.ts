/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repositories_None_Chosen_MessageInputs */
/**
* | output |
* | --- |
* | "Choose the repositories of this project that RepoSandbox analyses. Nothing is analysed until you do." |
*
* @param {Repositories_None_Chosen_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_none_chosen_message: ((inputs?: Repositories_None_Chosen_MessageInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_None_Chosen_MessageInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_None_Chosen_MessageInputs = {};
