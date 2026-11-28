/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Address_Not_Found_Back_To_StartInputs */
/**
* | output |
* | --- |
* | "Back to the start" |
*
* @param {Address_Not_Found_Back_To_StartInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const address_not_found_back_to_start: ((inputs?: Address_Not_Found_Back_To_StartInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Address_Not_Found_Back_To_StartInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Address_Not_Found_Back_To_StartInputs = {};
