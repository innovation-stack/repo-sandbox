/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repositories_Not_Connected_MessageInputs */
/**
* | output |
* | --- |
* | "This project is not connected to GitHub, so there are no repositories to show." |
*
* @param {Repositories_Not_Connected_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_not_connected_message: ((inputs?: Repositories_Not_Connected_MessageInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_Not_Connected_MessageInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_Not_Connected_MessageInputs = {};
