import { Effect, Redacted, Schema } from "effect";
import { ApplicationSettingInvalid } from "../application-setting/errors";
import { ModelSetting } from "../application-setting/model";
import type { OrganizationConfiguration } from "../organization/model";
import { RepositoryNotCloned, RunHostRepeated, RunIdInvalid, WorkspaceNotLaidOut } from "./errors";
import { AllowedHost, AnalysisRequest, Sandbox, Workspace } from "./model";

/** The labels that point at what a sandbox or a volume belongs to, by the name each carries; every value is an id. */
export const labelNames = {
    organization: "repo-sandbox-organization",
    project: "repo-sandbox-project",
    run: "repo-sandbox-run",
    action: "repo-sandbox-action",
    imageRelease: "repo-sandbox-image-release",
} as const;

/** What a label points at. */
export type IdLabel = keyof typeof labelNames;

/** The ids a resource is labelled with, each where it applies. */
export type LabelIds = Readonly<Partial<Record<IdLabel, string>>>;

/** The labels a resource carries, by name, as a request sends them. */
export type Labels = Readonly<Record<string, string>>;

/**
 * The labels a sandbox carries: one for each id given, by the name the label has. Every provider is given these, so a
 * Run's sandbox is found by its run label whichever cloud holds it.
 * @param ids the ids the sandbox points at
 * @returns the labels to send
 */
export const labelsOf = (ids: LabelIds): Labels => {
    const labels: Record<string, string> = {};
    for (const [label, name] of Object.entries(labelNames) as [IdLabel, string][]) {
        const id = ids[label];
        if (id !== undefined) {
            labels[name] = id;
        }
    }
    return labels;
};

/** The host a Run's repository is cloned from; the only code host the product speaks to for now. */
export const gitHubHost = "github.com";

/**
 * The rules that let a Sandbox clone repositories over HTTPS from GitHub: for each, git's two requests to read it,
 * `GET <repository>/info/refs` and `POST <repository>/git-upload-pack`, each adding an `Authorization` header carried
 * from the one named secret, since a request carries one such header and so one credential serves every repository of
 * the Run. The Sandbox never holds the clone token. Outbound traffic is open, so the rules only add the header, and only
 * on those paths. None lets anything be pushed: the clone token has no write permission.
 * @param secret the name of the secret that holds the whole header value
 * @param repositories the repositories' paths on GitHub as the clone addresses spell them, such as `/acme/shop.git`
 * @returns the two allowed hosts of each repository, in the order given, the reference list first
 */
export const gitHubCloneHosts = (secret: string, repositories: readonly string[]): readonly AllowedHost[] =>
    repositories.flatMap((repository) => [
        AllowedHost.make({
            host: gitHubHost,
            path: `${repository}/info/refs`,
            methods: ["GET"],
            header: { name: "Authorization", secret },
        }),
        AllowedHost.make({
            host: gitHubHost,
            path: `${repository}/git-upload-pack`,
            methods: ["POST"],
            header: { name: "Authorization", secret },
        }),
    ]);

/** The folder every Run's workspace is made in, inside its sandbox. */
export const workspacesFolder = "/work";

/** Where the organization's disk image holds the release's code-analysis skill; the release's Dockerfile puts it there. */
export const releasedSkillFolder = "/opt/repo-sandbox/skills/code-analysis";

const idShape = /^[A-Za-z0-9-]{1,36}$/;

/**
 * The folder of a Run's workspace, by the one rule: the organization's id, the project's id and the Run's id, joined by
 * dashes, inside the workspaces folder. It is made from ids alone, so it holds nothing a customer typed, and the same
 * Run always has the same one.
 * @param ids the three ids, each letters, digits and dashes, at most 36
 * @returns the workspace, or `WorkspaceNotLaidOut` with the fault `id invalid` when an id is not of that shape
 */
export const workspaceOf = (ids: { readonly organization: string; readonly project: string; readonly run: string }) =>
    [ids.organization, ids.project, ids.run].every((id) => idShape.test(id))
        ? Effect.succeed(Workspace.make(`${workspacesFolder}/${ids.organization}-${ids.project}-${ids.run}`))
        : Effect.fail(new WorkspaceNotLaidOut({ fault: "id invalid" }));

/**
 * Where the release's skill sits in a workspace, under its agents folder.
 * @param workspace the Run's workspace
 * @returns the skill's folder
 */
