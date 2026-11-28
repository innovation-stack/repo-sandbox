import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Field } from "./field";

const meta = {
    title: "Primitives/Field",
    tags: ["acceptance"],
    component: Field,
    args: { label: "Project name" },
    decorators: [
        (Story) => (
            <div className="max-w-lg">
                <Story />
            </div>
        ),
    ],
} satisfies Meta<typeof Field>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AtRest: Story = {
    play: async ({ canvas }) => {
        const input = canvas.getByLabelText("Project name");
        await expect(input).toHaveValue("");
        await expect(input).not.toBeInvalid();
        await expect(input).toHaveAccessibleDescription("");
    },
};

export const Filled: Story = {
    args: { defaultValue: "Billing" },
    play: async ({ canvas }) => {
        await expect(canvas.getByLabelText("Project name")).toHaveValue("Billing");
    },
};

export const WithHint: Story = {
    args: { hint: "Letters, numbers and dashes." },
    play: async ({ canvas }) => {
        await expect(canvas.getByLabelText("Project name")).toHaveAccessibleDescription("Letters, numbers and dashes.");
    },
};

export const WithError: Story = {
    args: { defaultValue: "Bi", hint: "Letters, numbers and dashes.", error: "A name has at least three characters." },
    play: async ({ canvas }) => {
        const input = canvas.getByLabelText("Project name");
        await expect(canvas.getByRole("alert")).toHaveTextContent("A name has at least three characters.");
        await expect(input).toBeInvalid();
        await expect(input).toHaveAccessibleDescription(
            "A name has at least three characters. Letters, numbers and dashes.",
        );
    },
};

export const Checking: Story = {
    args: { defaultValue: "Billing", status: { state: "checking", text: "Checking" } },
    play: async ({ canvas }) => {
        await expect(canvas.getByRole("status")).toHaveTextContent("Checking");
        await expect(canvas.getByLabelText("Project name")).toHaveAccessibleDescription("Checking");
    },
};

export const Available: Story = {
    args: { defaultValue: "Billing", status: { state: "available", text: "Available" } },
    play: async ({ canvas }) => {
        await expect(canvas.getByRole("status")).toHaveTextContent("Available");
        await expect(canvas.getByLabelText("Project name")).toHaveAccessibleDescription("Available");
    },
};

export const ReadOnlyWhileSaving: Story = {
    args: { defaultValue: "Billing", readOnly: true },
    play: async ({ canvas }) => {
        await expect(canvas.getByLabelText("Project name")).toHaveAttribute("readonly");
    },
};

export const Disabled: Story = {
    args: { defaultValue: "Billing", disabled: true },
    play: async ({ canvas }) => {
        await expect(canvas.getByLabelText("Project name")).toBeDisabled();
    },
};
