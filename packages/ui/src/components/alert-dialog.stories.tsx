import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor } from "storybook/test";
import { Button } from "./button";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "./alert-dialog";

const onConfirm = fn();

const meta = {
    title: "Primitives/Alert dialog",
    tags: ["acceptance"],
    component: AlertDialog,
    render: (args) => (
        <AlertDialog {...args}>
            <AlertDialogTrigger render={<Button variant="destructive" />}>Delete project</AlertDialogTrigger>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Delete Billing</AlertDialogTitle>
                    <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={onConfirm}>Delete</AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    ),
} satisfies Meta<typeof AlertDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** It asks before it acts: cancelling changes nothing, confirming does the action once. */
export const AsksBeforeActing: Story = {
    play: async ({ canvas, userEvent }) => {
        await userEvent.click(canvas.getByRole("button", { name: "Delete project" }));
        const opened = await screen.findByRole("alertdialog", { name: "Delete Billing" });
        await waitFor(() => expect(opened).toBeVisible());
        await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
        await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
        await expect(onConfirm).not.toHaveBeenCalled();
        await userEvent.click(canvas.getByRole("button", { name: "Delete project" }));
        await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
        await expect(onConfirm).toHaveBeenCalledOnce();
    },
};
