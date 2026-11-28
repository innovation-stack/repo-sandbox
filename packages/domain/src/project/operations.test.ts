import { Effect, Exit, Layer, Logger, Option, Redacted, References, Schema, Tracer } from "effect";
import { describe, expect, it } from "vitest";
import { OrganizationId } from "../organization/model";
import { CodeHostAppId, CodeHostInstallationId } from "../code-host/model";
import type { OrganizationNotReady } from "./errors";
import {
    CodeHostAlreadyConnected,
    CodeHostBusy,
    CodeHostGone,
    CodeHostKeyNotRemoved,
    CodeHostRefused,
    FolderCutShort,
} from "./errors";
import { Project, ProjectId, ProjectName } from "./model";
import {
    connectCodeHost,
    createProject,
    deleteProject,
    disconnectCodeHost,
    getProject,
    getProjectBySlug,
    listFolderOfProject,
    listRepositoriesOfProject,
} from "./operations";
import { CodeHostBroker, ProjectRepository, ReachedRepository, type FolderEntry } from "./ports";

const id = Schema.decodeSync(ProjectId)("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b");
const name = Schema.decodeSync(ProjectName)("Payroll");
const stored = Schema.decodeSync(Project)({
    id,
    organizationId: Schema.decodeSync(OrganizationId)("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1c"),
    name,
    slug: "payroll",
    codeHost: { appId: null, installationId: null, connectedAt: null },
    createdAt: new Date(0),
});

const repository = Layer.succeed(ProjectRepository, {
    list: Effect.succeed([stored]),
    get: () => Effect.withSpan(Effect.log("reading").pipe(Effect.as(stored)), "repository"),
    getBySlug: () => Effect.succeed(stored),
    create: () => Effect.succeed(stored),
    startDeletion: () => Effect.withSpan(Effect.log("deleting").pipe(Effect.as(Option.some(1))), "repository"),
    finishDeletion: () => Effect.void,
    failDeletion: () => Effect.void,
    listDeleting: Effect.succeed([]),
    keepCodeHostIds: () => Effect.void,
    connectCodeHost: () => Effect.void,
    disconnectCodeHost: () => Effect.void,
});

/** The stub repository never reads the organization it requires, so the work is run without one. */
const recorded = async <R>(work: Effect.Effect<unknown, unknown, R>) => {
    const spans: Tracer.NativeSpan[] = [];
    const annotations: unknown[] = [];
    const logger = Logger.make((options) => {
        annotations.push(options.fiber.getRef(References.CurrentLogAnnotations));
    });
    const tracer = Tracer.make({
        span: (options) => {
            const span = new Tracer.NativeSpan(options);
            spans.push(span);
            return span;
        },
    });
    await Effect.runPromise(
        (Effect.withSpan(work, "request") as Effect.Effect<unknown, unknown, ProjectRepository>).pipe(
            Effect.provide([repository, Logger.layer([logger])]),
            Effect.provideService(Tracer.Tracer, tracer),
        ),
    );
    return { spans, annotations };
};

describe("the work done on a project", () => {
    it("carries the project's identifier on the work's spans and logs when deleting it by its address name", async () => {
        const { spans, annotations } = await recorded(deleteProject("payroll"));

        expect(spans.map((span) => span.attributes.get("project.id"))).toEqual([id, id]);
        expect(annotations).toEqual([{ "project.id": id }]);
    });

    it("carries the project's identifier on the work's spans when reading it by its identifier", async () => {
        const { spans } = await recorded(getProject(id));

        expect(spans.map((span) => span.attributes.get("project.id"))).toEqual([id, id]);
    });

    it("carries the project's identifier on the request's span when reading it by its address name", async () => {
        const { spans } = await recorded(getProjectBySlug("payroll"));

        expect(spans.map((span) => span.attributes.get("project.id"))).toEqual([id]);
    });

    it("carries the project's identifier on the work's spans and logs for a project it created", async () => {
        const { spans } = await recorded(createProject(name));

        expect(spans.map((span) => span.attributes.get("project.id"))).toEqual([id]);
    });

    it.each([
        ["reading it", getProjectBySlug("Payroll Team")],
        ["deleting it", deleteProject("Payroll Team")],
    ])("carries no project when the address names none, and deletes nothing, when %s", async (_, work) => {
        const { spans } = await recorded(work.pipe(Effect.ignore));

        expect(spans.map((span) => span.attributes.has("project.id"))).toEqual([false]);
    });
});

