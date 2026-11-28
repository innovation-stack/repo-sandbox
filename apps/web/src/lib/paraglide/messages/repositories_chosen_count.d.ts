/**
* | output |
* | --- |
* | "{count} chosen" |
*
* @param {Repositories_Chosen_CountInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_chosen_count: ((inputs: Repositories_Chosen_CountInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_Chosen_CountInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_Chosen_CountInputs = {
    count: NonNullable<unknown>;
};
