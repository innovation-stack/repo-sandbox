/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Disconnect_CancelInputs */
/**
* | output |
* | --- |
* | "Cancel" |
*
* @param {Project_Disconnect_CancelInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_disconnect_cancel: ((inputs?: Project_Disconnect_CancelInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Disconnect_CancelInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Disconnect_CancelInputs = {};