const credentials = {
    appId: Schema.decodeSync(CodeHostAppId)("412873"),
    installationId: Schema.decodeSync(CodeHostInstallationId)("50219338"),
    privateKey: Redacted.make("-----BEGIN RSA PRIVATE KEY-----\nkey\n-----END RSA PRIVATE KEY-----"),
};

/**
 * Connects the stored project with the code host's answers to the check and to removing the key steered.
 * @param answers what checking and removing the key answer
 * @returns what was done, in order, and how connecting ended
 */
const connecting = async (answers: {
    readonly check: Effect.Effect<void, CodeHostRefused | CodeHostBusy>;
    readonly remove: Effect.Effect<void, CodeHostBusy>;
    readonly save?: Effect.Effect<void, CodeHostBusy | OrganizationNotReady>;
    readonly interruptWhenChecking?: boolean;
    readonly keep?: Effect.Effect<void, CodeHostAlreadyConnected>;
    readonly connect?: Effect.Effect<void, CodeHostAlreadyConnected>;
}) => {
    const abort = new AbortController();
    const did: string[] = [];
    const step = (what: string) => Effect.sync(() => did.push(what));
    const exit = await Effect.runPromiseExit(
        (
            connectCodeHost("payroll", credentials) as Effect.Effect<
                unknown,
                unknown,
                ProjectRepository | CodeHostBroker
            >
        ).pipe(
            Effect.provideService(ProjectRepository, {
                list: Effect.succeed([stored]),
                get: () => Effect.succeed(stored),
                getBySlug: () => Effect.succeed(stored),
                create: () => Effect.succeed(stored),
                startDeletion: () => Effect.succeed(Option.some(1)),
                finishDeletion: () => Effect.void,
                failDeletion: () => Effect.void,
                listDeleting: Effect.succeed([]),
                keepCodeHostIds: () => step("keep the ids").pipe(Effect.andThen(answers.keep ?? Effect.void)),
                connectCodeHost: () => step("connect").pipe(Effect.andThen(answers.connect ?? Effect.void)),
                disconnectCodeHost: () => Effect.void,
            }),
            Effect.provideService(CodeHostBroker, {
                saveKey: () => step("save the key").pipe(Effect.andThen(answers.save ?? Effect.void)),
                checkConnection: () =>
                    step("check").pipe(
                        Effect.andThen(
                            answers.interruptWhenChecking === true
                                ? Effect.sync(() => {
                                      abort.abort();
                                  }).pipe(Effect.andThen(Effect.never))
                                : answers.check,
                        ),
                    ),
                removeKey: () => step("remove the key").pipe(Effect.andThen(answers.remove)),
                listRepositories: () => Effect.succeed([]),
                listFolder: () => Effect.succeed([]),
            }),
        ),
        { signal: abort.signal },
    );
    return { did, exit };
};

describe("connecting a project to its code host", () => {
    it("keeps the ids, keeps and checks the key and then connects, leaving the key in place", async () => {
        const { did, exit } = await connecting({ check: Effect.void, remove: Effect.void });
        expect(Exit.isSuccess(exit)).toBe(true);
        expect(did).toEqual(["keep the ids", "save the key", "check", "connect"]);
    });

    it("removes the key and does not connect when the code host refuses the credentials", async () => {
        const { did, exit } = await connecting({ check: Effect.fail(new CodeHostRefused()), remove: Effect.void });
        expect(Exit.isFailure(exit) && String(exit.cause)).toContain("CodeHostRefused");
        expect(did).toEqual(["keep the ids", "save the key", "check", "remove the key"]);
    });

    it("says the key may still be kept when it cannot be removed after a refusal", async () => {
        const { did, exit } = await connecting({
            check: Effect.fail(new CodeHostRefused()),
            remove: Effect.fail(new CodeHostBusy()),
        });
        expect(Exit.isFailure(exit) && String(exit.cause)).toContain(CodeHostKeyNotRemoved.name);
        expect(did).toEqual(["keep the ids", "save the key", "check", "remove the key"]);
    });

    it("removes the key when keeping it was answered busy, since it may have been kept", async () => {
        const { did, exit } = await connecting({
            check: Effect.void,
            remove: Effect.void,
            save: Effect.fail(new CodeHostBusy()),
        });
        expect(Exit.isFailure(exit) && String(exit.cause)).toContain("CodeHostBusy");
        expect(did).toEqual(["keep the ids", "save the key", "remove the key"]);
    });

    it("removes the key when the connecting is interrupted while the code host is asked", async () => {
        const { did, exit } = await connecting({
            check: Effect.void,
            remove: Effect.void,
            interruptWhenChecking: true,
        });
        expect(Exit.isFailure(exit)).toBe(true);
        expect(did).toEqual(["keep the ids", "save the key", "check", "remove the key"]);
    });

    it("leaves the key of a project that is already connected, as it did not keep one", async () => {
        const { did, exit } = await connecting({
            check: Effect.void,
            remove: Effect.void,
            keep: Effect.fail(new CodeHostAlreadyConnected()),
        });
        expect(Exit.isFailure(exit) && String(exit.cause)).toContain("CodeHostAlreadyConnected");
        expect(did).toEqual(["keep the ids"]);
    });

    it("leaves the key when another call connected the project first, as the key now kept is that call's", async () => {
        const { did, exit } = await connecting({
            check: Effect.void,
            remove: Effect.void,
            connect: Effect.fail(new CodeHostAlreadyConnected()),
        });
        expect(Exit.isFailure(exit) && String(exit.cause)).toContain("CodeHostAlreadyConnected");
        expect(did).toEqual(["keep the ids", "save the key", "check", "connect"]);
    });
});

