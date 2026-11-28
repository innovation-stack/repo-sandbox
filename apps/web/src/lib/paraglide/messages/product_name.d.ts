/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Product_NameInputs */
/**
* | output |
* | --- |
* | "RepoSandbox" |
*
* @param {Product_NameInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const product_name: ((inputs?: Product_NameInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Product_NameInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Product_NameInputs = {};
