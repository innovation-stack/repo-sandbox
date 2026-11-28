import {
    ORGANIZATION_ADDRESS_RESERVED,
    ORGANIZATION_NAME_NEEDS_LETTERS_OR_DIGITS,
    ORGANIZATION_NAME_TAKEN,
} from "@repo-sandbox/http-api/error-codes";
import { Button } from "@repo-sandbox/ui/components/button";
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@repo-sandbox/ui/components/dialog";
import { Field } from "@repo-sandbox/ui/components/field";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { CircleAlert, LoaderCircle, Plus } from "lucide-react";
import { useRef, useState } from "react";
import {
    canSubmitName,
    freeResultOf,
    freeStandingOf,
    Rule,
    writtenStandings,
    type FreeAnswer,
} from "@/features/project/name-checklist";
import { reasonOf, ruleProblem } from "@/features/project/name-rules";
import type { AppRuntime } from "@/lib/api-client";
import { errorMessage, hasCode } from "@/lib/error-message";
import { m } from "@/lib/paraglide/messages.js";
import { createOrganization, isNameFree, organizationsKey } from "./queries";

/** Wait this long after the last key before asking whether the name is free. */
const pauseInTypingMilliseconds = 400;

/** The codes of a refusal of the name itself, whose reason shows beside the field. */
const nameRefusals = [
    ORGANIZATION_NAME_TAKEN,
    ORGANIZATION_NAME_NEEDS_LETTERS_OR_DIGITS,
    ORGANIZATION_ADDRESS_RESERVED,
] as const;

/**
 * Whether a failed creation refused the name, rather than failing for another reason.
 * @param error what the creation rejected with
 * @returns true when the failure carries the code of a refused name
 */
const refusesName = (error: unknown) => nameRefusals.some((code) => hasCode(error, code));

/**
 * The create form, as the create project form is: the name field with the notice that a name is final, and the rules
 * as a checklist that follows the name as it is typed, the last of them asking, after a pause in typing, whether the
 * name is free. A refused name shows its reason between the field and its hint and stays typed. A failure shows above the
 * buttons; only a failure that may pass on a second try offers Try again.
 * A created organization takes the person to its page, at the address name the answer holds.
 * @param props the app's runtime, and whether the layer is open: once it closes, the field tells nothing while the layer
 * fades out
 * @returns the form
 */
function CreateOrganizationForm({ runtime, open }: { readonly runtime: AppRuntime; readonly open: boolean }) {
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const fieldRef = useRef<HTMLInputElement>(null);
    // What the last check found, for the name it asked about; a check of a name the person typed past is dropped.
    const [answer, setAnswer] = useState<FreeAnswer>();
    const answerRef = useRef(answer);
    const create = useMutation({
        mutationFn: (typed: string) => createOrganization(runtime, typed),
        // The mutation stays pending until the list holds the new organization, so the start never shows a stale list.
        onSuccess: () =>
            queryClient.invalidateQueries({ queryKey: organizationsKey, refetchType: "all" }).catch(() => undefined),
    });
    const refused = create.isError && refusesName(create.error);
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
                if (refusesName(error)) {
                    formApi.setFieldMeta("name", (meta) => ({
                        ...meta,
                        errorMap: { ...meta.errorMap, onSubmit: errorMessage(error) },
                    }));
                    fieldRef.current?.focus();
                }
                return;
            }
            // The address comes from the created organization, never from the typed name.
            await navigate({ to: "/$organization", params: { organization: created.slug } });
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
                            ? m.organization_create_reason_taken()
                            : undefined;
                    },
                    onChange: ({ value }) => (ruleProblem(value) === undefined ? undefined : "broken"),
                    onChangeAsyncDebounceMs: pauseInTypingMilliseconds,
                    onChangeAsync: async ({ value }) => {
                        // A check that cannot be answered leaves the answer unknown; creating still refuses a used name.
                        const free = await isNameFree(queryClient, runtime, value).catch(() => undefined);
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
                              ? m.organization_create_reason_taken()
                              : undefined);
                    const [length, characters] = writtenStandings(name);
                    const { standing: freeStanding } = freeStandingOf(name, answer);
                    return (
                        <>
                            <Field
                                ref={fieldRef}
                                name={field.name}
                                label={m.organization_create_name_label()}
                                hint={m.organization_create_final_notice()}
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
                                    {m.organization_create_rule_free()}
                                </Rule>
                            </ul>
                            {create.isError && !refused ? (
                                <div role="alert" className="flex items-start gap-spacing-xs text-sm text-destructive">
                                    <CircleAlert aria-hidden="true" className="mt-spacing-3xs size-4 shrink-0" />
                                    <div>
                                        <p className="font-semibold">{m.organization_create_failed_title()}</p>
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
                                            {m.organization_create_creating()}
                                        </>
                                    ) : create.isError && !refused ? (
                                        m.project_list_retry()
                                    ) : (
                                        m.organization_create_action()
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
 * The control that creates an organization, and the raised layer it opens over the organizations page: the form with
 * its title. The form starts empty each time the layer opens.
 * @param props the app's runtime
 * @returns the button and the layer
 * @user-journey create-an-organization
 */
export function CreateOrganizationDialog({ runtime }: { readonly runtime: AppRuntime }) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger render={<Button size="lg" />}>
                <Plus data-icon="inline-start" aria-hidden="true" />
                {m.organization_create_action()}
            </DialogTrigger>
            <DialogContent showCloseButton={false} className="sm:max-w-md">
                <DialogTitle>{m.organization_create_action()}</DialogTitle>
                <CreateOrganizationForm runtime={runtime} open={open} />
            </DialogContent>
        </Dialog>
    );
}
