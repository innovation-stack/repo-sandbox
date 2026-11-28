/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Status_ConfiguredInputs */
/**
* | output |
* | --- |
* | "Configured" |
*
* @param {Project_Status_ConfiguredInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_status_configured: ((inputs?: Project_Status_ConfiguredInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Status_ConfiguredInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Status_ConfiguredInputs = {};
