/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Disconnect_Stays_GithubInputs */
/**
* | output |
* | --- |
* | "Nothing changes on GitHub: the App and its key stay there." |
*
* @param {Project_Disconnect_Stays_GithubInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_disconnect_stays_github: ((inputs?: Project_Disconnect_Stays_GithubInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Disconnect_Stays_GithubInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Disconnect_Stays_GithubInputs = {};
