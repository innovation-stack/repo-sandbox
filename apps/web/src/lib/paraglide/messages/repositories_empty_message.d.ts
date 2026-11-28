/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repositories_Empty_MessageInputs */
/**
* | output |
* | --- |
* | "Add a repository to the installation on GitHub, then refresh this list." |
*
* @param {Repositories_Empty_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_empty_message: ((inputs?: Repositories_Empty_MessageInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_Empty_MessageInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_Empty_MessageInputs = {};
