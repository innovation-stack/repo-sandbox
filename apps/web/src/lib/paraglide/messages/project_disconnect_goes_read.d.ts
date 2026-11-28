/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Disconnect_Goes_ReadInputs */
/**
* | output |
* | --- |
* | "RepoSandbox can no longer read your code." |
*
* @param {Project_Disconnect_Goes_ReadInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_disconnect_goes_read: ((inputs?: Project_Disconnect_Goes_ReadInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Disconnect_Goes_ReadInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Disconnect_Goes_ReadInputs = {};
