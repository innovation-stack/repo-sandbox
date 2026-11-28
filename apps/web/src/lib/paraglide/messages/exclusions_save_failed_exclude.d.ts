/**
* | output |
* | --- |
* | "{name} is shown as it was saved, still included. Try again to exclude it." |
*
* @param {Exclusions_Save_Failed_ExcludeInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const exclusions_save_failed_exclude: ((inputs: Exclusions_Save_Failed_ExcludeInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Exclusions_Save_Failed_ExcludeInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Exclusions_Save_Failed_ExcludeInputs = {
    name: NonNullable<unknown>;
};
