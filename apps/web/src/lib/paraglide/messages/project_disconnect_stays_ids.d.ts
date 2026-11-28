/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Disconnect_Stays_IdsInputs */
/**
* | output |
* | --- |
* | "The App id and the installation id stay, so connecting again needs only a private key." |
*
* @param {Project_Disconnect_Stays_IdsInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_disconnect_stays_ids: ((inputs?: Project_Disconnect_Stays_IdsInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Disconnect_Stays_IdsInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Disconnect_Stays_IdsInputs = {};
