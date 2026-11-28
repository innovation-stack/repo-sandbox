import type { Meta, StoryObj } from "@storybook/react-vite";
import { FormsPage, playForms } from "./forms-sample";

// The form rules of docs/design-language.md, each shown as a form a screen would build from Field and Button. The page
// is drawn in a sibling file rather than with the foundations' page, since a component reaches components and not foundations.

const meta = {
    title: "Design language/Forms",
    tags: ["acceptance"],
    parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Forms: Story = {
    render: () => <FormsPage />,
    play: playForms,
};
