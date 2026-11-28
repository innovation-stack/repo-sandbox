import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Separator } from "./separator";

const meta = {
    title: "Primitives/Separator",
    tags: ["acceptance"],
    component: Separator,
} satisfies Meta<typeof Separator>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Horizontal: Story = {
    play: async ({ canvasElement }) => {
        await expect(canvasElement.querySelector("[data-orientation=horizontal]")).toBeVisible();
    },
};

export const Vertical: Story = {
    args: { orientation: "vertical" },
    render: (args) => (
        <div className="flex h-8 items-center">
            <Separator {...args} />
        </div>
    ),
    play: async ({ canvasElement }) => {
        await expect(canvasElement.querySelector("[data-orientation=vertical]")).toBeVisible();
    },
};
