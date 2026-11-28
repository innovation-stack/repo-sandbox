import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Input } from "./input";
import { Label } from "./label";

const meta = {
    title: "Primitives/Label",
    tags: ["acceptance"],
    component: Label,
} satisfies Meta<typeof Label>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A label names its field: pressing it focuses the field. */
export const NamesItsField: Story = {
    render: () => (
        <div className="grid gap-spacing-s">
            <Label htmlFor="project-name">Project name</Label>
            <Input id="project-name" />
        </div>
    ),
    play: async ({ canvas, userEvent }) => {
        await userEvent.click(canvas.getByText("Project name"));
        await expect(canvas.getByRole("textbox", { name: "Project name" })).toHaveFocus();
    },
};
