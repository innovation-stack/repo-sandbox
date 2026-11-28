import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";
import { Button } from "./button";
import { Textarea } from "./textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "./dialog";

const meta = {
    title: "Primitives/Dialog",
    tags: ["acceptance"],
    component: Dialog,
    render: (args) => (
        <Dialog {...args}>
            <DialogTrigger render={<Button />}>Create project</DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Create project</DialogTitle>
                    <DialogDescription>Give the project a name.</DialogDescription>
                </DialogHeader>
            </DialogContent>
        </Dialog>
    ),
} satisfies Meta<typeof Dialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** It opens over the page, is named by its title, closes on Escape and gives focus back to what opened it. */
export const OpensAndCloses: Story = {
    play: async ({ canvas, userEvent }) => {
        const opener = canvas.getByRole("button", { name: "Create project" });
        await userEvent.click(opener);
        const opened = await screen.findByRole("dialog", { name: "Create project" });
        await waitFor(() => expect(opened).toBeVisible());
        await userEvent.keyboard("{Escape}");
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        await expect(opener).toHaveFocus();
    },
};

/** However long its content, a dialog stays inside the window and scrolls, and a field that grows with a paste stops at half the window. */
export const StaysInsideTheWindow: Story = {
    render: (args) => (
        <Dialog {...args}>
            <DialogTrigger render={<Button />}>Create project</DialogTrigger>
            <DialogContent>
                <DialogTitle>Create project</DialogTitle>
                <Textarea
                    aria-label="Key"
                    defaultValue={Array.from({ length: 200 }, (_, line) => `line ${line}`).join("\n")}
                />
                <div className="h-screen" />
                <Button>Save</Button>
            </DialogContent>
        </Dialog>
    ),
    play: async ({ canvas, userEvent }) => {
        await userEvent.click(canvas.getByRole("button", { name: "Create project" }));
        const opened = await screen.findByRole("dialog", { name: "Create project" });
        await waitFor(() => expect(opened.getBoundingClientRect().height).toBeLessThanOrEqual(window.innerHeight));
        await expect(opened.scrollHeight).toBeGreaterThan(opened.clientHeight);
        await expect(screen.getByRole("textbox", { name: "Key" }).getBoundingClientRect().height).toBeLessThanOrEqual(
            window.innerHeight / 2,
        );
    },
};
