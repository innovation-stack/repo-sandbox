/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Address_Not_Found_HeadingInputs */
/**
* | output |
* | --- |
* | "Address not found" |
*
* @param {Address_Not_Found_HeadingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const address_not_found_heading: ((inputs?: Address_Not_Found_HeadingInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Address_Not_Found_HeadingInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Address_Not_Found_HeadingInputs = {};
