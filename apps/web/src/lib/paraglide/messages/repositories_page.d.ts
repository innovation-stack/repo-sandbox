/**
* | output |
* | --- |
* | "Page {current} of {pages}" |
*
* @param {Repositories_PageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_page: ((inputs: Repositories_PageInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_PageInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_PageInputs = {
    current: NonNullable<unknown>;
    pages: NonNullable<unknown>;
};
