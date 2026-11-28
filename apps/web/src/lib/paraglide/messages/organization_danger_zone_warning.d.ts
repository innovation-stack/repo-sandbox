/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Danger_Zone_WarningInputs */
/**
* | output |
* | --- |
* | "The organization is deleted for good, with its name and its address name. This cannot be undone. They can then be used again." |
*
* @param {Organization_Danger_Zone_WarningInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_danger_zone_warning: ((inputs?: Organization_Danger_Zone_WarningInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Danger_Zone_WarningInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Danger_Zone_WarningInputs = {};
