import {
    applicationRegistry,
    applicationRegistryNameOf,
    applicationRegistryServerOf,
} from "@repo-sandbox/azure/application-registry";
import { SQL } from "bun";
import { Config, Effect, Option, Redacted } from "effect";
import { blockingFindings } from "../src/scan";
import { releaseTools, shell, unavailable, verdict } from "./support/checks";

// The one build command, run for real: it builds the amd64 image, scans it, publishes it to the application registry by
// digest and records the release. This check then reads the registry and the record on their own. It needs Docker, the
// Azure CLI signed in as an identity that may push to the registry the installer made, AZURE_SUBSCRIPTION_ID, and
// DATABASE_URL naming a migrated database. It publishes a real release.

const setting = async (name: string) =>
    Option.getOrUndefined(await Effect.runPromise(Effect.option(Config.String(name))));
const subscriptionId = await setting("AZURE_SUBSCRIPTION_ID");
const databaseUrl = await Effect.runPromise(Effect.option(Config.Redacted("DATABASE_URL")));
if (subscriptionId === undefined || subscriptionId === "" || Option.isNone(databaseUrl)) {
    unavailable("set AZURE_SUBSCRIPTION_ID and DATABASE_URL");
}
const subscription = subscriptionId ?? "";
if (shell(["docker", "info"]).exitCode !== 0) {
    unavailable("Docker is not running");
}
const registry = applicationRegistryNameOf(subscription);
if (
    shell(["az", "acr", "show", "--name", registry, "--subscription", subscription, "--output", "none"]).exitCode !== 0
) {
    unavailable(
        "the Azure CLI is not signed in, or the installer has not made the application registry in this subscription",
    );
}
const database = new SQL(Option.match(databaseUrl, { onNone: () => "", onSome: Redacted.value }));
const tables: { present: boolean }[] = await database`select to_regclass('public.releases') is not null as present`;
if (tables[0]?.present !== true) {
    unavailable("the database has no releases table: run the migrations");
}

// The version the criterion's release is named by: the UTC day and the commit's short id.
const today = new Date().toISOString().slice(0, 10).replaceAll("-", ".");
const version = `${today}-${shell(["git", "rev-parse", "--short=7", "HEAD"]).stdout.trim()}`;

const failures: string[] = [];
const released = shell(["bun", "run", "release"]);
if (released.exitCode !== 0) {
    failures.push(`The build command failed with exit code ${String(released.exitCode)}.`);
}
const printed = /^Released (\S+) as (sha256:[0-9a-f]{64})$/m.exec(released.stdout);
const digest = printed?.[2];
if (printed?.[1] !== version || digest === undefined) {
    failures.push(`The build command did not say it released ${version} by its digest.`);
} else {
    // The registry holds the version, as that digest, built for amd64.
    const tagged = shell([
        "az",
        "acr",
        "repository",
        "show",
        "--name",
        registry,
        "--subscription",
        subscription,
        "--image",
        `${applicationRegistry.repository}:${version}`,
        "--query",
        "digest",
        "--output",
        "tsv",
    ]).stdout.trim();
    if (tagged !== digest) {
        failures.push(`The registry's ${version} is not the digest the build printed.`);
    }
    const reference = `${applicationRegistryServerOf(subscription)}/${applicationRegistry.repository}@${digest}`;
    if (shell(["docker", "pull", "--platform", "linux/amd64", reference]).exitCode !== 0) {
        failures.push("The registry gives no image by the printed digest.");
    } else {
        const platform = shell(["docker", "image", "inspect", "--format", "{{.Os}}/{{.Architecture}}", reference]);
        if (platform.stdout.trim() !== "linux/amd64") {
            failures.push(`The published image is built for ${platform.stdout.trim()}, not linux/amd64.`);
        }
        // What was published passes the release's scan.
        const tools = await releaseTools(subscription);
        const found = await Effect.runPromise(Effect.flatMap(tools.scan(reference), blockingFindings));
        if (found.weaknesses + found.secrets > 0) {
            failures.push(`The published image has ${String(found.weaknesses + found.secrets)} blocking findings.`);
        }
    }

    // The release record names the version and the digest, and holds nothing else but its id and build time.
    const rows: Record<string, unknown>[] = await database`select * from releases where version = ${version}`;
    const [row] = rows;
    if (row === undefined) {
        failures.push(`No release record names ${version}.`);
    } else {
        if (row.digest !== digest) {
            failures.push(`The release record of ${version} names another digest.`);
        }
        const columns = Object.keys(row).sort();
        if (columns.join(",") !== "built_at,digest,id,version") {
            failures.push(`The release record holds ${columns.join(", ")}.`);
        }
    }
}
await database.close();

verdict(
    failures,
    `Released ${version}: the registry holds it for amd64 by its digest, it passes the scan, and its record names both.`,
);
