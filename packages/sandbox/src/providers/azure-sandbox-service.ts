import { guardRails } from "@repo-sandbox/azure/guard-rails";
import {
    isSandboxDataPlaneAddress,
    sandboxDataPlaneAudience,
    sandboxDataPlaneVersion,
    sandboxGroupResourceType,
    sandboxServiceVersion,
} from "@repo-sandbox/azure/sandbox-service";
import { RetryGaveUp, retryPolicy } from "@repo-sandbox/retry/retry-policy";
import type { AllowedHost } from "@repo-sandbox/domain/sandbox/model";
import { labelNames, type IdLabel, type Labels } from "@repo-sandbox/domain/sandbox/operations";
import { Clock, Data, Duration, Effect, Option, Redacted, Schema } from "effect";
import {
    commandCallSeconds,
    FileNotFound,
    FileTooLarge,
    maxCommandOutputBytes,
    maxFileBytes,
    maxFileWriteBytes,
    MountTimedOut,
    mountWithinSeconds,
    PolicyNotApplied,
    ResponseTooLarge,
    SandboxRefused,
    SandboxStopped,
    SandboxUnavailable,
    type CommandResult,
    type FolderEntry,
    type LabelledResources,
    type RunSecret,
    type SandboxHandle,
    type SandboxProvider,
    type SandboxRequest,
    type UnavailableReason,
} from "../sandbox";

// Azure's sandbox service, authorized by the Sandboxes role on one customer's sandbox group. The service is in
// preview and has no stable client: every call is built here, to the shapes recorded from the service for
// `sandboxDataPlaneVersion`, and every name that moves with a version is in this file. Nothing here stops, suspends,
// snapshots or commits a sandbox, exposes a port or gives it an identity, and no log, span or error holds a command, a
// path, an output, a header's value or the service's own words.

const provider = "Azure sandbox service";
const managementHost = "https://management.azure.com";

/** The fix a person needs for each reason the service gives. */
const fixes: Readonly<Record<UnavailableReason, string>> = {
    unauthorized: "run `az login` (or check the managed identity), then try again",
    forbidden:
        "check the Sandboxes role of the orchestrator on the customer's sandbox group; a group made in the last two minutes may refuse until its role takes hold, and an older one that refuses has a wrong role",
    misconfigured: "check the sandbox group's address and the service version, and what was asked of the service",
    throttled: "nothing: the service is busy, and the caller tries again later",
    unreachable: "check Azure and your network; the caller tries again later",
};

/** The fix for a 401 with no body, which the service gives a wrong version, a wrong route and a wrong token alike. */
const silentRefusalFix =
    "compare the version and route with the service's published ones, then check the sign-in (`az login` or the managed identity) and that its token is for the audience named";

/** The two places a call goes: Azure's management service, for the group itself, and the group's data plane. */
export type ServicePlane = "management" | "sandboxes";

/**
 * The one request this provider makes of the service: its method, address, the plane whose token it carries, a JSON
 * body or raw bytes, the kind of answer wanted and the most bytes of the answer to read. A test stubs it, since no
 * in-memory service exists in Azure.
 */
export type ServiceRequest = {
    readonly method: "GET" | "PUT" | "POST" | "DELETE";
    readonly url: string;
    readonly plane: ServicePlane;
    readonly body?: unknown;
    readonly bytes?: Uint8Array;
    readonly wants: "json" | "bytes";
    readonly maxBytes: number;
    /** How long the service has to answer before the call is given up as unanswered. */
    readonly timeoutMillis: number;
};

/** Time the service has to answer an ordinary call. */
const answerWithinMillis = 30 * 1000;
/** Time a command call is given: the service's own 600 seconds and a margin, so the service ends it first. */
const commandAnswerWithinMillis = (commandCallSeconds + 30) * 1000;

/** What the service answered: its status, its headers, and at most `maxBytes` of its body; `truncated` when more was left. */
export type ServiceAnswer = {
    readonly status: number;
    readonly headers: { readonly get: (name: string) => string | null };
    readonly body: Uint8Array;
    readonly truncated: boolean;
};

/** Sends one request to the service, signed in as the orchestrator. It throws only when there was no answer. */
export type ServiceHttp = (request: ServiceRequest) => Promise<ServiceAnswer>;

const namePart = /^(?!\.+$)[A-Za-z0-9._()-]+$/;

/**
 * Whether a text is the id of a sandbox group: `/subscriptions/<id>/resourceGroups/<name>/providers/<type>/<name>`. Only
 * such an id is a place the service's token may be sent to.
 * @param address what the organization's cloud resource keeps
 * @returns true for a sandbox group's id
 */
export const isSandboxGroupId = (address: string) => {
    const parts = address.split("/");
    return (
        parts.length === 9 &&
        parts[0] === "" &&
        parts[1] === "subscriptions" &&
        parts[3] === "resourceGroups" &&
        parts[5] === "providers" &&
        `${parts[6] ?? ""}/${parts[7] ?? ""}` === sandboxGroupResourceType &&
        parts.slice(2).every((part) => namePart.test(part))
    );
};

