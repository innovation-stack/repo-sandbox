/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repositories_Busy_MessageInputs */
/**
* | output |
* | --- |
* | "GitHub is busy or cannot be reached. Trying again in a minute can help." |
*
* @param {Repositories_Busy_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_busy_message: ((inputs?: Repositories_Busy_MessageInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_Busy_MessageInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_Busy_MessageInputs = {};
