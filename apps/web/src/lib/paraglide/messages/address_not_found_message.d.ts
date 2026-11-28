/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Address_Not_Found_MessageInputs */
/**
* | output |
* | --- |
* | "This address does not exist. Check it, or go back and open the place you want from there." |
*
* @param {Address_Not_Found_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const address_not_found_message: ((inputs?: Address_Not_Found_MessageInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Address_Not_Found_MessageInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Address_Not_Found_MessageInputs = {};