/** What a call was sent with, named when the service refuses it without a word. */
type SetUp = { readonly version: string; readonly route: string; readonly audience: string };

/**
 * What a refusal with no word says the call was set up with, since the service answers a wrong version, a wrong route
 * and a wrong token alike, with a 401 and no body.
 * @param setUp what the call was sent with
 * @returns the sentence the error carries as its detail
 */
const setUpSentence = (setUp: SetUp) =>
    `It was set up with version ${setUp.version}, route ${setUp.route} and token audience ${setUp.audience}.`;

/**
 * The status, the code, the wait the service answered with, and what the call was set up with; nothing else of the
 * answer travels any further.
 */
class Answer extends Data.TaggedError("Answer")<{
    readonly status: number | undefined;
    readonly reason: UnavailableReason;
    readonly code: string | undefined;
    readonly askedWait: number | undefined;
    readonly timedOut: boolean;
    readonly silent: boolean;
    readonly setUp: SetUp;
}> {}

const decodeCode = Schema.decodeUnknownOption(
    Schema.fromJsonString(Schema.Struct({ error: Schema.Struct({ code: Schema.String }) })),
);

/**
 * The reason for a refusal. Only the status and the service's error code are read, never its message.
 * @param status the answered status
 * @returns the reason
 */
const reasonOf = (status: number): UnavailableReason => {
    const known: Readonly<Record<number, UnavailableReason>> = {
        401: "unauthorized",
        403: "forbidden",
        429: "throttled",
    };
    return known[status] ?? (status >= 500 ? "unreachable" : "misconfigured");
};

/**
 * A failed answer reduced to what is worth keeping.
 * @param answer what the service answered
 * @param setUp what the call was sent with
 * @returns the status, the reason, the code, the wait asked and whether it said nothing
 */
const answerOfStatus = (answer: ServiceAnswer, setUp: SetUp) => {
    const seconds = Number(answer.headers.get("retry-after") ?? "");
    const code =
        answer.headers.get("x-ms-error-code") ??
        Option.getOrUndefined(
            Option.map(decodeCode(new TextDecoder().decode(answer.body)), (decoded) => decoded.error.code),
        );
    return new Answer({
        status: answer.status,
        reason: reasonOf(answer.status),
        code,
        askedWait: seconds > 0 ? Math.ceil(seconds * 1000) : undefined,
        timedOut: false,
        silent: answer.body.byteLength === 0,
        setUp,
    });
};

/**
 * What a call that got no answer comes down to: a failed sign-in is `unauthorized`, anything else `unreachable`, and
 * one whose time ran out says so.
 * @param setUp what the call was sent with
 * @returns the answer for what the call threw; only the thrown error's name is read, never its message or request
 */
const answerOfThrown = (setUp: SetUp) => (error: unknown) => {
    const name = typeof error === "object" && error !== null && "name" in error ? error.name : undefined;
    return new Answer({
        status: undefined,
        reason:
            typeof name === "string" && (name.includes("Credential") || name.includes("Authentication"))
                ? "unauthorized"
                : "unreachable",
        code: undefined,
        askedWait: undefined,
        timedOut: name === "TimeoutError",
        silent: false,
        setUp,
    });
};

/**
 * Repeats a call under the shared interactive retry while the service is busy or does not answer; a refusal that needs
 * a person and any other answer end it at once.
 */
const patiently = retryPolicy<Answer>({
    preset: "interactive",
    askedWait: (answer) => answer.askedWait,
    worthRetrying: (answer) =>
        answer.reason === "throttled" ||
        (answer.reason === "unreachable" && (answer.status === undefined || answer.status >= 500)),
});

/**
 * Repeats a call that must not run twice only when the service refused it as busy, which it does before doing
 * anything; a call left unanswered may have been done, so it is never repeated.
 */
const onlyWhenThrottled = retryPolicy<Answer>({
    preset: "interactive",
    askedWait: (answer) => answer.askedWait,
    worthRetrying: (answer) => answer.reason === "throttled",
});

/** How long after a group becomes ready its orchestrator's role may take to hold: measured at up to about 60 seconds. */
const roleSettlesWithinMillis = 2 * 60 * 1000;

/**
 * The waits of a refusal, 5, 10, 15, 30 and 60 seconds, cut to what is left of the two minutes after the group became
 * ready; none are left for an older group.
 * @param leftMillis the time left of the two minutes
 * @returns the waits, whose sum never passes what is left
 */
const waitsWithin = (leftMillis: number) => {
    const waits: Duration.Duration[] = [];
    let left = leftMillis;
    for (const seconds of [5, 10, 15, 30, 60]) {
        if (left <= 0) {
            break;
        }
        waits.push(Duration.millis(Math.min(seconds * 1000, left)));
        left -= seconds * 1000;
    }
    return waits;
};

