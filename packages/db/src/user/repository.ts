import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import type { StorageUnavailable } from "@repo-sandbox/domain/storage/errors";
import { UserEmailAlreadyUsed } from "@repo-sandbox/domain/user/errors";
import { User } from "@repo-sandbox/domain/user/model";
import { UserRepository } from "@repo-sandbox/domain/user/ports";
import { DateTime, Effect, Layer, Schema } from "effect";
import { Db } from "../client/db";
import { isUniqueViolation, unavailableOrDie } from "../client/failures";
import { emailIndex, users } from "./schema/users";

const toUser = Schema.decodeUnknownEffect(User);
export const UserRepositoryDb = Layer.effect(
    UserRepository,
    Effect.gen(function* () {
        const db = yield* Db;
        const add = Effect.fn("UserRepository.add")(function* (input: {
            readonly displayName: string;
            readonly email: string | null;
        }) {
            const organization = yield* OrganizationRepository;
            const createdAt = yield* DateTime.nowAsDate;
            const [row] = yield* db
                .insert(users)
                .values({
                    id: Bun.randomUUIDv7(),
                    organizationId: organization.id,
                    displayName: input.displayName,
                    email: input.email,
                    createdAt,
                })
                .returning()
                .pipe(
                    Effect.catch((error): Effect.Effect<never, UserEmailAlreadyUsed | StorageUnavailable> =>
                        isUniqueViolation(error, emailIndex)
                            ? Effect.fail(new UserEmailAlreadyUsed())
                            : unavailableOrDie(error),
                    ),
                );
            return yield* toUser(row).pipe(Effect.orDie);
        });
        return UserRepository.of({ add });
    }),
);
