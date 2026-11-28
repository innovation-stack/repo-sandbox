import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "./button";
import { Detail, DetailList, DetailsSection, Sections } from "./details";
import { NoDataState } from "./no-data-state";

const meta = {
    title: "Frame/Details",
    tags: ["acceptance"],
    component: DetailsSection,
    args: { title: "Details", children: null },
} satisfies Meta<typeof DetailsSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Facts: Story = {
    render: (args) => (
        <DetailsSection {...args}>
            <DetailList>
                <Detail label="Name">
                    <span className="font-medium">hello</span>
                </Detail>
                <Detail label="Address">/default/hello</Detail>
            </DetailList>
        </DetailsSection>
    ),
};

export const WithAnActionAtTheEnd: Story = {
    render: (args) => (
        <DetailsSection {...args} action={<Button variant="destructive">Delete</Button>}>
            <DetailList>
                <Detail label="Name">
                    <span className="font-medium">hello</span>
                </Detail>
            </DetailList>
        </DetailsSection>
    ),
};

export const SectionWithNoData: Story = {
    args: { title: "Code host" },
    render: (args) => (
        <DetailsSection {...args}>
            <NoDataState compact title="No code host connected" message="Connect this project to reach its code.">
                <Button>Connect</Button>
            </NoDataState>
        </DetailsSection>
    ),
};

export const StackedSections: Story = {
    render: (args) => (
        <Sections>
            <DetailsSection {...args} action={<Button variant="destructive">Delete</Button>}>
                <DetailList>
                    <Detail label="Name">
                        <span className="font-medium">hello</span>
                    </Detail>
                </DetailList>
            </DetailsSection>
            <DetailsSection title="Code host">
                <NoDataState compact title="No code host connected" message="Connect this project to reach its code.">
                    <Button>Connect</Button>
                </NoDataState>
            </DetailsSection>
        </Sections>
    ),
};
