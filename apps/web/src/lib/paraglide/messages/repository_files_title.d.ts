/**
* | output |
* | --- |
* | "Files of {repository}" |
*
* @param {Repository_Files_TitleInputs} inputs
* @param {{ locale?: "en" }} options
* @returns {LocalizedString}
*/
export const repository_files_title: ((inputs: Repository_Files_TitleInputs, options?: {
    locale?: "en";
}) => LocalizedString) & import("../runtime.js").MessageMetadata<Repository_Files_TitleInputs, {
    locale?: "en";
}, {}>;
export type LocalizedString = import("../runtime.js").LocalizedString;
export type Repository_Files_TitleInputs = {
    repository: NonNullable<unknown>;
};
