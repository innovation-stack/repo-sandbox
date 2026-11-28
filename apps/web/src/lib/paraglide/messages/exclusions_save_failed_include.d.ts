/**
* | output |
* | --- |
* | "{name} is shown as it was saved, still excluded. Try again to include it." |
*
* @param {Exclusions_Save_Failed_IncludeInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const exclusions_save_failed_include: ((inputs: Exclusions_Save_Failed_IncludeInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Exclusions_Save_Failed_IncludeInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Exclusions_Save_Failed_IncludeInputs = {
    name: NonNullable<unknown>;
};
