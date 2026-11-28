/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Disconnect_Unfinished_MessageInputs */
/**
* | output |
* | --- |
* | "RepoSandbox may already have deleted its copy of the private key, so the project may still show as connected. Try again to finish disconnecting." |
*
* @param {Project_Disconnect_Unfinished_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_disconnect_unfinished_message: ((inputs?: Project_Disconnect_Unfinished_MessageInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Disconnect_Unfinished_MessageInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Disconnect_Unfinished_MessageInputs = {};
