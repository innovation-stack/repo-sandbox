/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Disconnect_Stays_HeldInputs */
/**
* | output |
* | --- |
* | "What the project holds stays, such as its exclusions." |
*
* @param {Project_Disconnect_Stays_HeldInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_disconnect_stays_held: ((inputs?: Project_Disconnect_Stays_HeldInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Disconnect_Stays_HeldInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Disconnect_Stays_HeldInputs = {};
