import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Button } from "./button";
import { NoDataState } from "./no-data-state";

const meta = {
    title: "Frame/No-data state",
    tags: ["acceptance"],
    component: NoDataState,
    args: { title: "No orders yet", message: "Orders appear here once a customer places one." },
} satisfies Meta<typeof NoDataState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MessageOnly: Story = {
    play: async ({ canvas, canvasElement }) => {
        await expect(canvas.getByText("No orders yet")).toBeVisible();
        await expect(canvas.getByText("Orders appear here once a customer places one.")).toBeVisible();
        await expect(canvasElement.querySelector("svg")).toBeVisible();
        await expect(canvas.queryByRole("button")).toBeNull();
    },
};

export const WithNextStep: Story = {
    args: { children: <Button>Create an order</Button> },
    play: async ({ canvas }) => {
        await expect(canvas.getByRole("button", { name: "Create an order" })).toBeVisible();
    },
};

export const CompactInASection: Story = {
    args: { compact: true, children: <Button>Create an order</Button> },
};
