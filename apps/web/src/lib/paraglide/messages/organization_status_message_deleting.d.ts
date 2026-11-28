/** @typedef {import('../runtime.js').LocalizedString} LocalizedString */
/** @typedef {{}} Organization_Status_Message_DeletingInputs */
/**
* | output |
* | --- |
* | "This organization is being removed. This page updates by itself and opens the list of organizations when it is done. There is nothing to do meanwhile." |
*
* @param {Organization_Status_Message_DeletingInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const organization_status_message_deleting: ((inputs?: Organization_Status_Message_DeletingInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Organization_Status_Message_DeletingInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Organization_Status_Message_DeletingInputs = {};
