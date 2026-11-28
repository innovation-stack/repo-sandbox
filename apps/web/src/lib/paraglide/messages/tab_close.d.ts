/**
* | output |
* | --- |
* | "Close {name}" |
*
* @param {Tab_CloseInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const tab_close: ((inputs: Tab_CloseInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Tab_CloseInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Tab_CloseInputs = {
    name: NonNullable<unknown>;
};