export const skillFolderOf = (workspace: typeof Workspace.Type) => `${workspace}/.agents/skills/code-analysis`;

// Each step of the layout script ends it with a code of its own, so a failure names the step and nothing else.
const layoutScript = [
    'skills="$2/.agents/skills"',
    'mkdir -p "$skills" || exit 10',
    '[ -d "$1" ] || exit 11',
    'if [ ! -d "$skills/code-analysis" ]; then',
    '    rm -rf "$skills/.code-analysis.copying"',
    '    { cp -R "$1" "$skills/.code-analysis.copying" && mv "$skills/.code-analysis.copying" "$skills/code-analysis"; } || exit 12',
    "fi",
    'diff -r "$1" "$skills/code-analysis" > /dev/null 2>&1 || exit 13',
].join("\n");

/**
 * The command that lays a Run's workspace out in its sandbox: the workspace folder, and in it the release's skill under
 * `.agents/skills/code-analysis`, copied whole from the disk image and then compared with it. Run again it changes
 * nothing: a skill folder that is there is never copied over or beside, and a copy that was cut short is never taken for
 * the skill, since it is made under another name and moved into place only once complete.
 * @param workspace the Run's workspace
 * @returns the program and its arguments
 */
export const layOutCommandOf = (workspace: typeof Workspace.Type): readonly string[] => [
    "sh",
    "-c",
    layoutScript,
    "sh",
    releasedSkillFolder,
    workspace,
];

/**
 * Where a Run's analysis request is written: in the workspace's agents folder, beside the skill, and never inside a
 * repository.
 * @param workspace the Run's workspace
 * @returns the request's path
 */
export const analysisRequestPathOf = (workspace: typeof Workspace.Type) => `${workspace}/.agents/analysis-request.md`;

// The folder the analysis is kept in: beside the skill, so no repository folder, whose names never start with `.agents`, holds it.
const analysisFolderOf = (workspace: typeof Workspace.Type) => `${workspace}/.agents/analysis`;

const leftOutReason = "Excluded from the analysis by the project";

