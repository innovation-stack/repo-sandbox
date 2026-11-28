import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Button } from "./button";
import { ErrorState } from "./error-state";

const meta = {
    title: "Frame/Error state",
    tags: ["acceptance"],
    component: ErrorState,
    args: { title: "Orders could not be shown", message: "Something went wrong on our side. Try again in a moment." },
} satisfies Meta<typeof ErrorState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MessageOnly: Story = {
    play: async ({ canvas, canvasElement }) => {
        const alert = canvas.getByRole("alert");
        await expect(alert).toHaveTextContent("Orders could not be shown");
        await expect(alert).toHaveTextContent("Something went wrong on our side. Try again in a moment.");
        await expect(canvasElement.querySelector("svg")).toBeVisible();
    },
};

export const WithTryAgain: Story = {
    args: { children: <Button variant="outline">Try again</Button> },
    play: async ({ canvas }) => {
        await expect(canvas.getByRole("button", { name: "Try again" })).toBeVisible();
    },
};

export const CompactInASection: Story = {
    args: { compact: true, children: <Button variant="outline">Try again</Button> },
};
