/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Error_Organization_Has_ProjectsInputs */
/**
* | output |
* | --- |
* | "This organization still has projects. Delete them first, then delete the organization." |
*
* @param {Error_Organization_Has_ProjectsInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const error_organization_has_projects: ((inputs?: Error_Organization_Has_ProjectsInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Error_Organization_Has_ProjectsInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Error_Organization_Has_ProjectsInputs = {};
