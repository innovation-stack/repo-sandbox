import { REPOSITORY_NOT_REACHED } from "@repo-sandbox/http-api/error-codes";
import { useMutation, useQueries, useQuery, type QueryClient } from "@tanstack/react-query";
import { useReducer } from "react";
import type { AppRuntime } from "@/lib/api-client";
import { hasCode } from "@/lib/error-message";
import type { RepositoryAnswer } from "../answers-by-name";
import { chosenRepositoriesQuery, exclusionsQuery, repositoriesQuery, saveChosenRepositories } from "../queries";
import { nextChoice, notChoosing, type Choice } from "./state";

/** What the section reads: still loading, both lists, or a failure of either. */
export type Reading =
    | { readonly status: "loading" }
    | {
          readonly status: "ready";
          /** What the installation reaches now, A to Z. */
          readonly repositories: readonly RepositoryAnswer[];
          /** What the project keeps as its own, A to Z. */
          readonly saved: readonly string[];
          readonly refreshing: boolean;
          /** What the last refresh failed with, while the list shown is the one before it; undefined when it did not fail. */
          readonly refreshFailure: unknown;
      }
    | { readonly status: "failed"; readonly error: unknown };

/** What the repositories step is and what a person can do in it. */
export type Step = {
    readonly reading: Reading;
    readonly choice: Choice;
    readonly saving: boolean;
    /** What the last save was refused or failed with; undefined until a save fails, and again once the person acts. */
    readonly failure: unknown;
    /** The unticked repositories the project keeps that hold exclusions, which saving removes, A to Z. */
    readonly losing: readonly string[];
    /** True while the exclusions of an unticked saved repository are being read or could not be read, so what saving removes is not known. */
    readonly losingUnknown: boolean;
    readonly open: () => void;
    readonly cancel: () => void;
    readonly toggle: (name: string) => void;
    readonly search: (text: string) => void;
    readonly goTo: (page: number) => void;
    /** Reads what the installation reaches again, keeping every tick. */
    readonly refresh: () => void;
    /** Reads again whichever read failed. */
    readonly retry: () => void;
    readonly save: () => void;
};

/**
 * The repositories the installation of a connected project reaches and the ones the project keeps, with what a person
 * does to choose among them. Both are read through Query; the ticks, the search and the page are the step's own, so
 * they stay while the person searches, pages or refreshes. A save the code host refuses for a repository it no longer
 * reaches reads the reached list again and keeps every tick.
 * @param runtime the app's runtime, from the router's context
 * @param queryClient the app's query client, from the router's context
 * @param organization the organization's address name
 * @param project the project's address name
 * @returns the reading, the choice and the actions
 */
export function useRepositoryChoice(
    runtime: AppRuntime,
    queryClient: QueryClient,
    organization: string,
    project: string,
): Step {
    const reached = useQuery(repositoriesQuery(runtime, organization, project));
    const chosen = useQuery(chosenRepositoriesQuery(runtime, organization, project));
    const [choice, dispatch] = useReducer(nextChoice, notChoosing);
    const saved = chosen.data ?? [];
    const save = useMutation({
        mutationFn: (names: readonly string[]) =>
            saveChosenRepositories(runtime, queryClient, organization, project, names),
        onSuccess: () => {
            dispatch({ type: "close" });
        },
        onError: (error) => {
            if (hasCode(error, REPOSITORY_NOT_REACHED)) {
                void reached.refetch();
            }
        },
    });
    // Only the repositories this choice would unchoose matter, so only those are asked for their exclusions.
    const unticked = choice.editing ? saved.filter((name) => !choice.ticked.has(name)) : [];
    const { losing, losingUnknown } = useQueries({
        queries: unticked.map((name) => exclusionsQuery(runtime, organization, project, name)),
        combine: (results) => ({
            losing: unticked.filter((_, index) => (results[index]?.data?.size ?? 0) > 0),
            losingUnknown: results.some((result) => result.data === undefined),
        }),
    });
    const reading: Reading =
        reached.data === undefined && reached.isError
            ? { status: "failed", error: reached.error }
            : chosen.data === undefined && chosen.isError
              ? { status: "failed", error: chosen.error }
              : reached.data === undefined || chosen.data === undefined
                ? { status: "loading" }
                : {
                      status: "ready",
                      repositories: reached.data,
                      saved: chosen.data,
                      refreshing: reached.isFetching,
                      refreshFailure: reached.isRefetchError ? reached.error : undefined,
                  };
    return {
        reading,
        choice,
        saving: save.isPending,
        failure: save.error ?? undefined,
        losing,
        losingUnknown,
        open: () => {
            save.reset();
            dispatch({ type: "open", saved });
        },
        cancel: () => {
            save.reset();
            dispatch({ type: "close" });
        },
        toggle: (name) => {
            dispatch({ type: "toggle", name });
        },
        search: (text) => {
            dispatch({ type: "search", text });
        },
        goTo: (page) => {
            dispatch({ type: "go-to", page });
        },
        refresh: () => {
            void reached.refetch();
        },
        retry: () => {
            if (reached.isError) {
                void reached.refetch();
            }
            if (chosen.isError) {
                void chosen.refetch();
            }
        },
        save: () => {
            save.mutate([...choice.ticked]);
        },
    };
}