/**
 * Disconnects the stored project with the broker's answer to removing the key steered.
 * @param remove what removing the key answers
 * @returns what was done, in order, and how disconnecting ended
 */
const disconnecting = async (remove: Effect.Effect<void, CodeHostBusy>) => {
    const did: string[] = [];
    const step = (what: string) => Effect.sync(() => did.push(what));
    const exit = await Effect.runPromiseExit(
        (disconnectCodeHost("payroll") as Effect.Effect<unknown, unknown, ProjectRepository | CodeHostBroker>).pipe(
            Effect.provideService(ProjectRepository, {
                list: Effect.succeed([stored]),
                get: () => Effect.succeed(stored),
                getBySlug: () => Effect.succeed(stored),
                create: () => Effect.succeed(stored),
                startDeletion: () => Effect.succeed(Option.some(1)),
                finishDeletion: () => Effect.void,
                failDeletion: () => Effect.void,
                listDeleting: Effect.succeed([]),
                keepCodeHostIds: () => Effect.void,
                connectCodeHost: () => Effect.void,
                disconnectCodeHost: () => step("end the connection"),
            }),
            Effect.provideService(CodeHostBroker, {
                saveKey: () => Effect.void,
                checkConnection: () => Effect.void,
                removeKey: () => step("remove the key").pipe(Effect.andThen(remove)),
                listRepositories: () => Effect.succeed([]),
                listFolder: () => Effect.succeed([]),
            }),
        ),
    );
    return { did, exit };
};

describe("disconnecting a project from its code host", () => {
    it("removes the key and then ends the connection", async () => {
        const { did, exit } = await disconnecting(Effect.void);
        expect(Exit.isSuccess(exit)).toBe(true);
        expect(did).toEqual(["remove the key", "end the connection"]);
    });

    it("leaves the connection as it was and says the key may still be kept when the key cannot be removed", async () => {
        const { did, exit } = await disconnecting(Effect.fail(new CodeHostBusy()));
        expect(Exit.isFailure(exit) && String(exit.cause)).toContain(CodeHostKeyNotRemoved.name);
        expect(did).toEqual(["remove the key"]);
    });
});

const connected = Schema.decodeSync(Project)({
    id,
    organizationId: Schema.decodeSync(OrganizationId)("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1c"),
    name,
    slug: "payroll",
    codeHost: { appId: "412873", installationId: "50219338", connectedAt: new Date(0) },
    createdAt: new Date(0),
});

const repositoryOf = (fullName: string) => Schema.decodeSync(ReachedRepository)({ fullName, defaultBranch: "main" });

/**
 * Lists the repositories of the stored project with the code host's answer steered.
 * @param project the project stored
 * @param answer what the code host answers when asked
 * @returns how listing ended, whether the code host was asked, and the count the span carried
 */
