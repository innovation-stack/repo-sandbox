import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "./empty";

const meta = {
    title: "Primitives/Empty",
    tags: ["acceptance"],
    component: Empty,
} satisfies Meta<typeof Empty>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
    render: (args) => (
        <Empty {...args}>
            <EmptyHeader>
                <EmptyTitle>No projects yet</EmptyTitle>
                <EmptyDescription>Projects appear here once one is created.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>Create the first one to start.</EmptyContent>
        </Empty>
    ),
    play: async ({ canvas }) => {
        await expect(canvas.getByText("No projects yet")).toBeVisible();
        await expect(canvas.getByText("Projects appear here once one is created.")).toBeVisible();
    },
};
