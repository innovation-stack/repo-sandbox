import { Context, type Effect } from "effect";
import type { OrganizationRepository } from "../organization/ports";
import type { StorageUnavailable } from "../storage/errors";
import type { UserEmailAlreadyUsed } from "./errors";
import type { Email, User, UserDisplayName } from "./model";

/** @effect-expect-leaking OrganizationRepository */
export class UserRepository extends Context.Service<
    UserRepository,
    {
        /** `email` is null until sign-in exists. */
        readonly add: (input: {
            readonly displayName: typeof UserDisplayName.Type;
            readonly email: typeof Email.Type | null;
        }) => Effect.Effect<User, UserEmailAlreadyUsed | StorageUnavailable, OrganizationRepository>;
    }
>()("repo-sandbox/domain/user/ports/UserRepository") {}
