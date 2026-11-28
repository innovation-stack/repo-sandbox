import { Effect, Redacted } from "effect";
import { describe, expect, it } from "vitest";
import { ModelSetting } from "../application-setting/model";
import { OrganizationConfiguration, OrganizationId } from "../organization/model";
import { RunHostRepeated, RunIdInvalid } from "./errors";
import { AllowedHost, Workspace } from "./model";
import {
    accessOfRun,
    analysisRequestOf,
    basicAuthorizationOf,
    gitHubCloneHosts,
    headerValueOf,
    KeyedHost,
    layOutCommandOf,
    modelHostOf,
    repositoryFoldersOf,
    sandboxFor,
    skillFolderOf,
    workspaceFaultOf,
    workspaceOf,
} from "./operations";

const organizationId = OrganizationId.make("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b");
const configuration = (overrides: Partial<ConstructorParameters<typeof OrganizationConfiguration>[0]> = {}) =>
    OrganizationConfiguration.make({
        organizationId,
        sandboxCpuCores: 2,
        sandboxMemoryGib: 8,
        sandboxDiskGib: 20,
        ...overrides,
    });

describe("the sandbox asked for a Run", () => {
    it("takes its size from the organization's configuration", () => {
        const sandbox = sandboxFor(configuration({ sandboxCpuCores: 3, sandboxMemoryGib: 6, sandboxDiskGib: 40 }));

        expect([sandbox.cpuCores, sandbox.memoryGib, sandbox.diskGib]).toEqual([3, 6, 40]);
        expect(sandbox.organizationId).toBe(organizationId);
    });

    it("carries the Run's own hosts and no host of the product's", () => {
        const own = AllowedHost.make({
            host: "api.example.com",
            path: "/v1/messages",
            methods: ["POST"],
            header: { name: "Authorization", secret: "model-key" },
        });

        expect(sandboxFor(configuration()).hosts).toEqual([]);
        expect(sandboxFor(configuration(), [own]).hosts).toEqual([own]);
    });
});

describe("the hosts and secrets of a Run", () => {
    const run = "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1d";
    const model = KeyedHost.make({
        host: "models.example.com",
        path: "/v1/messages",
        methods: ["POST"],
        header: "Authorization",
        prefix: "Bearer ",
        key: "model-credentials",
    });
    const keyedOn = (host: string) =>
        KeyedHost.make({
            host,
            path: "/v2/tickets",
            methods: ["GET"],
            header: "X-Api-Key",
            key: "integration-key",
            name: "tickets",
        });
    const ticket = keyedOn("tickets.example.com");

    it("holds the clone token in the Basic form GitHub accepts over HTTPS", () => {
        const value = Redacted.value(basicAuthorizationOf(Redacted.make("ghs_token")));

        expect(value).toBe(`Basic ${btoa("x-access-token:ghs_token")}`);
    });

    it("names one secret for each of its own hosts, so another Run's secret is never named", () => {
        const first = Effect.runSync(accessOfRun(run, [model, ticket]));
        const other = Effect.runSync(accessOfRun("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1e", [model, ticket]));

        const names = [first.cloneSecret, ...first.keyed.map((each) => each.secret)];
        expect(new Set(names).size).toBe(3);
        expect([first.cloneSecret, ...first.hosts.map((allowed) => allowed.header.secret)]).toEqual(names);
        expect(first.hosts.map((allowed) => allowed.path)).toEqual([model.path, ticket.path]);
        expect(other.hosts.map((allowed) => allowed.header.secret).some((name) => names.includes(name))).toBe(false);
    });

    it("refuses a key whose host already has a rule, so no two rules add a header to one host", () => {
        const onGitHub = keyedOn("github.com");

        for (const keyed of [[onGitHub], [ticket, ticket]]) {
            const exit = Effect.runSyncExit(accessOfRun(run, keyed));

            expect(exit._tag === "Failure" && JSON.stringify(exit.cause)).toContain(
                new RunHostRepeated({ host: "" })._tag,
            );
        }
    });

    it("refuses a Run id that is not letters, digits and dashes, before naming any secret", () => {
        for (const bad of ["", "run id", "run_1", "a".repeat(37)]) {
            const exit = Effect.runSyncExit(accessOfRun(bad, [model]));

            expect(exit._tag === "Failure" && JSON.stringify(exit.cause)).toContain(new RunIdInvalid()._tag);
        }
    });

    it("puts a key after its host's prefix and nowhere else", () => {
        expect(Redacted.value(headerValueOf(model, Redacted.make("sk-1")))).toBe("Bearer sk-1");
        expect(Redacted.value(headerValueOf(ticket, Redacted.make("t-1")))).toBe("t-1");
    });
});

