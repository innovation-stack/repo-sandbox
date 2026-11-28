/**
* | output |
* | --- |
* | "Exclude {name}" |
*
* @param {Exclusions_ExcludeInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const exclusions_exclude: ((inputs: Exclusions_ExcludeInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Exclusions_ExcludeInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Exclusions_ExcludeInputs = {
    name: NonNullable<unknown>;
};
