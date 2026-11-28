/**
* | output |
* | --- |
* | "Saving removes the exclusions made in {name}, since it is no longer chosen." |
*
* @param {Repositories_Removes_Exclusions_OneInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_removes_exclusions_one: ((inputs: Repositories_Removes_Exclusions_OneInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_Removes_Exclusions_OneInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_Removes_Exclusions_OneInputs = {
    name: NonNullable<unknown>;
};
