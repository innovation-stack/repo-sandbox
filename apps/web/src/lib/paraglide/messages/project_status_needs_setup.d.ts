/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Status_Needs_SetupInputs */
/**
* | output |
* | --- |
* | "Needs setup" |
*
* @param {Project_Status_Needs_SetupInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_status_needs_setup: ((inputs?: Project_Status_Needs_SetupInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Status_Needs_SetupInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Status_Needs_SetupInputs = {};
