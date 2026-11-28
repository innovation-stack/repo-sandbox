import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Input } from "./input";

const meta = {
    title: "Primitives/Input",
    tags: ["acceptance"],
    component: Input,
    args: { "aria-label": "Project name", placeholder: "Billing" },
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
    play: async ({ canvas, userEvent }) => {
        const field = canvas.getByRole("textbox", { name: "Project name" });
        await userEvent.type(field, "Checkout");
        await expect(field).toHaveValue("Checkout");
    },
};

export const Invalid: Story = {
    args: { "aria-invalid": true },
    play: async ({ canvas }) => {
        await expect(canvas.getByRole("textbox", { name: "Project name" })).toBeInvalid();
    },
};

export const Disabled: Story = {
    args: { disabled: true },
    play: async ({ canvas }) => {
        await expect(canvas.getByRole("textbox", { name: "Project name" })).toBeDisabled();
    },
};
