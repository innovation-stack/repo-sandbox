import { PROJECT_NAME_NEEDS_LETTERS_OR_DIGITS, PROJECT_NAME_TAKEN } from "@repo-sandbox/http-api/error-codes";
import { Button } from "@repo-sandbox/ui/components/button";
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@repo-sandbox/ui/components/dialog";
import { Field } from "@repo-sandbox/ui/components/field";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, LoaderCircle, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { errorMessage, hasCode } from "@/lib/error-message";
import { m } from "@/lib/paraglide/messages.js";
import { reasonOf, ruleProblem } from "@/features/project/name-rules";
import type { AppRuntime } from "@/lib/api-client";
import { canSubmitName, freeResultOf, freeStandingOf, Rule, writtenStandings, type FreeAnswer } from "./name-checklist";
import { createProject, isNameFree, projectsKey } from "./queries";

/** Wait this long after the last key before asking whether the name is free. */
const pauseInTypingMilliseconds = 400;

/**
 * The create form: the name field, whose hint is the notice that a name is final, and the rules as a checklist that
 * follows the name as it is typed, the last of them asking, after a pause in typing, whether the name is free. A refused
 * name, whether taken or without a Latin letter or digit, shows its reason between the field and its hint and stays
 * typed; nothing is created and the reason goes when the person edits the name. Create project waits while the name is
 * checked, shows creating in progress, and offers to try again after any other failure, whose message shows above it.
 * A created project is handed to `onCreated` with the address name the answer holds, never the typed name.
 * @param props the app's runtime, the address name of the organization the project is created in, what to do with a
 * created project's address name, and whether the layer is open: once it closes, the field tells nothing while the
 * layer fades out
 * @returns the form
 */
