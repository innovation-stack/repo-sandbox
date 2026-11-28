import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { Button } from "./button";
import { ConfirmationWindow } from "./confirmation-window";

const name = "Billing platform";

const meta = {
    title: "Frame/Confirmation window",
    tags: ["acceptance"],
    component: ConfirmationWindow,
    args: {
        trigger: <Button variant="destructive">Delete project</Button>,
        title: `Delete ${name}`,
        description: "This deletes the project and everything in it. It cannot be undone.",
        name,
        typeLabel: "Type the project name to confirm",
        confirmLabel: "Delete project",
        cancelLabel: "Cancel",
        retryLabel: "Try again",
        busyLabel: "Deleting",
        onConfirm: fn(),
    },
} satisfies Meta<typeof ConfirmationWindow>;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = Parameters<NonNullable<Story["play"]>>[0]["canvas"];

/**
 * Presses the control that opens the window, as a person does.
 * @param canvas the story's canvas
 * @returns the window once it is open
 */
const open = async (canvas: Canvas) => {
    await userEvent.click(canvas.getByRole("button", { name: "Delete project" }));
    return screen.findByRole("alertdialog");
};

export const AtRest: Story = {
    play: async ({ canvas }) => {
        const dialog = await open(canvas);
        await expect(dialog).toHaveAccessibleName(`Delete ${name}`);
        // The field takes focus first, and nothing can be confirmed until the name is typed.
        await waitFor(() => expect(screen.getByLabelText("Type the project name to confirm")).toHaveFocus());
        await expect(screen.getByRole("button", { name: "Delete project" })).toBeDisabled();
    },
};

export const NameDoesNotMatch: Story = {
    play: async ({ canvas }) => {
        await open(canvas);
        await userEvent.type(await screen.findByLabelText("Type the project name to confirm"), "Billing");
        await expect(screen.getByRole("button", { name: "Delete project" })).toBeDisabled();
    },
};

export const NameMatches: Story = {
    play: async ({ canvas, args }) => {
        await open(canvas);
        await userEvent.type(await screen.findByLabelText("Type the project name to confirm"), name);
        const confirm = screen.getByRole("button", { name: "Delete project" });
        await expect(confirm).toBeEnabled();
        await userEvent.keyboard("{Enter}");
        await expect(args.onConfirm).toHaveBeenCalledOnce();
    },
};

export const Busy: Story = {
    args: { busy: true },
    play: async ({ canvas }) => {
        await open(canvas);
        await expect(screen.getByRole("button", { name: "Deleting" })).toBeDisabled();
        await expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
        // Escape does not close it while the work is on its way.
        await userEvent.keyboard("{Escape}");
        await waitFor(() => expect(screen.getByRole("alertdialog")).toBeVisible());
    },
};

export const AfterFailure: Story = {
    args: { failure: { title: "The project was not deleted", message: "The server did not answer. Try again." } },
    play: async ({ canvas }) => {
        await open(canvas);
        await expect(screen.getByRole("alert")).toHaveTextContent("The project was not deleted");
        await userEvent.type(await screen.findByLabelText("Type the project name to confirm"), name);
        await expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
    },
};

export const FocusReturns: Story = {
    play: async ({ canvas }) => {
        await open(canvas);
        await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
        await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
        await expect(canvas.getByRole("button", { name: "Delete project" })).toHaveFocus();
    },
};
