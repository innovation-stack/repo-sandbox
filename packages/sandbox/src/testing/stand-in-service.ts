import type { ServiceAnswer, ServiceHttp, ServiceRequest } from "../providers/azure-sandbox-service";
import { answerOf, recorded } from "./recorded";

// Azure's sandbox service as a stand-in, for the tests of a layer that opens sandboxes through `SandboxesAt`. It keeps
// the sandboxes, secrets and files of every group it is asked about, and answers each call in the envelope the real
// service was recorded answering it with: a sandbox is read back as it was asked, as the real one does.

const version = "@2026-09-01-preview";

/** The data plane every group of the stand-in reports. */
export const standInDataPlane = "https://management.centralindia.azuredevcompute.io";

/** What the stand-in holds of one sandbox: its group's name and the body it was made with. */
export type KeptSandbox = { readonly group: string; readonly asked: CreateBody };

/** The body of a create, as this layer sends it. */
export type CreateBody = {
    readonly labels?: Readonly<Record<string, string>>;
    readonly sourcesRef: { readonly diskImage: { readonly id?: string } };
    readonly resources: { readonly cpu: string; readonly memory: string; readonly disk?: string };
    readonly volumes?: readonly { readonly volumeName: string; readonly mountpoint: string }[];
    readonly egressPolicy: {
        readonly defaultAction: string;
        readonly trafficInspection: string;
        readonly rules: readonly Rule[];
    };
};

/** One egress rule, as this layer sends it. */
export type Rule = {
    readonly name: string;
    readonly match: { readonly host: string; readonly path?: string; readonly methods: readonly string[] };
    readonly action: {
        readonly type: string;
        readonly headers?: readonly {
            readonly name: string;
            readonly valueRef: { readonly secretRef: { readonly secretId: string; readonly secretKey: string } };
        }[];
    };
};

/** What a command answers: its exit code and what it printed. */
export type CommandAnswer = { readonly exitCode: number; readonly stdout: string; readonly stderr: string };

const groupOf = (path: string) => /\/sandboxGroups\/([^/]+)/.exec(path)?.[1] ?? "";

/**
 * A stand-in for the service.
 * @param answerCommand what a command answers; by default it finishes with nothing printed
 * @returns the stand-in's `http`, and what it was sent and holds: requests, sandboxes, secrets, files and commands
 */
export const standInService = (
    answerCommand: (command: string) => CommandAnswer = () => ({ exitCode: 0, stdout: "", stderr: "" }),
) => {
    const requests: ServiceRequest[] = [];
    const sandboxes = new Map<string, KeptSandbox>();
    const secrets = new Map<string, string>();
    const files = new Map<string, Uint8Array>();
    const commands: string[] = [];
    const referenced = (name: string) =>
        [...sandboxes.values()].some((kept) =>
            kept.asked.egressPolicy.rules.some((rule) =>
                (rule.action.headers ?? []).some((header) => header.valueRef.secretRef.secretId === name),
            ),
        );
    const answer = (request: ServiceRequest): ServiceAnswer => {
        const url = new URL(request.url);
        const path = url.pathname;
        if (url.origin === "https://management.azure.com") {
            const group = recorded("arm-sandbox-group/get@2026-07-01");
            return answerOf(group, group.response.body, { "https://<DATA_PLANE_HOST>": standInDataPlane });
        }
        const secret = /\/secrets\/([^/]+)$/.exec(path);
        if (secret !== null) {
            const name = secret[1] ?? "";
            if (request.method === "PUT") {
                const values = (request.body as { values: Record<string, string> }).values;
                secrets.set(name, Object.values(values)[0] ?? "");
                return answerOf(recorded(`secrets/put-new${version}`), undefined, { "r-s9-1-1": name });
            }
            if (request.method === "DELETE") {
                if (referenced(name)) {
                    return answerOf(recorded(`secrets/delete-referenced-by-running-sandbox${version}`));
                }
                secrets.delete(name);
                return answerOf(recorded(`secrets/delete${version}`));
            }
            // The layer never reads a secret back, so any other call on one is answered as for a secret not held.
            return answerOf(recorded(`secrets/delete-missing${version}`));
        }
        const [, id = "", tail = ""] = /\/sandboxes(?:\/([^/]+))?(\/.*)?$/.exec(path) ?? [];
        const group = groupOf(path);
        if (id === "" && request.method === "GET") {
            // The service filters a listing by `name=value`; the stand-in does too, within the group asked.
            const [name = "", value = ""] = (url.searchParams.get("labels") ?? "").split("=");
            const listed = recorded(`sandbox-list/by-label${version}`);
            const [shape] = (listed.response.body as { value: Record<string, unknown>[] }).value;
            const held = [...sandboxes.entries()].filter(
                ([, kept]) => kept.group === group && (name === "" || kept.asked.labels?.[name] === value),
            );
            return answerOf(listed, {
                value: held.map(([made, kept]) => ({ ...shape, id: made, labels: kept.asked.labels ?? {} })),
            });
        }
        if (id === "" && request.method === "POST") {
            const asked = request.body as CreateBody;
            const made = crypto.randomUUID();
            sandboxes.set(made, { group, asked });
            const shape = recorded(`sandbox-create/with-egress-policy-and-secret${version}`);
            const envelope = shape.response.body as Record<string, unknown>;
            const http = {
                defaultAction: asked.egressPolicy.defaultAction,
                hostRules: [],
                rules: asked.egressPolicy.rules,
                trafficInspection: asked.egressPolicy.trafficInspection,
                enforcementMode: "Enforced",
            };
            return answerOf(shape, {
                ...envelope,
                id: made,
                labels: asked.labels ?? {},
                sourcesRef: { diskImage: { id: asked.sourcesRef.diskImage.id, isPublic: false } },
                resources: {
                    cpu: asked.resources.cpu,
                    memory: asked.resources.memory,
                    disk: asked.resources.disk ?? "10240Mi",
                },
                volumes: (asked.volumes ?? []).map((volume) => ({ ...volume, readOnly: false })),
                egressPolicy: { http, ...http },
            });
        }
        if (tail === "" && request.method === "DELETE") {
            const held = sandboxes.delete(id);
            return answerOf(recorded(`sandbox-delete/${held ? "ok" : "missing"}${version}`));
        }
        if (!sandboxes.has(id)) {
            return answerOf(recorded(`exec/missing-sandbox${version}`));
        }
        if (tail === "/executeShellCommand") {
            const command = (request.body as { command: string }).command;
            commands.push(command);
            return answerOf(recorded(`exec/success${version}`), { ...answerCommand(command), executionTimeMs: 1 });
        }
        const at = `${id}:${url.searchParams.get("path") ?? ""}`;
        if (tail === "/files" && request.method === "POST") {
            files.set(at, request.bytes ?? new Uint8Array());
            return answerOf(recorded(`files-put/small${version}`), {
                success: true,
                bytesWritten: request.bytes?.byteLength ?? 0,
            });
        }
        if (tail === "/files") {
            const held = files.get(at);
            return held === undefined
                ? answerOf(recorded(`files-get/missing${version}`))
                : { ...answerOf(recorded(`files-get/bytes${version}`)), body: held };
        }
        return answerOf(recorded(`files-list/missing${version}`));
    };
    const http: ServiceHttp = (request) => {
        requests.push(request);
        return Promise.resolve(answer(request));
    };
    return { http, requests, sandboxes, secrets, files, commands };
};
