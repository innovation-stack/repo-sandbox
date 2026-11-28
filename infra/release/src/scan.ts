import { Effect, Schema } from "effect";
import { ReleaseStepFailed } from "./errors";

/** The scanner, pinned by its digest, so what blocks a release changes only with this line. */
export const scannerImage =
    "aquasec/trivy:0.76.2@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb";

/** The part of the scanner's JSON report a release reads: each finding's severity, and a weakness's fixed version. */
const ScanReport = Schema.Struct({
    Results: Schema.optional(
        Schema.NullOr(
            Schema.Array(
                Schema.Struct({
                    Vulnerabilities: Schema.optional(
                        Schema.NullOr(
                            Schema.Array(
                                Schema.Struct({
                                    Severity: Schema.String,
                                    FixedVersion: Schema.optional(Schema.String),
                                }),
                            ),
                        ),
                    ),
                    Secrets: Schema.optional(Schema.NullOr(Schema.Array(Schema.Struct({ Severity: Schema.String })))),
                }),
            ),
        ),
    ),
});

const decodeReport = Schema.decodeUnknownEffect(Schema.fromJsonString(ScanReport));

const blockingSeverities = new Set(["CRITICAL", "HIGH"]);

/**
 * The findings that stop a release: every critical or high weakness that has a fixed version, and every key, token or
 * password found, whatever its severity. Lower severities and weaknesses with no fix yet do not block.
 * @param report the scanner's JSON report, as it printed it
 * @returns how many of each kind block; or `ReleaseStepFailed` when the report cannot be read, which blocks too
 */
export const blockingFindings = Effect.fn("Release.blockingFindings")(function* (report: string) {
    const decoded = yield* decodeReport(report).pipe(
        Effect.mapError(() => new ReleaseStepFailed({ step: "read the scan", exitCode: undefined })),
    );
    const results = decoded.Results ?? [];
    return {
        weaknesses: results
            .flatMap((result) => result.Vulnerabilities ?? [])
            .filter((found) => blockingSeverities.has(found.Severity) && (found.FixedVersion ?? "") !== "").length,
        secrets: results.flatMap((result) => result.Secrets ?? []).length,
    };
});
