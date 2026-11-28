import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Textarea } from "./textarea";

const meta = {
    title: "Primitives/Textarea",
    tags: ["acceptance"],
    component: Textarea,
    args: { "aria-label": "Notes" },
} satisfies Meta<typeof Textarea>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
    play: async ({ canvas, userEvent }) => {
        const field = canvas.getByRole("textbox", { name: "Notes" });
        await userEvent.type(field, "First line");
        await expect(field).toHaveValue("First line");
    },
};

export const Invalid: Story = {
    args: { "aria-invalid": true },
    play: async ({ canvas }) => {
        await expect(canvas.getByRole("textbox", { name: "Notes" })).toBeInvalid();
    },
};
