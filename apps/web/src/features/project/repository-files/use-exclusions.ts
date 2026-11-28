import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AppRuntime } from "@/lib/api-client";
import { changeExclusion } from "../queries";
import { applyChange, changesFor, foldersHolding, type Change, type Mark } from "./model";

/** What the tree shows of the exclusions, and how a change is made. */
export type Exclusions = {
    /** The paths shown as excluded: what is saved, with the changes not yet saved shown at once. */
    readonly shown: ReadonlySet<string>;
    /** The folders that hold a path shown as excluded, at any depth. */
    readonly holding: ReadonlySet<string>;
    /** The change that could not be saved, until it is made again or another change is made. */
    readonly failed: Change | undefined;
    readonly change: (change: Change) => void;
    /** What a click or the X key on a line does, as its mark says; it never changes as the paths shown change. */
    readonly choose: (
        path: string,
        mark: Exclude<Mark, "covered">,
        namesIn: (folder: string) => readonly string[] | undefined,
    ) => void;
};

/**
 * The exclusions of one repository as a person sees them: a change shows at once; saves go one at a time in the order
 * the changes were made, so the api ends with the last action; if a save fails the mark returns to what was saved and
 * the change is kept to be made again.
 * @param runtime the app's runtime, from the router's context
 * @param organization the organization's address name
 * @param project the project's address name
 * @param repository the repository's full name
 * @param saved the paths the api holds as excluded
 * @returns what is shown, the change that failed and how to make a change
 */
export function useExclusions(
    runtime: AppRuntime,
    organization: string,
    project: string,
    repository: string,
    saved: ReadonlySet<string>,
): Exclusions {
    const queryClient = useQueryClient();
    const [pending, setPending] = useState<readonly Change[]>([]);
    const [failed, setFailed] = useState<Change | undefined>(undefined);
    const saving = useRef<Promise<void>>(Promise.resolve());
    const shown = useMemo(() => pending.reduce(applyChange, saved), [saved, pending]);
    const holding = useMemo(() => foldersHolding(shown), [shown]);
    const change = useCallback(
        (next: Change) => {
            setFailed(undefined);
            setPending((before) => [...before, next]);
            saving.current = saving.current.then(() =>
                changeExclusion(runtime, queryClient, organization, project, repository, next)
                    .catch(() => {
                        setFailed(next);
                    })
                    .finally(() => {
                        setPending((before) => before.filter((other) => other !== next));
                    }),
            );
        },
        [runtime, queryClient, organization, project, repository],
    );
    const latest = useRef(shown);
    useEffect(() => {
        latest.current = shown;
    }, [shown]);
    const choose = useCallback(
        (path: string, mark: Exclude<Mark, "covered">, namesIn: (folder: string) => readonly string[] | undefined) => {
            changesFor(latest.current, mark, path, namesIn).forEach(change);
        },
        [change],
    );
    return { shown, holding, failed, change, choose };
}
