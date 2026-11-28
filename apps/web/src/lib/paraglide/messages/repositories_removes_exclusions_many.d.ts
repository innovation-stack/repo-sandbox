/**
* | output |
* | --- |
* | "Saving removes the exclusions made in {names}, since they are no longer chosen." |
*
* @param {Repositories_Removes_Exclusions_ManyInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_removes_exclusions_many: ((inputs: Repositories_Removes_Exclusions_ManyInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_Removes_Exclusions_ManyInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_Removes_Exclusions_ManyInputs = {
    names: NonNullable<unknown>;
};
