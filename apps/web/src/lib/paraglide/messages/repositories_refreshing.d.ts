/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Repositories_RefreshingInputs */
/**
* | output |
* | --- |
* | "Refreshing" |
*
* @param {Repositories_RefreshingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_refreshing: ((inputs?: Repositories_RefreshingInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_RefreshingInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_RefreshingInputs = {};