/**
 * Repeats a call refused with 403 only while two minutes have not passed since the group became ready, as a role that
 * has not yet taken hold, and never otherwise: a refusal of an older group is a wrong or missing role, told to the
 * caller at the first attempt. A refused call did nothing, so even one that must not run twice is repeated.
 * @param createdAt when the group became ready
 */
const untilRoleSettles =
    (createdAt: Date) =>
    <A, R>(operation: Effect.Effect<A, Answer, R>) =>
        Clock.currentTimeMillis.pipe(
            Effect.flatMap((now) => {
                const waits = waitsWithin(createdAt.getTime() + roleSettlesWithinMillis - now);
                return waits.length === 0
                    ? operation
                    : retryPolicy<Answer>({ waits, worthRetrying: (answer) => answer.status === 403 })(operation);
            }),
        );

/** The error codes with which the service says a sandbox is not running, or not there at all. */
const stoppedCodes: ReadonlySet<string> = new Set(["SandboxNotRunning", "SandboxNotFound"]);

/**
 * Whether an answer says the sandbox itself is not running: stopped (409) or gone (404), each by its code, which no
 * retry can change.
 * @param answer what the call came down to
 * @returns true for a stopped sandbox, false for an outage or a refusal
 */
const isStopped = (answer: Answer) =>
    (answer.status === 409 || answer.status === 404) && answer.code !== undefined && stoppedCodes.has(answer.code);

const isMissingFile = (answer: Answer) => answer.status === 404 && answer.code === "FileNotFound";

/**
 * The error a failed call becomes. A 401 with no body names what the call was set up with, since the service answers a
 * wrong version, route or token alike.
 * @param answer what the call came down to
 * @returns the error, with the fix for its reason
 */
const unavailable = (answer: Answer) =>
    answer.status === 401 && answer.silent
        ? new SandboxUnavailable({
              provider,
              reason: answer.reason,
              status: answer.status,
              fix: silentRefusalFix,
              detail: setUpSentence(answer.setUp),
          })
        : new SandboxUnavailable({ provider, reason: answer.reason, status: answer.status, fix: fixes[answer.reason] });

const unusable = (reason: UnavailableReason) => new SandboxUnavailable({ provider, reason, fix: fixes[reason] });

/** What the management service holds of a group: the address of its data plane. */
const decodeGroup = Schema.decodeUnknownOption(
    Schema.fromJsonString(Schema.Struct({ properties: Schema.Struct({ managementEndpoint: Schema.String }) })),
);

/** What the service holds of a sandbox, as its create answers it: every setting this layer asks for and reads back. */
const SandboxRecord = Schema.Struct({
    id: Schema.String,
    labels: Schema.optional(Schema.Record(Schema.String, Schema.String)),
    sourcesRef: Schema.Struct({ diskImage: Schema.Struct({ id: Schema.optional(Schema.String) }) }),
    resources: Schema.Struct({
        cpu: Schema.String,
        memory: Schema.String,
        disk: Schema.optional(Schema.String),
    }),
    // Required: an answer that does not say what ports and volumes the sandbox has is not read as none.
    ports: Schema.Array(Schema.Unknown),
    volumes: Schema.Array(Schema.Struct({ volumeName: Schema.String, mountpoint: Schema.String })),
    identity: Schema.optional(Schema.Unknown),
    egressPolicy: Schema.Struct({
        http: Schema.Struct({
            defaultAction: Schema.String,
            trafficInspection: Schema.String,
            rules: Schema.Array(Schema.Unknown),
        }),
    }),
});
const decodeRecord = Schema.decodeUnknownOption(Schema.fromJsonString(SandboxRecord));
const decodeId = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Struct({ id: Schema.String })));

const ShellAnswer = Schema.Struct({
    exitCode: Schema.Int,
    stdout: Schema.String,
    stderr: Schema.String,
    executionTimeMs: Schema.optional(Schema.Finite),
});
const decodeShell = Schema.decodeUnknownOption(Schema.fromJsonString(ShellAnswer));

const ListAnswer = Schema.Struct({
    entries: Schema.Array(Schema.Struct({ name: Schema.String, isDir: Schema.Boolean })),
});
const decodeList = Schema.decodeUnknownOption(Schema.fromJsonString(ListAnswer));

/** A secret's name as the service takes it: it is part of an address, so nothing else. */
const isSecretName = (name: string) => /^[A-Za-z0-9-]{1,64}$/.test(name);
/** The most bytes the service keeps of one secret's body. */
const maxSecretBytes = 25_600;
/** The key, inside a secret, that holds the header value a rule adds. */
const secretKey = "header";