describe("the workspace of a Run", () => {
    const ids = {
        organization: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b",
        project: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1c",
        run: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1d",
    };
    const workspace = Effect.runSync(workspaceOf(ids));

    it("is named from the three ids alone, the same each time, and differently for another Run", () => {
        const other = Effect.runSync(workspaceOf({ ...ids, run: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1e" }));

        expect(workspace).toBe(`/work/${ids.organization}-${ids.project}-${ids.run}`);
        expect(Effect.runSync(workspaceOf(ids))).toBe(workspace);
        expect(other).not.toBe(workspace);
    });

    it("is not named from an id that holds anything but letters, digits and dashes", () => {
        for (const bad of ["", "../etc", "run id", "a".repeat(37)]) {
            const exit = Effect.runSyncExit(workspaceOf({ ...ids, run: bad }));

            expect(exit._tag === "Failure" && JSON.stringify(exit.cause)).toContain("id invalid");
        }
    });

    it("holds the skill under its agents folder, and is laid out by a command that names the image's skill and the workspace", () => {
        const [program, flag, , , source, folder] = layOutCommandOf(workspace);

        expect(skillFolderOf(workspace)).toBe(`${workspace}/.agents/skills/hello-world`);
        expect([program, flag, source, folder]).toEqual([
            "sh",
            "-c",
            "/opt/repo-sandbox/skills/hello-world",
            workspace,
        ]);
    });

    it("tells each step of the layout that failed by the code it ended with, and any other end as a failed command", () => {
        expect([10, 11, 12, 13, 1, 127].map(workspaceFaultOf)).toEqual([
            "folder not made",
            "skill missing",
            "skill not copied",
            "skill differs",
            "command failed",
            "command failed",
        ]);
    });

    it("gives each repository a folder of its own name beside the agents folder", () => {
        const folders = Effect.runSync(repositoryFoldersOf(workspace, ["acme/shop", "acme/docs"]));

        expect(folders).toEqual([
            { fullName: "acme/shop", folder: `${workspace}/shop` },
            { fullName: "acme/docs", folder: `${workspace}/docs` },
        ]);
    });

    it("gives no folder to a name that is not one level, or that the agents folder or another repository takes", () => {
        for (const bad of [["acme/.."], ["acme/.agents"], ["acme/a b"], ["acme/shop", "other/Shop"]]) {
            const exit = Effect.runSyncExit(repositoryFoldersOf(workspace, bad));

            expect(exit._tag).toBe("Failure");
        }
    });

    it("lets GitHub add the one header for git's two reads of each repository, and for nothing else", () => {
        const hosts = gitHubCloneHosts("run-clone", ["/acme/shop.git", "/acme/docs.git"]);

        expect(hosts.map((allowed) => [allowed.host, allowed.path, allowed.methods, allowed.header.secret])).toEqual([
            ["github.com", "/acme/shop.git/info/refs", ["GET"], "run-clone"],
            ["github.com", "/acme/shop.git/git-upload-pack", ["POST"], "run-clone"],
            ["github.com", "/acme/docs.git/info/refs", ["GET"], "run-clone"],
            ["github.com", "/acme/docs.git/git-upload-pack", ["POST"], "run-clone"],
        ]);
    });
});

describe("the rule that adds the application's model key", () => {
    const setting = (overrides: Partial<ConstructorParameters<typeof ModelSetting>[0]> = {}) =>
        ModelSetting.make({
            provider: "azure",
            model: "a-deployment",
            endpoint: "https://models.example.com/openai/v1",
            path: "/responses",
            header: "api-key",
            ...overrides,
        });
    const ruleOf = (made: ModelSetting) =>
        Effect.runSync(
            modelHostOf(made).pipe(
                Effect.flatMap((keyed) => accessOfRun("run-1", [keyed])),
                Effect.map((access) => access.hosts[0]),
            ),
        );

    it("is on the endpoint's host and the endpoint's path then the setting's, for POST only, and follows a changed endpoint", () => {
        expect(ruleOf(setting())).toMatchObject({
            host: "models.example.com",
            path: "/openai/v1/responses",
            methods: ["POST"],
            header: { name: "api-key" },
        });
        expect(ruleOf(setting({ endpoint: "https://other.example.org/v2/" }))).toMatchObject({
            host: "other.example.org",
            path: "/v2/responses",
        });
    });

    it("fills the header after its prefix, from the application's own key", () => {
        const keyed = Effect.runSync(modelHostOf(setting({ header: "Authorization", prefix: "Bearer " })));

        expect(keyed).toMatchObject({ header: "Authorization", prefix: "Bearer ", key: "application-model-key" });
    });

    it("refuses an endpoint whose host no egress rule can name, naming the setting", () => {
        const refused = Effect.runSync(Effect.flip(modelHostOf(setting({ endpoint: "http://127.0.0.1:8080" }))));

        expect(refused.setting).toBe("MODEL_ENDPOINT");
    });
});

describe("the analysis request of a workspace", () => {
    const workspace = Workspace.make("/work/org-project-run");
    const leaveOutOf = (text: string) => text.split("\n## Leave Out\n\n")[1]?.trimEnd().split("\n") ?? [];

    it("writes the source folders, the analysis folder and one reasoned rule for each excluded path", () => {
        const text = analysisRequestOf(workspace, [{ folder: `${workspace}/shop`, excluded: ["src/a.ts", "docs"] }]);

        expect(text).toContain(`## Output Root\n\n- ${workspace}/.agents/analysis\n`);
        expect(text).toContain(`## Source Roots\n\n- ${workspace}/shop\n`);
        expect(leaveOutOf(text)).toEqual([
            "- /src/a.ts: Excluded from the analysis by the project",
            "- /docs: Excluded from the analysis by the project",
        ]);
    });

    it("anchors each rule to its own repository's folder when there are several", () => {
        const text = analysisRequestOf(workspace, [
            { folder: `${workspace}/api`, excluded: ["src"] },
            { folder: `${workspace}/shop`, excluded: [] },
        ]);

        expect(leaveOutOf(text)).toEqual(["- /api/src: Excluded from the analysis by the project"]);
    });

    it("leaves nothing out when nothing is excluded", () => {
        expect(leaveOutOf(analysisRequestOf(workspace, [{ folder: `${workspace}/shop`, excluded: [] }]))).toEqual([""]);
    });

    it("writes a path with a space, a colon, a glob character, a comment, a leading `!` or `#` or a backslash as one rule that reads back as it", () => {
        const text = analysisRequestOf(workspace, [
            {
                folder: `${workspace}/shop`,
                excluded: [
                    "a b: c",
                    "x*y",
                    "c[d",
                    "<!-- z -->",
                    "!no",
                    "#no",
                    "back\\slash",
                    " lead",
                    "trail ",
                    "nb\u00a0sp",
                    "ideo\u3000space",
                    "end\u2028",
                ],
            },
        ]);

        expect(leaveOutOf(text).map((line) => line.split(": ")[0])).toEqual([
            "- /a[ ]b:[ ]c",
            "- /x[\\*]y",
            "- /c\\[d",
            "- /[<]!--[ ]z[ ]-->",
            "- /!no",
            "- /#no",
            "- /back\\\\slash",
            "- /[ ]lead",
            "- /trail[ ]",
            "- /nb[\u00a0]sp",
            "- /ideo[\u3000]space",
            "- /end[\u2028]",
        ]);
    });
});
