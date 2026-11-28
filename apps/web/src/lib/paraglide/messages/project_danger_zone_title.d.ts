/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Project_Danger_Zone_TitleInputs */
/**
* | output |
* | --- |
* | "Danger zone" |
*
* @param {Project_Danger_Zone_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const project_danger_zone_title: ((inputs?: Project_Danger_Zone_TitleInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Project_Danger_Zone_TitleInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Project_Danger_Zone_TitleInputs = {};
