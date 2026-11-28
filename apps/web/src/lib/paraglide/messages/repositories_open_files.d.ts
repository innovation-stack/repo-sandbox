/**
* | output |
* | --- |
* | "Open the files of {name}" |
*
* @param {Repositories_Open_FilesInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repositories_open_files: ((inputs: Repositories_Open_FilesInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repositories_Open_FilesInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repositories_Open_FilesInputs = {
    name: NonNullable<unknown>;
};
