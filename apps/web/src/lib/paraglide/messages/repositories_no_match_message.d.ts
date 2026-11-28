/**
* | output |
* | --- |
* | "No available repository has a name containing \"{search}\"." |
*
* @param {Repositories_No_Match_MessageInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_no_match_message: ((inputs: Repositories_No_Match_MessageInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_No_Match_MessageInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_No_Match_MessageInputs = {
    search: NonNullable<unknown>;
};
