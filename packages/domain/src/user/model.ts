import { Schema, SchemaTransformation } from "effect";
import { OrganizationId } from "../organization/model";

/** @definition A User id is the identifier of one user; it is not an organization's or a project's id. */
export const UserId = Schema.String.check(Schema.isUUID(7)).pipe(Schema.brand("UserId"));

const composed = SchemaTransformation.transform<string, string>({
    decode: (name) => name.normalize("NFC"),
    encode: (name) => name,
});

const isControl = (char: string) => {
    const code = char.codePointAt(0) ?? 0;
    return code < 0x20 || (code >= 0x7f && code <= 0x9f);
};

/** @definition A User display name is how a person's name is shown to others, one to eighty characters; it is not a sign-in name. */
export const UserDisplayName = Schema.String.pipe(
    Schema.decode(composed),
    Schema.check(
        Schema.isTrimmed(),
        Schema.isBetweenCodePoints(1, 80),
        Schema.makeFilter((name) => (Array.from(name).some(isControl) ? "no control characters" : undefined)),
    ),
    Schema.brand("UserDisplayName"),
);

const isAddress = (value: string) => {
    const parts = value.split("@");
    return (
        parts.length === 2 &&
        parts.every((part) => part.length > 0 && !Array.from(part).some((char) => char.trim() === ""))
    );
};

/**
 * @definition An Email is a person's address, trimmed and in lower case, with one at sign and no spaces; it proves
 * nothing about who owns it.
 */
export const Email = Schema.String.pipe(
    Schema.decode(SchemaTransformation.trim()),
    Schema.decode(SchemaTransformation.toLowerCase()),
    Schema.check(
        Schema.isMaxLength(254),
        Schema.makeFilter((value) => (isAddress(value) ? undefined : "an address with one @")),
    ),
    Schema.brand("Email"),
);

/** @definition A User is a named person who belongs to one organization; it is not a sign-in account. */
export class User extends Schema.Class<User>("repo-sandbox/domain/user/model/User")(
    Schema.Struct({
        id: UserId,
        organizationId: OrganizationId,
        displayName: UserDisplayName,
        email: Schema.NullOr(Email),
        createdAt: Schema.Date,
    }),
) {}
