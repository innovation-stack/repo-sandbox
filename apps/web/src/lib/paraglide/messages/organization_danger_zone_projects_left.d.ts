/**
* | output |
* | --- |
* | "Projects to delete first: {count}" |
*
* @param {Organization_Danger_Zone_Projects_LeftInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_danger_zone_projects_left: ((inputs: Organization_Danger_Zone_Projects_LeftInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Danger_Zone_Projects_LeftInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Danger_Zone_Projects_LeftInputs = {
    count: NonNullable<unknown>;
};
