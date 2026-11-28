/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Disconnect_Goes_KeyInputs */
/**
* | output |
* | --- |
* | "RepoSandbox deletes its copy of the private key." |
*
* @param {Project_Disconnect_Goes_KeyInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_disconnect_goes_key: ((inputs?: Project_Disconnect_Goes_KeyInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Disconnect_Goes_KeyInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Disconnect_Goes_KeyInputs = {};
