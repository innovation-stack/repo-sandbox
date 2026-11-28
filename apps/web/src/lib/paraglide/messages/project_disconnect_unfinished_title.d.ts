/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Disconnect_Unfinished_TitleInputs */
/**
* | output |
* | --- |
* | "The disconnection could not be finished" |
*
* @param {Project_Disconnect_Unfinished_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_disconnect_unfinished_title: ((inputs?: Project_Disconnect_Unfinished_TitleInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Disconnect_Unfinished_TitleInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Disconnect_Unfinished_TitleInputs = {};
