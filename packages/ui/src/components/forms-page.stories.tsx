import type { Meta, StoryObj } from "@storybook/react-vite";
import { FormsPage, playForms } from "./forms-sample";

// The Forms page under the accessibility check in each theme, density and tier, named by what the page shows.
const meta = {
    title: "Design language/Forms/Page",
    tags: ["acceptance"],
    parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Page: Story = {
    render: () => <FormsPage />,
    play: playForms,
    name: "A short form on its own page shows no border or card, a one-line hint under its field and its actions in the rules' order",
};
