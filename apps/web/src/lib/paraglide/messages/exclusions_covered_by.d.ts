/**
* | output |
* | --- |
* | "Covered by {folder}" |
*
* @param {Exclusions_Covered_ByInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const exclusions_covered_by: ((inputs: Exclusions_Covered_ByInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Exclusions_Covered_ByInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Exclusions_Covered_ByInputs = {
    folder: NonNullable<unknown>;
};
