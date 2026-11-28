/**
* | output |
* | --- |
* | "excluded, covered by the folder {folder}" |
*
* @param {Exclusions_State_CoveredInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const exclusions_state_covered: ((inputs: Exclusions_State_CoveredInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Exclusions_State_CoveredInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Exclusions_State_CoveredInputs = {
    folder: NonNullable<unknown>;
};
