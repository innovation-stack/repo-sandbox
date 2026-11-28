/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Disconnect_Failed_MessageInputs */
/**
* | output |
* | --- |
* | "RepoSandbox could not delete its copy of the private key, so nothing was changed. Try again to disconnect." |
*
* @param {Project_Disconnect_Failed_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_disconnect_failed_message: ((inputs?: Project_Disconnect_Failed_MessageInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Disconnect_Failed_MessageInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Disconnect_Failed_MessageInputs = {};
