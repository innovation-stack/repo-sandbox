import { Schema } from "effect";
import { ApplicationSettingName } from "./model";

/**
 * One application setting is missing or malformed, so the application does not start. It names the setting and what to
 * do, never the value, which may be a secret.
 */
export class ApplicationSettingInvalid extends Schema.TaggedError<ApplicationSettingInvalid>()(
    "ApplicationSettingInvalid",
    { setting: ApplicationSettingName, fix: Schema.String },
) {}
