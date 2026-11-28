import { AuditLogEntry, type AuditLogKind } from "@repo-sandbox/domain/audit-log/model";
import { type AuditedChange, type AuditLogQuery, AuditLogRepository } from "@repo-sandbox/domain/audit-log/ports";
import { OrganizationRepository } from "@repo-sandbox/domain/organization/ports";
import { and, count, desc, eq, lt, sql } from "drizzle-orm";
import { DateTime, Duration, Effect, Layer, Option, Schema } from "effect";
import { Db } from "../client/db";
import { unavailableOrDie } from "../client/failures";
import { auditLogEntries } from "./schema/audit-log";

const decodeEntry = Schema.decodeUnknownEffect(AuditLogEntry);

export const AuditLogRepositoryDb = Layer.effect(
    AuditLogRepository,
    Effect.gen(function* () {
        const db = yield* Db;
        const record = Effect.fn("AuditLogRepository.record")(function* (change: AuditedChange) {
            const organization = yield* OrganizationRepository;
            if (change.projectId !== null) {
                yield* Effect.annotateCurrentSpan("project.id", change.projectId);
            }
            const occurredAt = yield* DateTime.nowAsDate;
            // Decoded, so an entry outside the closed sets is refused here as it is by the table's checks; a caller that
            // types its entry cannot reach either.
            const row = yield* decodeEntry({
                ...change,
                id: Bun.randomUUIDv7(),
                organizationId: organization.id,
                occurredAt,
            }).pipe(Effect.orDie);
            yield* db.insert(auditLogEntries).values(row).pipe(Effect.catch(unavailableOrDie));
        });
        const list = Effect.fn("AuditLogRepository.list")(function* (query: AuditLogQuery) {
            const organization = yield* OrganizationRepository;
            const rows = yield* db
                .select()
                .from(auditLogEntries)
                .where(
                    and(
                        // The organization first and always, so a read never holds another's entry.
                        eq(auditLogEntries.organizationId, organization.id),
                        query.project === undefined ? undefined : eq(auditLogEntries.projectId, query.project),
                        query.before === undefined ? undefined : lt(auditLogEntries.id, query.before),
                    ),
                )
                .orderBy(desc(auditLogEntries.id))
                .limit(query.limit)
                .pipe(Effect.catch(unavailableOrDie));
            return yield* Effect.forEach(rows, (row) => decodeEntry(row).pipe(Effect.orDie));
        });
        const countOf = Effect.fn("AuditLogRepository.count")(function* (kind: typeof AuditLogKind.Type) {
            const organization = yield* OrganizationRepository;
            const [counted] = yield* db
                .select({ total: count() })
                .from(auditLogEntries)
                // The organization first and always, so a count never holds another's entries.
                .where(and(eq(auditLogEntries.organizationId, organization.id), eq(auditLogEntries.kind, kind)))
                .pipe(Effect.catch(unavailableOrDie));
            return counted?.total ?? 0;
        });
        const ageOfLatest = Effect.fn("AuditLogRepository.ageOfLatest")(function* (kind: typeof AuditLogKind.Type) {
            const organization = yield* OrganizationRepository;
            // The store's clock is the one that reads the time now, so the asking process's own clock plays no part.
            const [latest] = yield* db
                .select({
                    milliseconds: sql<
                        string | null
                    >`extract(epoch from (now() - max(${auditLogEntries.occurredAt}))) * 1000`,
                })
                .from(auditLogEntries)
                .where(and(eq(auditLogEntries.organizationId, organization.id), eq(auditLogEntries.kind, kind)))
                .pipe(Effect.catch(unavailableOrDie));
            return latest?.milliseconds === undefined || latest.milliseconds === null
                ? Option.none<Duration.Duration>()
                : Option.some(Duration.millis(Number(latest.milliseconds)));
        });
        return AuditLogRepository.of({ record, list, count: countOf, ageOfLatest });
    }),
);