const listing = async (
    project: Project,
    answer: Effect.Effect<readonly ReachedRepository[], CodeHostGone | CodeHostBusy | CodeHostRefused>,
) => {
    let asked = false;
    const spans: Tracer.NativeSpan[] = [];
    const tracer = Tracer.make({
        span: (options) => {
            const span = new Tracer.NativeSpan(options);
            spans.push(span);
            return span;
        },
    });
    const exit = await Effect.runPromiseExit(
        (
            listRepositoriesOfProject("payroll") as Effect.Effect<
                readonly ReachedRepository[],
                unknown,
                ProjectRepository | CodeHostBroker
            >
        ).pipe(
            Effect.withSpan("request"),
            Effect.provideService(ProjectRepository, {
                list: Effect.succeed([project]),
                get: () => Effect.succeed(project),
                getBySlug: () => Effect.succeed(project),
                create: () => Effect.succeed(project),
                startDeletion: () => Effect.succeed(Option.some(1)),
                finishDeletion: () => Effect.void,
                failDeletion: () => Effect.void,
                listDeleting: Effect.succeed([]),
                keepCodeHostIds: () => Effect.void,
                connectCodeHost: () => Effect.void,
                disconnectCodeHost: () => Effect.void,
            }),
            Effect.provideService(CodeHostBroker, {
                saveKey: () => Effect.void,
                checkConnection: () => Effect.void,
                removeKey: () => Effect.void,
                listRepositories: () =>
                    Effect.sync(() => {
                        asked = true;
                    }).pipe(Effect.andThen(answer)),
                listFolder: () => Effect.succeed([]),
            }),
            Effect.provideService(Tracer.Tracer, tracer),
        ),
    );
    return { exit, asked, counts: spans.map((span) => span.attributes.get("repository.count")) };
};

describe("listing the repositories of a project", () => {
    it("answers what the code host reaches alphabetical by full name ignoring case, and carries the count and no name on the span", async () => {
        const { exit, counts } = await listing(
            connected,
            Effect.succeed([repositoryOf("acme/Zeta"), repositoryOf("acme/alpha"), repositoryOf("Acme/beta")]),
        );

        expect(Exit.isSuccess(exit) && exit.value.map((repository) => repository.fullName)).toEqual([
            "acme/alpha",
            "Acme/beta",
            "acme/Zeta",
        ]);
        expect(counts).toContain(3);
    });

    it("answers an empty list for an installation that reaches nothing, which a failed read never does", async () => {
        const reaching = await listing(connected, Effect.succeed([]));
        const failing = await listing(connected, Effect.fail(new CodeHostBusy()));

        expect(Exit.isSuccess(reaching.exit) && reaching.exit.value).toEqual([]);
        expect(Exit.isFailure(failing.exit) && String(failing.exit.cause)).toContain("CodeHostBusy");
    });

    it("tells an installation that is gone from a refusal", async () => {
        const gone = await listing(connected, Effect.fail(new CodeHostGone()));

        expect(Exit.isFailure(gone.exit) && String(gone.exit.cause)).toContain("CodeHostGone");
    });

    it("refuses a project with no connection made, and asks the code host nothing", async () => {
        const { exit, asked } = await listing(stored, Effect.succeed([repositoryOf("acme/shop")]));

        expect(Exit.isFailure(exit) && String(exit.cause)).toContain("CodeHostNotConnected");
        expect(asked).toBe(false);
    });
});

/**
 * Lists one folder of the stored project with the code host's answer steered.
 * @param project the project stored
 * @param answer what the code host answers when asked
 * @returns how listing ended, whether the code host was asked, and what the spans carried
 */
