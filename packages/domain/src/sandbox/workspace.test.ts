import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { RepositoryNotCloned, WorkspaceNotLaidOut } from "./errors";
import { layOutCommandOf, repositoryFoldersOf, workspaceFaultOf, workspaceOf } from "./operations";

// The layout command is run for real with `sh`, its skill source and workspace pointed at temporary folders: it is the
// one thing that puts the skill into a sandbox, and a sandbox is not at hand in a test.

const ids = {
    organization: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a1b",
    project: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a2c",
    run: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a3d",
};

const workspaceFolder = (given = ids) => Effect.runSync(workspaceOf(given));

/** Every file under a folder with its content and inode, by path relative to it; a copy made again changes an inode. */
const treeOf = (root: string): Record<string, string> => {
    const found: Record<string, string> = {};
    const walk = (folder: string) => {
        for (const entry of readdirSync(folder, { withFileTypes: true })) {
            const path = join(folder, entry.name);
            if (entry.isDirectory()) {
                found[`${relative(root, path)}/`] = String(statSync(path).ino);
                walk(path);
            } else {
                found[relative(root, path)] = `${String(statSync(path).ino)}:${readFileSync(path, "utf8")}`;
            }
        }
    };
    walk(root);
    return found;
};

const contentOf = (root: string) =>
    Object.fromEntries(Object.entries(treeOf(root)).map(([path, value]) => [path, value.replace(/^\d+:?/, "")]));

/** A skill as the disk image holds it, and an empty workspace, in folders of their own. */
const scene = () => {
    const base = mkdtempSync(join(tmpdir(), "workspace-layout-"));
    const skill = join(base, "image-skill");
    mkdirSync(join(skill, "references"), { recursive: true });
    writeFileSync(join(skill, "SKILL.md"), "# hello-world\n");
    writeFileSync(join(skill, "references", "graph.md"), "nodes and edges\n");
    const workspace = join(base, "workspace");
    return { base, skill, workspace };
};

/** Runs the layout command for a workspace, with the image's skill where the scene keeps it. */
const layOut = (skill: string, workspace: string) => {
    const command = layOutCommandOf(workspaceFolder());
    const [program, ...rest] = [...command.slice(0, -2), skill, workspace];
    return spawnSync(program, rest, { encoding: "utf8" });
};

// Each layout run starts a real shell, which a busy machine takes seconds to do.
describe("a Run's workspace", { timeout: 30_000 }, () => {
    it("is one folder named from the organization's, the project's and the Run's ids alone, the same one every time", () => {
        const first = workspaceFolder();
        const again = workspaceFolder();
        const otherRun = workspaceFolder({ ...ids, run: "0197a1b2-7c3d-7e4f-8a5b-6c7d8e9f0a4e" });

        expect(first).toBe(again);
        expect(first).not.toBe(otherRun);
        for (const id of Object.values(ids)) {
            expect(first).toContain(id);
        }
        expect(first.replaceAll(ids.organization, "").replaceAll(ids.project, "").replaceAll(ids.run, "")).toMatch(
            /^\/[a-z]+\/-*$/,
        );
    });

    it("is refused, naming the failed layout, when an id holds anything but letters, digits and dashes", () => {
        const error = Effect.runSync(Effect.flip(workspaceOf({ ...ids, run: "../etc passwd" })));

        expect(error).toBeInstanceOf(WorkspaceNotLaidOut);
        expect(error.reason).toBe("workspace failed");
    });

    it("holds the skill as an exact copy of the disk image's, under the agents folder", () => {
        const { skill, workspace } = scene();

        const laid = layOut(skill, workspace);

        expect(laid.status).toBe(0);
        expect(contentOf(join(workspace, ".agents", "skills", "hello-world"))).toEqual(contentOf(skill));
    });

    it("is left exactly as it is, with nothing copied beside the skill, when it is laid out again", () => {
        const { skill, workspace } = scene();
        layOut(skill, workspace);
        mkdirSync(join(workspace, "shop"));
        writeFileSync(join(workspace, "shop", "README.md"), "cloned\n");
        const before = treeOf(workspace);

        const again = layOut(skill, workspace);

        expect(again.status).toBe(0);
        expect(treeOf(workspace)).toEqual(before);
        expect(readdirSync(join(workspace, ".agents", "skills"))).toEqual(["hello-world"]);
    });

    it("fails laying out with a named cause and the reason `workspace failed` when the disk image holds no skill", () => {
        const { base, workspace } = scene();

        const laid = layOut(join(base, "no-such-skill"), workspace);

        expect(laid.status).not.toBe(0);
        const error = new WorkspaceNotLaidOut({ fault: workspaceFaultOf(laid.status ?? -1) });
        expect(error.fault).toBe("skill missing");
        expect(error.reason).toBe("workspace failed");
        expect(existsSync(join(workspace, ".agents", "skills", "hello-world"))).toBe(false);
    });
});

describe("a Run's repositories in its workspace", () => {
    it("each get a folder of their own inside the workspace, beside the agents folder", () => {
        const workspace = workspaceFolder();

        const folders = Effect.runSync(repositoryFoldersOf(workspace, ["acme/shop", "acme/docs"]));

        const places = folders.map(({ folder }) => folder);
        expect(new Set(places).size).toBe(2);
        for (const place of places) {
            expect(place.startsWith(`${workspace}/`)).toBe(true);
            expect(place.slice(workspace.length + 1)).not.toContain("/");
            expect(place).not.toContain(".agents");
        }
    });

    it("are refused with the reason `clone failed` and a named cause before any is cloned, when two would share a folder", () => {
        const error = Effect.runSync(Effect.flip(repositoryFoldersOf(workspaceFolder(), ["acme/shop", "other/shop"])));

        expect(error).toBeInstanceOf(RepositoryNotCloned);
        expect(error.fault).toBe("folder names clash");
        expect(error.reason).toBe("clone failed");
    });
});
