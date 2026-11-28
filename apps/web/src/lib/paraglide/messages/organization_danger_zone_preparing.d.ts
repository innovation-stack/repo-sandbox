/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Danger_Zone_PreparingInputs */
/**
* | output |
* | --- |
* | "It can be deleted once it is ready or has failed." |
*
* @param {Organization_Danger_Zone_PreparingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_danger_zone_preparing: ((inputs?: Organization_Danger_Zone_PreparingInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Danger_Zone_PreparingInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Danger_Zone_PreparingInputs = {};