/** An id of the image, a volume or a network connection: letters, digits and dashes. */
const isPlainId = (text: string) => /^[A-Za-z0-9-]{1,63}$/.test(text);
/** A folder a volume is mounted at: an absolute path of plain names. */
const isMountFolder = (folder: string) =>
    /^\/[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/.test(folder) && !folder.includes("..");

// The group's sandboxes, by their ids and the labels each carries, as a listing answers them.
const SandboxesAnswer = Schema.Struct({
    value: Schema.Array(
        Schema.Struct({ id: Schema.String, labels: Schema.optional(Schema.Record(Schema.String, Schema.String)) }),
    ),
});
const decodeSandboxes = Schema.decodeUnknownOption(Schema.fromJsonString(SandboxesAnswer));

/** The words that open the service's own note when it killed a command for its output. */
const outputKilledNote = "output exceeded";

/**
 * A command's argument quoted for the one shell line the service runs, so nothing in it is read by the shell.
 * @param argument one argument
 * @returns it in single quotes
 */
const quoted = (argument: string) => `'${argument.replaceAll("'", `'\\''`)}'`;

/**
 * The egress rule the service takes for an allowed host: a `Transform` that sets the header from a secret of the group,
 * named and never valued, for the host's one path and methods over HTTPS.
 * @param allowed the host
 * @param index its place in the policy, which names the rule
 * @returns the rule, in the service's spelling
 */
const ruleOf = (allowed: AllowedHost, index: number) => ({
    name: `rule-${String(index)}`,
    match: {
        host: allowed.host,
        path: allowed.path,
        methods: [...allowed.methods].toSorted(),
        scheme: "https",
    },
    action: {
        type: "Transform",
        headers: [
            {
                operation: "Set",
                name: allowed.header.name,
                valueRef: { secretRef: { secretId: allowed.header.secret, secretKey } },
            },
        ],
    },
});

const isObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * A rule as the service reports it, cut to the fields this layer sets, so a field the service adds does not count as a
 * difference and a field this layer sets is never missed.
 * @param rule the rule the service reports
 * @returns the fields compared, as one text
 */
const comparableRule = (rule: unknown) => {
    const match = isObject(rule) && isObject(rule.match) ? rule.match : {};
    const action = isObject(rule) && isObject(rule.action) ? rule.action : {};
    const headers = Array.isArray(action.headers) ? action.headers : [];
    return JSON.stringify({
        name: isObject(rule) ? rule.name : undefined,
        host: match.host,
        path: match.path,
        methods: Array.isArray(match.methods) ? match.methods.map(String).toSorted() : undefined,
        scheme: match.scheme,
        type: action.type,
        headers: headers.map((header) => {
            const set = isObject(header) ? header : {};
            const valueRef = isObject(set.valueRef) ? set.valueRef : {};
            const secretRef = isObject(valueRef.secretRef) ? valueRef.secretRef : {};
            return [set.operation, set.name, secretRef.secretId, secretRef.secretKey];
        }),
    });
};

/** The size the service takes: cores in thousandths, memory and disk in MiB. */
const resourcesOf = (asked: SandboxRequest) => ({
    cpu: `${String(asked.sandbox.cpuCores * 1000)}m`,
    memory: `${String(asked.sandbox.memoryGib * 1024)}Mi`,
    disk: `${String(asked.sandbox.diskGib * 1024)}Mi`,
});

/**
 * Whether what was asked can be sent at all: every id plain, the mount's folder absolute, and every rule naming its
 * secret plainly. The labels are held to the labelling rule apart.
 * @param asked what to make
 * @returns true when it can be sent
 */
const isSendable = (asked: SandboxRequest) =>
    isPlainId(asked.diskImage) &&
    (asked.network === undefined || isPlainId(asked.network)) &&
    (asked.mount === undefined || (isPlainId(asked.mount.volume) && isMountFolder(asked.mount.folder))) &&
    asked.sandbox.hosts.every((allowed) => isSecretName(allowed.header.secret));

/**
 * The body of the create call: the image, size, labels, network connection, mount and the egress policy, outbound
 * traffic open with a rule for each allowed host, which the service sets only at create. No lifetime is sent: a sandbox
 * lasts until it is deleted.
 * @param asked what to make
 * @param labels its labels
 * @returns the body, in the service's spelling
 */
const createBodyOf = (asked: SandboxRequest, labels: Labels) => ({
    sourcesRef: { diskImage: { id: asked.diskImage } },
    resources: resourcesOf(asked),
    labels: { ...labels },
    egressPolicy: { defaultAction: "Allow", trafficInspection: "Full", rules: asked.sandbox.hosts.map(ruleOf) },
    ...(asked.network === undefined ? {} : { vnetConnectionName: asked.network }),
    ...(asked.mount === undefined
        ? {}
        : { volumes: [{ volumeName: asked.mount.volume, mountpoint: asked.mount.folder }] }),
});

/**
 * How many settings the service reports that differ from what was asked: the default action, the inspection, each rule
 * by its place, any port, any identity, the image, each label, the mount and the size.
 * @param asked what was asked for
 * @param labels the labels it was asked with
 * @param read what the service reports
 * @returns the count; none means the sandbox is as asked
 */
const differencesOf = (asked: SandboxRequest, labels: Labels, read: typeof SandboxRecord.Type) => {
    const wanted = asked.sandbox.hosts.map((allowed, index) => comparableRule(ruleOf(allowed, index)));
    const reported = read.egressPolicy.http.rules.map(comparableRule);
    const places = Math.max(wanted.length, reported.length);
    let differences = 0;
    for (let place = 0; place < places; place += 1) {
        differences += wanted[place] === reported[place] ? 0 : 1;
    }
    differences += read.egressPolicy.http.defaultAction.toLowerCase() === "allow" ? 0 : 1;
    differences += read.egressPolicy.http.trafficInspection.toLowerCase() === "full" ? 0 : 1;
    differences += read.ports.length === 0 ? 0 : 1;
    differences +=
        read.identity === undefined ||
        read.identity === null ||
        (isObject(read.identity) && String(read.identity.type).toLowerCase() === "none")
            ? 0
            : 1;
    differences += read.sourcesRef.diskImage.id === asked.diskImage ? 0 : 1;
    differences += Object.entries(labels).filter(([name, value]) => read.labels?.[name] !== value).length;
    const mounts = read.volumes.map((volume) => `${volume.volumeName} ${volume.mountpoint}`);
    const mount = asked.mount === undefined ? [] : [`${asked.mount.volume} ${asked.mount.folder}`];
    differences += JSON.stringify(mounts) === JSON.stringify(mount) ? 0 : 1;
    const size = resourcesOf(asked);
    differences += read.resources.cpu === size.cpu && read.resources.memory === size.memory ? 0 : 1;
    differences += read.resources.disk === undefined || read.resources.disk === size.disk ? 0 : 1;
    return differences;
};

/**
 * The provider for one customer's sandbox group, at its data plane. Every address it calls is under that group, so a
 * sandbox is made in that group and no other.
 * @param group the group's id, which `isSandboxGroupId` accepted
 * @param dataPlane the group's data plane address, which `isSandboxDataPlaneAddress` accepted
 * @param createdAt when the group became ready; a refusal is retried only in the two minutes after
 * @param http sends one request, signed in as the orchestrator
 * @returns the sandbox operations of that group
 */
const makeAzureSandboxService = (
    group: string,
    dataPlane: string,
    createdAt: Date,
    http: ServiceHttp,
): SandboxProvider => {
    const [, , subscription = "", , resourceGroup = "", , , , name = ""] = group.split("/");
    const base = `${dataPlane}/subscriptions/${subscription}/resourceGroups/${resourceGroup}/sandboxGroups/${name}`;
    const urlOf = (tail: string, query: Readonly<Record<string, string>> = {}) =>
        `${base}${tail}?${new URLSearchParams({ "api-version": sandboxDataPlaneVersion, ...query }).toString()}`;
    /**
     * Runs one request, keeping only the answer's status, code and wait, and repeats it while that is worth it and the
     * call may run twice; once the retry gives up it fails with the last answer, as an unrepeated call would.
     */
    const call = (
        route: string,
        request: Omit<ServiceRequest, "timeoutMillis" | "plane"> & {
            readonly timeoutMillis?: number;
            readonly once?: boolean;
        },
    ) => {
        const setUp: SetUp = { version: sandboxDataPlaneVersion, route, audience: sandboxDataPlaneAudience };
        const lastOf = (gaveUp: RetryGaveUp) =>
            gaveUp.last instanceof Answer ? gaveUp.last : answerOfThrown(setUp)(gaveUp.last);
        return Effect.tryPromise({
            try: () =>
                http({
                    method: request.method,
                    url: request.url,
                    plane: "sandboxes",
                    ...(request.body === undefined ? {} : { body: request.body }),
                    ...(request.bytes === undefined ? {} : { bytes: request.bytes }),
                    wants: request.wants,
                    maxBytes: request.maxBytes,
                    timeoutMillis: request.timeoutMillis ?? answerWithinMillis,
                }),
            catch: answerOfThrown(setUp),
        }).pipe(
            Effect.flatMap((answer) =>
                answer.status >= 200 && answer.status < 300
                    ? Effect.succeed(answer)
                    : Effect.fail(answerOfStatus(answer, setUp)),
            ),
            untilRoleSettles(createdAt),
            Effect.mapError((failure) => (failure instanceof RetryGaveUp ? lastOf(failure) : failure)),
            request.once === true ? onlyWhenThrottled : patiently,
            Effect.mapError((failure) => (failure instanceof RetryGaveUp ? lastOf(failure) : failure)),
        );
    };
    const text = (answer: ServiceAnswer) => new TextDecoder().decode(answer.body);
    const stoppedOr =
        (sandbox: SandboxHandle) =>
        (failed: Answer): SandboxStopped | SandboxUnavailable =>
            isStopped(failed) ? new SandboxStopped({ sandbox: sandbox.id }) : unavailable(failed);
    const stoppedMissingOr =
        (sandbox: SandboxHandle) =>
        (failed: Answer): SandboxStopped | FileNotFound | SandboxUnavailable =>
            isMissingFile(failed) ? new FileNotFound() : stoppedOr(sandbox)(failed);

    const remove = Effect.fn("Sandboxes.delete")(function* (sandbox: SandboxHandle) {
        yield* Effect.annotateCurrentSpan({ "sandbox.id": sandbox.id });
        // A DELETE, never a stop or a suspend: a suspended sandbox keeps its memory, a stopped one its disk. The service
        // answers 204 for one already gone, and a 404 is taken alike.
        yield* call("DELETE sandboxes/{id}", {
            method: "DELETE",
            url: urlOf(`/sandboxes/${encodeURIComponent(sandbox.id)}`),
            wants: "json",
            maxBytes: 64 * 1024,
        }).pipe(
            Effect.catchIf(
                (answer) => answer.status === 404,
                () => Effect.void,
            ),
            Effect.mapError(unavailable),
            Effect.asVoid,
        );
    });

    const create = Effect.fn("Sandboxes.create")(function* (asked: SandboxRequest, labels: Labels) {
        yield* guardRails
            .checkResource({
                kind: "sandbox",
                tags: labels,
                belongsTo: { kind: "organization", id: asked.sandbox.organizationId },
            })
            .pipe(Effect.mapError((refused) => new SandboxRefused({ rule: refused.rule, detail: refused.detail })));
        yield* Effect.annotateCurrentSpan({
            "sandbox.hosts": asked.sandbox.hosts.length,
            "organization.id": asked.sandbox.organizationId,
        });
        if (!isSendable(asked)) {
            return yield* unusable("misconfigured");
        }
        // The service picks the id, so a create is never repeated: one that went unanswered is found by its labels.
        // Every create is capped, since a mount that cannot reach its store hangs instead of failing.
        const answer = yield* call("POST sandboxes", {
            method: "POST",
            url: urlOf("/sandboxes"),
            body: createBodyOf(asked, labels),
            wants: "json",
            maxBytes: 1024 * 1024,
            timeoutMillis: mountWithinSeconds * 1000,
            once: true,
        }).pipe(
            Effect.mapError((failed) =>
                failed.code === "SubnetExhausted"
                    ? new SandboxRefused({
                          rule: "subnet-full",
                          detail: "no address is left in the organization's subnet",
                      })
                    : failed.timedOut && asked.mount !== undefined
                      ? new MountTimedOut({ limitSeconds: mountWithinSeconds })
                      : unavailable(failed),
            ),
        );
        const made = decodeId(text(answer));
        if (made._tag === "None") {
            return yield* unusable("misconfigured");
        }
        const handle: SandboxHandle = { id: made.value.id };
        yield* Effect.annotateCurrentSpan({ "sandbox.id": handle.id });
        // Nothing runs until what the service holds equals what was asked; the service drops a field it does not know
        // without a word, so the answer is read rather than trusted. If it differs, the sandbox is deleted at once.
        const read = decodeRecord(text(answer));
        if (read._tag === "None") {
            yield* Effect.ignore(remove(handle));
            return yield* unusable("misconfigured");
        }
        const differences = differencesOf(asked, labels, read.value);
        if (differences > 0) {
            yield* Effect.ignore(remove(handle));
            return yield* new PolicyNotApplied({ sandbox: handle.id, differences });
        }
        return handle;
    });

    const run = Effect.fn("Sandboxes.run")(function* (sandbox: SandboxHandle, command: readonly string[]) {
        yield* Effect.annotateCurrentSpan({ "sandbox.id": sandbox.id, "sandbox.arguments": command.length });
        // One shell line, never repeated: the command may have started even when no answer came.
        const answer = yield* call("POST sandboxes/{id}/executeShellCommand", {
            method: "POST",
            url: urlOf(`/sandboxes/${encodeURIComponent(sandbox.id)}/executeShellCommand`),
            body: { command: command.map(quoted).join(" ") },
            wants: "json",
            timeoutMillis: commandAnswerWithinMillis,
            // The output and the envelope, with room for the escapes of a binary output.
            maxBytes: 8 * maxCommandOutputBytes,
            once: true,
        }).pipe(Effect.mapError(stoppedOr(sandbox)));
        if (answer.truncated) {
            return yield* new ResponseTooLarge({ limitBytes: maxCommandOutputBytes });
        }
        const decoded = decodeShell(text(answer));
        if (decoded._tag === "None") {
            return yield* unusable("misconfigured");
        }
        const { exitCode, stdout, stderr, executionTimeMs } = decoded.value;
        // Past 1 MiB the service keeps the first MiB, kills the command and says so; what is left is not relied on.
        if (
            (exitCode === 137 && stderr.includes(outputKilledNote)) ||
            Buffer.byteLength(stdout) > maxCommandOutputBytes
        ) {
            return yield* new ResponseTooLarge({ limitBytes: maxCommandOutputBytes });
        }
        // At 600 seconds the service ends the call with 137 and nothing printed while the command goes on.
        if (exitCode === 137 && stdout === "" && stderr === "" && (executionTimeMs ?? 0) >= commandCallSeconds * 1000) {
            return { state: "still running" } satisfies CommandResult;
        }
        return { state: "finished", exitCode, stdout, stderr } satisfies CommandResult;
    });

    const writeFile = Effect.fn("Sandboxes.writeFile")(function* (
        sandbox: SandboxHandle,
        path: string,
        bytes: Uint8Array,
    ) {
        yield* Effect.annotateCurrentSpan({ "sandbox.id": sandbox.id, "sandbox.bytes": bytes.byteLength });
        if (bytes.byteLength > maxFileWriteBytes) {
            return yield* new FileTooLarge({ limitBytes: maxFileWriteBytes });
        }
        yield* call("POST sandboxes/{id}/files", {
            method: "POST",
            url: urlOf(`/sandboxes/${encodeURIComponent(sandbox.id)}/files`, { path, createDirs: "true" }),
            bytes,
            wants: "json",
            maxBytes: 64 * 1024,
            // A file of 1 GB is given the time it takes to send.
            timeoutMillis: answerWithinMillis + Math.ceil(bytes.byteLength / (1024 * 1024)) * 1000,
        }).pipe(
            Effect.mapError((failed) =>
                failed.status === 413
                    ? new FileTooLarge({ limitBytes: maxFileWriteBytes })
                    : stoppedOr(sandbox)(failed),
            ),
        );
    });

    const readFile = Effect.fn("Sandboxes.readFile")(function* (sandbox: SandboxHandle, path: string) {
        yield* Effect.annotateCurrentSpan({ "sandbox.id": sandbox.id });
        // The bytes are read as bytes and never decoded as text, which would corrupt a binary file.
        const answer = yield* call("GET sandboxes/{id}/files", {
            method: "GET",
            url: urlOf(`/sandboxes/${encodeURIComponent(sandbox.id)}/files`, { path }),
            wants: "bytes",
            maxBytes: maxFileBytes,
        }).pipe(Effect.mapError(stoppedMissingOr(sandbox)));
        if (answer.truncated) {
            return yield* new ResponseTooLarge({ limitBytes: maxFileBytes });
        }
        return answer.body;
    });

    const listFolder = Effect.fn("Sandboxes.listFolder")(function* (sandbox: SandboxHandle, path: string) {
        yield* Effect.annotateCurrentSpan({ "sandbox.id": sandbox.id });
        const answer = yield* call("GET sandboxes/{id}/files/list", {
            method: "GET",
            url: urlOf(`/sandboxes/${encodeURIComponent(sandbox.id)}/files/list`, { path }),
            wants: "json",
            maxBytes: 4 * 1024 * 1024,
        }).pipe(Effect.mapError(stoppedMissingOr(sandbox)));
        const decoded = decodeList(text(answer));
        if (decoded._tag === "None") {
            return yield* unusable("misconfigured");
        }
        return decoded.value.entries.map((entry): FolderEntry => ({
            name: entry.name,
            kind: entry.isDir ? "folder" : "file",
        }));
    });

    const putSecret = Effect.fn("Sandboxes.putSecret")(function* (secret: RunSecret) {
        const body = { values: { [secretKey]: Redacted.value(secret.value) } };
        if (!isSecretName(secret.name) || JSON.stringify(body).length > maxSecretBytes) {
            return yield* unusable("misconfigured");
        }
        // The value is in the request's body only, and a failure keeps only the status, so it is never logged.
        yield* call("PUT secrets/{id}", {
            method: "PUT",
            url: urlOf(`/secrets/${secret.name}`),
            body,
            wants: "json",
            maxBytes: 64 * 1024,
        }).pipe(Effect.mapError(unavailable), Effect.asVoid);
    });

    const deleteSecret = Effect.fn("Sandboxes.deleteSecret")(function* (secretName: string) {
        if (!isSecretName(secretName)) {
            return yield* unusable("misconfigured");
        }
        yield* call("DELETE secrets/{id}", {
            method: "DELETE",
            url: urlOf(`/secrets/${secretName}`),
            wants: "json",
            maxBytes: 64 * 1024,
        }).pipe(
            Effect.catchIf(
                (answer) => answer.status === 404,
                () => Effect.void,
            ),
            Effect.mapError(unavailable),
            Effect.asVoid,
        );
    });

    const listLabelled = Effect.fn("Sandboxes.listLabelled")(function* (label: IdLabel, id: string) {
        // The service filters by the label, and the answer is filtered here again, so a service that ignored the filter
        // could never answer another Run's or organization's sandbox.
        const answer = yield* call("GET sandboxes", {
            method: "GET",
            url: urlOf("/sandboxes", { labels: `${labelNames[label]}=${id}` }),
            wants: "json",
            maxBytes: 4 * 1024 * 1024,
        }).pipe(Effect.mapError(unavailable));
        const decoded = decodeSandboxes(text(answer));
        if (decoded._tag === "None") {
            return yield* unusable("misconfigured");
        }
        const held = decoded.value.value;
        yield* Effect.annotateCurrentSpan({ "sandbox.count": held.length });
        return {
            sandboxes: held.filter((each) => each.labels?.[labelNames[label]] === id).map((each) => each.id),
        } satisfies LabelledResources;
    });

    return { create, run, writeFile, readFile, listFolder, delete: remove, putSecret, deleteSecret, listLabelled };
};

/**
 * Opens one customer's sandbox group: reads the address of its data plane from Azure's management service, accepts it
 * only when it is the service's own regional host, and gives the provider that calls it.
 * @param group the group's id, which `isSandboxGroupId` accepted
 * @param createdAt when the group became ready; a refusal is retried only in the two minutes after
 * @param http sends one request, signed in as the orchestrator
 * @returns the sandbox operations of that group, or `SandboxUnavailable`
 */
export const openAzureSandboxGroup = (group: string, createdAt: Date, http: ServiceHttp) => {
    const setUp: SetUp = {
        version: sandboxServiceVersion,
        route: "GET sandboxGroups/{name}",
        audience: managementHost,
    };
    const lastOf = (gaveUp: RetryGaveUp) =>
        gaveUp.last instanceof Answer ? gaveUp.last : answerOfThrown(setUp)(gaveUp.last);
    return Effect.tryPromise({
        try: () =>
            http({
                method: "GET",
                url: `${managementHost}${group}?${new URLSearchParams({ "api-version": sandboxServiceVersion }).toString()}`,
                plane: "management",
                wants: "json",
                maxBytes: 64 * 1024,
                timeoutMillis: answerWithinMillis,
            }),
        catch: answerOfThrown(setUp),
    }).pipe(
        Effect.flatMap((answer) =>
            answer.status >= 200 && answer.status < 300
                ? Effect.succeed(answer)
                : Effect.fail(answerOfStatus(answer, setUp)),
        ),
        untilRoleSettles(createdAt),
        Effect.mapError((failure) => (failure instanceof RetryGaveUp ? lastOf(failure) : failure)),
        patiently,
        Effect.mapError((failure) =>
            failure instanceof RetryGaveUp ? unavailable(lastOf(failure)) : unavailable(failure),
        ),
        Effect.flatMap((answer) => {
            const decoded = decodeGroup(new TextDecoder().decode(answer.body));
            return decoded._tag === "Some" && isSandboxDataPlaneAddress(decoded.value.properties.managementEndpoint)
                ? Effect.succeed(
                      makeAzureSandboxService(group, decoded.value.properties.managementEndpoint, createdAt, http),
                  )
                : Effect.fail(unusable("misconfigured"));
        }),
        Effect.withSpan("Sandboxes.open"),
    );
};

/**
 * Sends a request to the service with a bearer token for its plane, reading at most the answer's `maxBytes`. The
 * service's own redirects are refused, so the token goes to the address asked and nowhere else, and a call not answered
 * within its `timeoutMillis` is aborted; the runtime's own idle limit is turned off, so it never ends a command call
 * the service is still holding.
 * @param token reads a token for a plane
 * @returns the function the provider sends through
 */
export const serviceHttpOf =
    (token: (plane: ServicePlane) => Promise<string>): ServiceHttp =>
    async (request) => {
        const sends =
            request.bytes === undefined
                ? request.body === undefined
                    ? {}
                    : { body: JSON.stringify(request.body), type: "application/json" }
                : { body: request.bytes, type: "application/octet-stream" };
        const response = await fetch(request.url, {
            method: request.method,
            redirect: "error",
            signal: AbortSignal.timeout(request.timeoutMillis),
            timeout: false,
            headers: {
                authorization: `Bearer ${await token(request.plane)}`,
                accept: request.wants === "bytes" ? "application/octet-stream" : "application/json",
                ...("type" in sends ? { "content-type": sends.type } : {}),
            },
            ...("body" in sends ? { body: sends.body } : {}),
        });
        const chunks: Uint8Array[] = [];
        let read = 0;
        let truncated = false;
        const reader = response.body?.getReader();
        while (reader !== undefined) {
            const next: { readonly done: boolean; readonly value?: unknown } = await reader.read();
            if (next.done || !(next.value instanceof Uint8Array)) {
                break;
            }
            read += next.value.byteLength;
            chunks.push(next.value);
            if (read > request.maxBytes) {
                truncated = true;
                await reader.cancel();
                break;
            }
        }
        return {
            status: response.status,
            headers: response.headers,
            body: new Uint8Array(Buffer.concat(chunks).subarray(0, request.maxBytes)),
            truncated,
        };
    };