const listingFolder = async (
    project: Project,
    answer: Effect.Effect<readonly FolderEntry[], CodeHostBusy | FolderCutShort>,
) => {
    let asked = false;
    const spans: Tracer.NativeSpan[] = [];
    const tracer = Tracer.make({
        span: (options) => {
            const span = new Tracer.NativeSpan(options);
            spans.push(span);
            return span;
        },
    });
    const exit = await Effect.runPromiseExit(
        (
            listFolderOfProject("payroll", "acme/shop", "src") as Effect.Effect<
                readonly FolderEntry[],
                unknown,
                ProjectRepository | CodeHostBroker
            >
        ).pipe(
            Effect.withSpan("request"),
            Effect.provideService(ProjectRepository, {
                list: Effect.succeed([project]),
                get: () => Effect.succeed(project),
                getBySlug: () => Effect.succeed(project),
                create: () => Effect.succeed(project),
                startDeletion: () => Effect.succeed(Option.some(1)),
                finishDeletion: () => Effect.void,
                failDeletion: () => Effect.void,
                listDeleting: Effect.succeed([]),
                keepCodeHostIds: () => Effect.void,
                connectCodeHost: () => Effect.void,
                disconnectCodeHost: () => Effect.void,
            }),
            Effect.provideService(CodeHostBroker, {
                saveKey: () => Effect.void,
                checkConnection: () => Effect.void,
                removeKey: () => Effect.void,
                listRepositories: () => Effect.succeed([]),
                listFolder: () =>
                    Effect.sync(() => {
                        asked = true;
                    }).pipe(Effect.andThen(answer)),
            }),
            Effect.provideService(Tracer.Tracer, tracer),
        ),
    );
    return { exit, asked, counts: spans.map((span) => span.attributes.get("folder.entry.count")) };
};

describe("listing one folder of a repository of a project", () => {
    it("answers folders before files, each alphabetical by name ignoring case, and carries the count and no name on the span", async () => {
        const { exit, counts } = await listingFolder(
            connected,
            Effect.succeed([
                { name: "readme.md", kind: "file" },
                { name: "Zeta", kind: "folder" },
                { name: "Apple.ts", kind: "file" },
                { name: "alpha", kind: "folder" },
                { name: "README.md", kind: "file" },
            ]),
        );

        expect(Exit.isSuccess(exit) && exit.value.map((entry) => entry.name)).toEqual([
            "alpha",
            "Zeta",
            "Apple.ts",
            "README.md",
            "readme.md",
        ]);
        expect(counts).toContain(5);
    });

    it("answers no entries for a folder that holds none, which a level cut short or failed never does", async () => {
        const empty = await listingFolder(connected, Effect.succeed([]));
        const cut = await listingFolder(connected, Effect.fail(new FolderCutShort()));

        expect(Exit.isSuccess(empty.exit) && empty.exit.value).toEqual([]);
        expect(Exit.isFailure(cut.exit) && String(cut.exit.cause)).toContain("FolderCutShort");
    });

    it("refuses a project with no connection made, and asks the code host nothing", async () => {
        const { exit, asked } = await listingFolder(stored, Effect.succeed([{ name: "src", kind: "folder" }]));

        expect(Exit.isFailure(exit) && String(exit.cause)).toContain("CodeHostNotConnected");
        expect(asked).toBe(false);
    });
});

describe("a project whose deletion has started", () => {
    const deleting = Schema.decodeSync(Project)({
        id,
        organizationId: Schema.decodeSync(OrganizationId)("0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1c"),
        name,
        slug: "payroll",
        codeHost: { appId: "412873", installationId: "50219338", connectedAt: new Date(0) },
        deletion: { state: "deleting", attempt: 1 },
        createdAt: new Date(0),
    });

    it.each([
        ["connecting it", connectCodeHost("payroll", credentials)],
        ["disconnecting it", disconnectCodeHost("payroll")],
    ])("is refused as deleting, and asks nothing of the broker, when %s", async (_, work) => {
        let asked = false;
        const ask = Effect.sync(() => {
            asked = true;
        });
        const exit = await Effect.runPromiseExit(
            (work as Effect.Effect<unknown, unknown, ProjectRepository | CodeHostBroker>).pipe(
                Effect.provideService(ProjectRepository, {
                    list: Effect.succeed([deleting]),
                    get: () => Effect.succeed(deleting),
                    getBySlug: () => Effect.succeed(deleting),
                    create: () => Effect.succeed(deleting),
                    startDeletion: () => Effect.succeed(Option.none()),
                    finishDeletion: () => Effect.void,
                    failDeletion: () => Effect.void,
                    listDeleting: Effect.succeed([]),
                    keepCodeHostIds: () => Effect.void,
                    connectCodeHost: () => Effect.void,
                    disconnectCodeHost: () => Effect.void,
                }),
                Effect.provideService(CodeHostBroker, {
                    saveKey: () => ask,
                    checkConnection: () => ask,
                    listRepositories: () => Effect.succeed([]),
                    listFolder: () => Effect.succeed([]),
                    removeKey: () => ask,
                }),
            ),
        );

        expect(Exit.isFailure(exit) && String(exit.cause)).toContain("ProjectDeleting");
        expect(asked).toBe(false);
    });
});
