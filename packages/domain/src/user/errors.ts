import { Schema } from "effect";

export class UserEmailAlreadyUsed extends Schema.TaggedError<UserEmailAlreadyUsed>()("UserEmailAlreadyUsed", {}) {}
