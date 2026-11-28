import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "./input-group";

const meta = {
    title: "Primitives/Input group",
    tags: ["acceptance"],
    component: InputGroup,
} satisfies Meta<typeof InputGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A field with text before it, as for an address that starts the same for every project. */
export const WithAddon: Story = {
    render: (args) => (
        <InputGroup {...args}>
            <InputGroupAddon>
                <InputGroupText>repo_sandbox.app/</InputGroupText>
            </InputGroupAddon>
            <InputGroupInput aria-label="Address name" />
        </InputGroup>
    ),
    play: async ({ canvas, userEvent }) => {
        await expect(canvas.getByText("repo_sandbox.app/")).toBeVisible();
        const field = canvas.getByRole("textbox", { name: "Address name" });
        await userEvent.type(field, "billing");
        await expect(field).toHaveValue("billing");
    },
};
