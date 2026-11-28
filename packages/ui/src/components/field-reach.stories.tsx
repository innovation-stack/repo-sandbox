import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Field } from "./field";

// The accessibility check runs on every story in each theme, density and tier; this one holds a field that says both an
// error and a status, which no single field story does.
const meta = {
    title: "Primitives/Field/Reach",
    tags: ["acceptance"],
    component: Field,
} satisfies Meta<typeof Field>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Reach: Story = {
    name: "A field's error and status reach a screen reader by name",
    args: {
        label: "Project name",
        hint: "Letters, numbers and dashes.",
        defaultValue: "Bi",
        error: "A name has at least three characters.",
        status: { state: "checking", text: "Checking" },
    },
    play: async ({ canvas }) => {
        const input = canvas.getByLabelText("Project name");
        await expect(canvas.getByRole("alert")).toHaveTextContent("A name has at least three characters.");
        await expect(canvas.getByRole("status")).toHaveTextContent("Checking");
        await expect(input).toBeInvalid();
        await expect(input).toHaveAccessibleDescription(
            "A name has at least three characters. Checking Letters, numbers and dashes.",
        );
    },
};
