/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Create_CreatingInputs */
/**
* | output |
* | --- |
* | "Creating the project" |
*
* @param {Project_Create_CreatingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_create_creating: ((inputs?: Project_Create_CreatingInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Create_CreatingInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Create_CreatingInputs = {};
