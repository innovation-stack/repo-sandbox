/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repositories_Cancel_ChoiceInputs */
/**
* | output |
* | --- |
* | "Cancel" |
*
* @param {Repositories_Cancel_ChoiceInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_cancel_choice: ((inputs?: Repositories_Cancel_ChoiceInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_Cancel_ChoiceInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_Cancel_ChoiceInputs = {};
