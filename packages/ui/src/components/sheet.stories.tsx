import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";
import { Button } from "./button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "./sheet";

const meta = {
    title: "Primitives/Sheet",
    tags: ["acceptance"],
    component: Sheet,
    render: (args) => (
        <Sheet {...args}>
            <SheetTrigger render={<Button variant="outline" />}>Open files</SheetTrigger>
            <SheetContent side="right">
                <SheetHeader>
                    <SheetTitle>Files</SheetTitle>
                    <SheetDescription>The files of the repository.</SheetDescription>
                </SheetHeader>
            </SheetContent>
        </Sheet>
    ),
} satisfies Meta<typeof Sheet>;

export default meta;
type Story = StoryObj<typeof meta>;

/** It slides in from the side over the page, is named by its title and closes on Escape. */
export const OpensAndCloses: Story = {
    play: async ({ canvas, userEvent }) => {
        await userEvent.click(canvas.getByRole("button", { name: "Open files" }));
        const opened = await screen.findByRole("dialog", { name: "Files" });
        await waitFor(() => expect(opened).toBeVisible());
        await userEvent.keyboard("{Escape}");
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    },
};
