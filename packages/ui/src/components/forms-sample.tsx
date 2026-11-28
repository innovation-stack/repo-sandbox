import { expect } from "storybook/test";
import type { StoryObj } from "@storybook/react-vite";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "./button";
import { Field, type FieldStatus } from "./field";

// The form rules of docs/design-language.md, each shown as a form a screen would build from Field and Button. The page
// is drawn here rather than with the foundations' page, since a component reaches components and not foundations.

/** The shortest name the sample form accepts. */
const shortest = 3;

/** How long the sample check takes, so the status can be seen. */
const checkMilliseconds = 600;

/**
 * A part of the page, with its heading.
 * @param props its heading and what it shows
 * @param props.title what the part shows
 * @param props.children the sample
 * @returns a block with a second-level heading
 */
function Part({ title, children }: { readonly title: string; readonly children: ReactNode }) {
    return (
        <section className="flex flex-col gap-spacing-md">
            <h2 className="text-xl font-semibold">{title}</h2>
            {children}
        </section>
    );
}

/**
 * The actions of a form, in the order the rules give: the one that completes it, then Cancel, from the start edge.
 * @param props the completing action
 * @param props.complete its name
 * @returns the two buttons
 */
function Actions({ complete }: { readonly complete: string }) {
    return (
        <div className="flex gap-spacing-xs">
            <Button type="submit">{complete}</Button>
            <Button type="button" variant="outline">
                Cancel
            </Button>
        </div>
    );
}

/**
 * A short form on its own page: no border or card, one reading column. Its error appears when the person leaves the
 * field or submits and then follows what they type; its status appears once the name passes the rule, and says
 * Checking, then Available.
 * @returns the form
 */
function NewProject() {
    const [name, setName] = useState("");
    const [left, setLeft] = useState(false);
    const [checked, setChecked] = useState("");
    const long = name.length >= shortest;
    useEffect(() => {
        if (!long) {
            return undefined;
        }
        const timer = setTimeout(() => {
            setChecked(name);
        }, checkMilliseconds);
        return () => {
            clearTimeout(timer);
        };
    }, [long, name]);
    const status: FieldStatus | undefined = !long
        ? undefined
        : checked === name
          ? { state: "available", text: "Available" }
          : { state: "checking", text: "Checking" };
    return (
        <form
            aria-label="New project"
            noValidate
            onSubmit={(event) => {
                event.preventDefault();
                setLeft(true);
            }}
            className="flex max-w-lg flex-col gap-spacing-lg"
        >
            <Field
                label="Project name"
                hint="Letters, numbers and dashes."
                autoComplete="off"
                value={name}
                onChange={(event) => {
                    setName(event.target.value);
                }}
                onBlur={() => {
                    setLeft(true);
                }}
                error={left && !long ? "A name has at least three characters." : undefined}
                status={status}
            />
            <Actions complete="Create project" />
        </form>
    );
}

/**
 * A form that shares its page with other content, in a card.
 * @returns the card and its form
 */
function InACard() {
    return (
        <form
            aria-label="Owner details"
            noValidate
            className="flex max-w-lg flex-col gap-spacing-lg rounded-surface border border-border bg-card p-spacing-lg text-card-foreground"
        >
            <h3 className="text-lg font-semibold">Owner details</h3>
            <Field label="Owner" hint="Who answers for this project." defaultValue="Dana Okoye" />
            <Field label="Contact address" hint="Where questions about it are sent." defaultValue="dana@example.com" />
            <Actions complete="Save details" />
        </form>
    );
}

/**
 * A form that opens from a control, in a raised layer, telling the consequence it cannot undo.
 * @returns the layer and its form
 */
function InARaisedLayer() {
    return (
        <form
            aria-label="Delete project"
            noValidate
            className="flex max-w-lg flex-col gap-spacing-lg rounded-surface border border-border bg-popover p-spacing-lg text-popover-foreground shadow-(--shadow-elevation-2)"
        >
            <h3 className="text-lg font-semibold">Delete project</h3>
            <p className="text-sm">Deleting Billing removes its runs and notes for everyone. This cannot be undone.</p>
            <Actions complete="Delete project" />
        </form>
    );
}

/**
 * The page of form rules, each shown once.
 * @returns the page
 */
export function FormsPage() {
    return (
        <article className="flex flex-col gap-spacing-xl bg-background p-spacing-md text-foreground">
            <h1 className="text-3xl font-bold">Forms</h1>
            <Part title="On its own page">
                <NewProject />
            </Part>
            <Part title="In a card">
                <InACard />
            </Part>
            <Part title="In a raised layer">
                <InARaisedLayer />
            </Part>
        </article>
    );
}

/** What the Forms page shows, checked in its story. */
export const playForms: NonNullable<StoryObj["play"]> = async ({ canvas, userEvent }) => {
    const form = canvas.getByRole("form", { name: "New project" });
    await expect(getComputedStyle(form).borderTopWidth).toBe("0px");
    await expect(form.closest("[class*='bg-card']")).toBeNull();

    const input = canvas.getByLabelText("Project name");
    const hint = canvas.getByText("Letters, numbers and dashes.");
    await expect(input.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(hint.getBoundingClientRect().height).toBeLessThanOrEqual(
        parseFloat(getComputedStyle(hint).lineHeight) * 1.5,
    );
    await expect(form.getBoundingClientRect().width).toBeLessThanOrEqual(
        canvas.getByRole("heading", { level: 1 }).parentElement?.getBoundingClientRect().width ?? 0,
    );

    const buttons = [...form.querySelectorAll("button")].map((button) => button.textContent);
    await expect(buttons).toEqual(["Create project", "Cancel"]);

    await userEvent.type(input, "Bi");
    await expect(canvas.queryByRole("alert")).toBeNull();
    await userEvent.tab();
    await expect(canvas.getByRole("alert")).toHaveTextContent("A name has at least three characters.");
};