// The request's `ignore` reads a leave-out line as a `.gitignore` pattern, after the request's own reader has cut the line
// at its first `: `, taken out every `<!--` comment and trimmed its ends. A path is written so that all of them read exactly
// its characters: every whitespace character (the `\s` of JavaScript, which the reader's `trim()` and `ignore` both strip,
// a no-break space and U+3000 among them) and a `<` as a one-character class, which neither cuts nor opens a comment, `*`
// as an escaped class, and `[` and `\` escaped. The pattern always starts with `/`, so a leading `!` or `#` is a plain character. `?`
// cannot be written as itself, since `ignore` reads every `?` as any one character, so it is kept: it leaves out that
// path and the siblings that differ from it in that character alone.
const writtenAs: Readonly<Record<string, string>> = { "\\": "\\\\", "[": "\\[", "*": "[\\*]" };
const patternOfPath = (path: string) =>
    path.replace(/[\\[*<\s]/g, (character) => writtenAs[character] ?? `[${character}]`);

/** One cloned repository of a Run's workspace with the paths of it a person excluded. */
export type RepositoryToAnalyse = {
    /** The repository's folder, inside the workspace, as `repositoryFoldersOf` gives it. */
    readonly folder: string;
    /** The repository's excluded paths from its root, each a file or a folder, in no order. */
    readonly excluded: readonly string[];
};

/**
 * The analysis request of a Run's workspace: each cloned repository as a source folder, the folder the analysis is kept
 * in, and for each excluded path one rule leaving out exactly that file or folder of its own repository, with a reason.
 * The skill matches a rule against paths from the one source folder, or from the workspace when there are several, so
 * a rule starts with the repository's folder only when there are several. The text holds no more than the folders and
 * paths it was given, so it is never passed to a span or a log.
 * @param workspace the Run's workspace
 * @param repositories the cloned repositories, at least one, each with its excluded paths
 * @returns the request's text; with no excluded path it leaves nothing out
 */
export const analysisRequestOf = (workspace: typeof Workspace.Type, repositories: readonly RepositoryToAnalyse[]) => {
    const several = repositories.length > 1;
    const rules = repositories.flatMap(({ folder, excluded }) =>
        excluded.map(
            (path) =>
                `- /${several ? `${folder.slice(workspace.length + 1)}/` : ""}${patternOfPath(path)}: ${leftOutReason}`,
        ),
    );
    return AnalysisRequest.make(
        [
            "# Analysis request",
            "",
            "## Output Root",
            "",
            `- ${analysisFolderOf(workspace)}`,
            "",
            "## Source Roots",
            "",
            ...repositories.map(({ folder }) => `- ${folder}`),
            "",
            "## Leave Out",
            "",
            ...rules,
            "",
        ].join("\n"),
    );
};

/**
 * What a layout command's end means.
 * @param exitCode the code the layout command ended with
 * @returns the fault of the step that failed
 */
export const workspaceFaultOf = (exitCode: number) =>
    exitCode === 10
        ? "folder not made"
        : exitCode === 11
          ? "skill missing"
          : exitCode === 12
            ? "skill not copied"
            : exitCode === 13
              ? "skill differs"
              : "command failed";

// A folder name git and the layout both take as one level: not the agents folder, and not a relative name.
const folderNameShape = /^[A-Za-z0-9._-]{1,100}$/;

/**
 * The folder of each repository of a Run inside its workspace, beside `.agents`: the repository's own name without its
 * owner, since one installation reaches one owner's repositories and no two share a name.
 * @param workspace the Run's workspace
 * @param repositories the repositories' full names, such as `acme/shop`
 * @returns each full name with its folder, in the order given, or `RepositoryNotCloned` with the fault
 * `folder name invalid` before anything is cloned, or `folder names clash` when two share a folder, ignoring case
 */
export const repositoryFoldersOf = (workspace: typeof Workspace.Type, repositories: readonly string[]) => {
    const folders = repositories.map((fullName) => {
        const name = fullName.split("/").at(-1) ?? "";
        return { fullName, name, folder: `${workspace}/${name}` };
    });
    if (folders.some(({ name }) => !folderNameShape.test(name) || [".", "..", ".agents"].includes(name))) {
        return Effect.fail(new RepositoryNotCloned({ fault: "folder name invalid" }));
    }
    if (new Set(folders.map(({ name }) => name.toLowerCase())).size !== folders.length) {
        return Effect.fail(new RepositoryNotCloned({ fault: "folder names clash" }));
    }
    return Effect.succeed(folders.map(({ fullName, folder }) => ({ fullName, folder })));
};

/**
 * The header value git over HTTPS to GitHub accepts for an installation token: `Basic` and the base64 of
 * `x-access-token:<token>`. The whole value is what a secret holds, since the egress rule adds a secret's value as it is.
 * @param token the installation token
 * @returns the header's value, hidden from logs and spans
 */
export const basicAuthorizationOf = (token: Redacted.Redacted) =>
    Redacted.make(`Basic ${btoa(`x-access-token:${Redacted.value(token)}`)}`);

/**
 * A host a Run's key is sent to, for a key the Sandbox must be able to use without holding it: the model key, or an
 * integration key. Where the value goes is the header it fills, after the optional prefix such as `Bearer `.
 */
export class KeyedHost extends Schema.Class<KeyedHost>("repo-sandbox/domain/sandbox/model/KeyedHost")(
    Schema.Struct({
        host: AllowedHost.fields.host,
        // The one path the key is sent to, such as the model's own endpoint, so the key reaches nothing else of the host.
        path: AllowedHost.fields.path,
        methods: AllowedHost.fields.methods,
        header: ModelSetting.fields.header,
        prefix: ModelSetting.fields.prefix,
        // The model's key is a project's own or the application's: the application's is read from the application vault.
        key: Schema.Literals(["model-credentials", "application-model-key", "integration-key"]),
        // The integration key's own name in the customer's vault; the model key has none.
        name: Schema.optional(Schema.String.check(Schema.isPattern(/^(?=.{1,63}$)[a-z0-9]+(-[a-z0-9]+)*$/))),
    }).check(
        Schema.makeFilter(
            (keyed) =>
                (keyed.key === "integration-key") === (keyed.name !== undefined) ||
                "only an integration key has a name",
        ),
    ),
) {}

/**
 * The host the application's model is reached at and the one path its calls go to, from the Model setting: the
 * endpoint's host, the endpoint's own path and then the setting's path, `POST` only, with the header and prefix the key
 * fills. The key is the application's, so the Sandbox holds none: the rule adds it from the secret kept for the Run.
 * @param setting the Model setting
 * @returns the keyed host, or `ApplicationSettingInvalid` naming `MODEL_ENDPOINT` when its host is not a hostname an
 * egress rule can name, or `MODEL_PATH` when the path the calls go to is not an exact path of one
 */
export const modelHostOf = (setting: ModelSetting): Effect.Effect<KeyedHost, ApplicationSettingInvalid> => {
    const endpoint = new URL(setting.endpoint);
    const path = `${endpoint.pathname.replace(/\/$/, "")}${setting.path}`;
    if (!Schema.is(AllowedHost.fields.host)(endpoint.hostname)) {
        return Effect.fail(
            new ApplicationSettingInvalid({
                setting: "MODEL_ENDPOINT",
                fix: "give the model's address with a hostname, since the key is added by a rule on that host",
            }),
        );
    }
    if (!Schema.is(AllowedHost.fields.path)(path)) {
        return Effect.fail(
            new ApplicationSettingInvalid({
                setting: "MODEL_PATH",
                fix: "give the path calls go to as an exact path with no wildcard",
            }),
        );
    }
    return Effect.succeed(
        KeyedHost.make({
            host: endpoint.hostname,
            path,
            methods: ["POST"],
            header: setting.header,
            ...(setting.prefix === undefined ? {} : { prefix: setting.prefix }),
            key: "application-model-key",
        }),
    );
};

/** What one Run's header rules and secrets are made of: the hosts a key is added for, and which host each key fills. */
export type RunAccess = {
    /** The name of the secret that holds the clone header, which the clone's own rules name. */
    readonly cloneSecret: string;
    /** The rule of each keyed host, in the order given, each naming its path; the clone's rules are not among them. */
    readonly hosts: readonly AllowedHost[];
    /** Each keyed host with the name of the secret that holds its value for this Run alone. */
    readonly keyed: readonly { readonly secret: string; readonly keyedHost: KeyedHost }[];
};

/**
 * The secret names of one Run, for its clone and each key, and the rule of each host its keys fill. Every secret is
 * named for the Run, so two Runs of one customer at once never share one, and each host rule names only its own Run's
 * secret. A host named twice, or GitHub named by a key, is refused: a host has one rule, so no two rules add a header to
 * it.
 * @param run the Run's id, letters, digits and dashes only
 * @param keyed the hosts the Run's keys fill
 * @returns the access, `RunIdInvalid` when the id is not letters, digits and dashes (36 at most), or `RunHostRepeated`
 * naming the host
 */
export const accessOfRun = (
    run: string,
    keyed: readonly KeyedHost[],
): Effect.Effect<RunAccess, RunHostRepeated | RunIdInvalid> =>
    Effect.gen(function* () {
        if (!/^[A-Za-z0-9-]{1,36}$/.test(run)) {
            return yield* new RunIdInvalid();
        }
        const taken = new Set([gitHubHost]);
        for (const each of keyed) {
            if (taken.has(each.host)) {
                return yield* new RunHostRepeated({ host: each.host });
            }
            taken.add(each.host);
        }
        const cloneSecret = `${run}-clone`;
        const withSecrets = keyed.map((keyedHost, index) => ({ secret: `${run}-key-${String(index)}`, keyedHost }));
        return {
            cloneSecret,
            hosts: withSecrets.map(({ secret, keyedHost }) =>
                AllowedHost.make({
                    host: keyedHost.host,
                    path: keyedHost.path,
                    methods: keyedHost.methods,
                    header: { name: keyedHost.header, secret },
                }),
            ),
            keyed: withSecrets,
        };
    });

/**
 * The value a keyed host's header carries for a key: the prefix, if any, then the key as it is.
 * @param keyedHost the host the key fills
 * @param key the key's value
 * @returns the header's value, hidden from logs and spans
 */
export const headerValueOf = (keyedHost: KeyedHost, key: Redacted.Redacted) =>
    Redacted.make(`${keyedHost.prefix ?? ""}${Redacted.value(key)}`);

/**
 * What a Run's sandbox is asked for: its size from the organization's configuration, and the Run's hosts, each with the
 * header its key fills.
 * @param configuration the organization's configuration, as the database keeps it
 * @param hosts the hosts the Run's keys fill, each with its own methods and header rule
 * @returns the sandbox to ask for
 */
export const sandboxFor = (configuration: OrganizationConfiguration, hosts: readonly AllowedHost[] = []) =>
    Sandbox.make({
        organizationId: configuration.organizationId,
        cpuCores: configuration.sandboxCpuCores,
        memoryGib: configuration.sandboxMemoryGib,
        diskGib: configuration.sandboxDiskGib,
        hosts,
    });
