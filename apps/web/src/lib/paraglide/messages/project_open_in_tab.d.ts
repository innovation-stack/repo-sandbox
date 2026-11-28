/**
* | output |
* | --- |
* | "Open {name} in a tab" |
*
* @param {Project_Open_In_TabInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_open_in_tab: ((inputs: Project_Open_In_TabInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Open_In_TabInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Open_In_TabInputs = {
    name: NonNullable<unknown>;
};