function CreateProjectForm({
    runtime,
    organization,
    onCreated,
    open,
}: {
    readonly runtime: AppRuntime;
    readonly organization: string;
    readonly onCreated: (project: string) => void;
    readonly open: boolean;
}) {
    const queryClient = useQueryClient();
    const fieldRef = useRef<HTMLInputElement>(null);
    // What the last check found, for the name it asked about; a check of a name the person typed past is dropped.
    const [answer, setAnswer] = useState<FreeAnswer>();
    const answerRef = useRef(answer);
    const create = useMutation({
        mutationFn: (typed: string) => createProject(runtime, organization, typed),
        // The mutation stays pending until the lists hold the new project, so the person never lands on stale data.
        onSuccess: () =>
            queryClient.invalidateQueries({ queryKey: projectsKey, refetchType: "all" }).catch(() => undefined),
    });
    const refused =
        create.isError &&
        (hasCode(create.error, PROJECT_NAME_TAKEN) || hasCode(create.error, PROJECT_NAME_NEEDS_LETTERS_OR_DIGITS));
    const form = useForm({
        defaultValues: { name: "" },
        onSubmitInvalid: () => {
            fieldRef.current?.focus();
        },
        onSubmit: async ({ value, formApi }) => {
            let created;
            try {
                created = await create.mutateAsync(value.name);
            } catch (error) {
                if (hasCode(error, PROJECT_NAME_TAKEN) || hasCode(error, PROJECT_NAME_NEEDS_LETTERS_OR_DIGITS)) {
                    formApi.setFieldMeta("name", (meta) => ({
                        ...meta,
                        errorMap: { ...meta.errorMap, onSubmit: errorMessage(error) },
                    }));
                    fieldRef.current?.focus();
                }
                return;
            }
            // The address comes from the created project, never from the typed name.
            onCreated(created.slug);
        },
    });

    return (
        <form
            noValidate
            onSubmit={(event) => {
                event.preventDefault();
                void form.handleSubmit();
            }}
            className="flex flex-col gap-spacing-4xl"
        >
            <form.Field
                name="name"
                validators={{
                    // A name that breaks a rule is refused at submit, with its reason beside the field; it is not checked.
                    onSubmit: ({ value }) => {
                        const broken = ruleProblem(value);
                        if (broken !== undefined) {
                            return reasonOf[broken]();
                        }
                        const known = answerRef.current;
                        return known?.name === value && known.free === false
                            ? m.project_create_reason_taken()
                            : undefined;
                    },
                    onChange: ({ value }) => (ruleProblem(value) === undefined ? undefined : "broken"),
                    onChangeAsyncDebounceMs: pauseInTypingMilliseconds,
                    onChangeAsync: async ({ value }) => {
                        // A check that cannot read the list leaves the answer unknown; creating still refuses a used name.
                        const free = await isNameFree(queryClient, runtime, organization, value).catch(() => undefined);
                        answerRef.current = { name: value, free };
                        setAnswer(answerRef.current);
                        return undefined;
                    },
                }}
            >
                {(field) => {
                    const name = field.state.value;
                    // A broken rule is told once the person has left the field, and follows what they type; a refusal at
                    // submit comes from the server.
                    const left = field.state.meta.isBlurred ? ruleProblem(field.state.value) : undefined;
                    const refusal =
                        (field.state.meta.errorMap.onSubmit as string | undefined) ??
                        (left !== undefined
                            ? reasonOf[left]()
                            : field.state.meta.isBlurred && answer?.name === field.state.value && answer.free === false
                              ? m.project_create_reason_taken()
                              : undefined);
                    const [length, characters] = writtenStandings(name);
                    const { standing: freeStanding } = freeStandingOf(name, answer);
                    return (
                        <>
                            <Field
                                ref={fieldRef}
                                name={field.name}
                                label={m.project_create_name_label()}
                                hint={m.project_create_final_notice()}
                                error={open ? refusal : undefined}
                                onBlur={field.handleBlur}
                                autoComplete="off"
                                value={name}
                                readOnly={create.isPending}
                                onChange={(event) => {
                                    field.handleChange(event.target.value);
                                }}
                            />
                            <ul
                                aria-label={m.project_create_rules_label()}
                                className="flex flex-col gap-spacing-3xs text-xs"
                            >
                                <Rule standing={length}>{m.project_create_rule_length()}</Rule>
                                <Rule standing={characters}>{m.project_create_rule_characters()}</Rule>
                                <Rule standing={freeStanding} result={freeResultOf(freeStanding)}>
                                    {m.project_create_rule_free()}
                                </Rule>
                            </ul>
                            {create.isError && !refused ? (
                                <div role="alert" className="flex items-start gap-spacing-xs text-sm text-destructive">
                                    <CircleAlert aria-hidden="true" className="mt-spacing-3xs size-4 shrink-0" />
                                    <div>
                                        <p className="font-semibold">{m.project_create_failed_title()}</p>
                                        <p>{errorMessage(create.error)}</p>
                                    </div>
                                </div>
                            ) : null}
                            <div className="flex items-center gap-spacing-xs">
                                <Button
                                    type="submit"
                                    size="lg"
                                    disabled={!canSubmitName(name, answer) || create.isPending}
                                    aria-busy={create.isPending}
                                >
                                    {create.isPending ? (
                                        <>
                                            <LoaderCircle
                                                data-icon="inline-start"
                                                aria-hidden="true"
                                                className="animate-spin motion-reduce:animate-none"
                                            />
                                            {m.project_create_creating()}
                                        </>
                                    ) : create.isError && !refused ? (
                                        m.project_list_retry()
                                    ) : (
                                        m.project_list_create()
                                    )}
                                </Button>
                                <DialogClose
                                    render={
                                        <Button
                                            variant="ghost"
                                            size="lg"
                                            // Pressing Cancel keeps focus in the field, so leaving it to cancel tells no error.
                                            onMouseDown={(event) => {
                                                event.preventDefault();
                                            }}
                                        />
                                    }
                                >
                                    {m.project_create_cancel()}
                                </DialogClose>
                            </div>
                        </>
                    );
                }}
            </form.Field>
        </form>
    );
}

/**
 * The control that creates a project, and the raised layer it opens over the project list: the form with its title.
 * The form starts empty each time the layer opens.
 * While the organization takes no project the button is unavailable and the reason shows beside it.
 * @param props the app's runtime, the address name of the organization the project is created in, what to do with a
 * created project's address name, and why creating is unavailable, if it is
 * @returns the button and the layer
 * @user-journey create-a-project
 */
export function CreateProjectDialog({
    runtime,
    organization,
    onCreated,
    unavailable,
}: {
    readonly runtime: AppRuntime;
    readonly organization: string;
    readonly onCreated: (project: string) => void;
    readonly unavailable?: string | undefined;
}) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <div className="flex flex-col items-end gap-spacing-xs">
                <DialogTrigger disabled={unavailable !== undefined} render={<Button size="lg" />}>
                    <Plus data-icon="inline-start" aria-hidden="true" />
                    {m.project_list_create()}
                </DialogTrigger>
                {unavailable === undefined ? null : (
                    <p role="status" className="max-w-prose text-sm text-muted-foreground">
                        {unavailable}
                    </p>
                )}
            </div>
            <DialogContent showCloseButton={false} className="sm:max-w-md">
                <DialogTitle>{m.project_list_create()}</DialogTitle>
                <CreateProjectForm runtime={runtime} organization={organization} onCreated={onCreated} open={open} />
            </DialogContent>
        </Dialog>
    );
}
