import type { Meta, StoryObj } from "@storybook/react-vite";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { expect } from "storybook/test";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "./item";

const rows = [
    { name: "Billing", text: "Last analysed yesterday." },
    { name: "Checkout", text: "Last analysed two days ago." },
    { name: "Catalogue", text: "Last analysed last week." },
] as const;

/**
 * A list of rows in a frame, each a link, so a row can be hovered, focused and selected.
 * @param props the rows, as list items
 * @param props.children the rows
 * @returns the list
 */
function Rows({ children }: { readonly children: ReactNode }) {
    return (
        <div className="max-w-xl">
            <ItemGroup>{children}</ItemGroup>
        </div>
    );
}

/** A link for a row to render as, as the app's router link is. */
// eslint-disable-next-line jsx-a11y-x/anchor-has-content -- the row gives the content as children
const Anchor = (props: ComponentProps<"a">) => <a {...props} />;

const meta = {
    title: "Frame/List row",
    tags: ["acceptance"],
    component: Item,
} satisfies Meta<typeof Item>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AtRest: Story = {
    render: () => (
        <Rows>
            {rows.map((row) => (
                <div key={row.name} role="listitem">
                    <Item render={<Anchor href="#item" />} variant="outline">
                        <ItemContent>
                            <ItemTitle>{row.name}</ItemTitle>
                            <ItemDescription>{row.text}</ItemDescription>
                        </ItemContent>
                    </Item>
                </div>
            ))}
        </Rows>
    ),
    play: async ({ canvas }) => {
        await expect(canvas.getAllByRole("listitem")).toHaveLength(3);
        await expect(canvas.getByText("Billing")).toBeVisible();
        await expect(canvas.getByText("Last analysed yesterday.")).toBeVisible();
    },
};

export const OnHover: Story = {
    ...AtRest,
    play: async ({ canvas }) => {
        const [row] = canvas.getAllByRole("link");
        if (row === undefined) {
            throw new Error("No row to hover");
        }
        // The pointer of a test does not set :hover, so the tint is read from the classes that give it.
        await expect(row).toHaveClass(/hover:bg-muted/);
    },
};

export const Selected: Story = {
    render: () => (
        <Rows>
            {rows.map((row, index) => (
                <div key={row.name} role="listitem">
                    <Item
                        render={<Anchor href="#current" aria-current={index === 1 ? "true" : undefined} />}
                        variant="outline"
                    >
                        <ItemContent>
                            <ItemTitle>{row.name}</ItemTitle>
                            <ItemDescription>{row.text}</ItemDescription>
                        </ItemContent>
                    </Item>
                </div>
            ))}
        </Rows>
    ),
    play: async ({ canvas }) => {
        const selected = canvas.getByRole("link", { current: true });
        await expect(selected).toHaveTextContent("Checkout");
        await expect(getComputedStyle(selected).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
        const [other] = canvas.getAllByRole("link", { current: false });
        if (other === undefined) {
            throw new Error("Need an unselected row");
        }
        // Selection is not told by colour alone: the selected row has a leading bar that the others lack.
        await expect(getComputedStyle(selected).boxShadow).not.toBe("none");
        await expect(getComputedStyle(other).boxShadow).toBe("none");
    },
};

/** A brief message names its severity in words first, with an icon, as the design language says. */
const messages = [
    { name: "Billing", word: "Error", Icon: CircleAlert, tone: "text-destructive", text: "The analysis stopped." },
    { name: "Checkout", word: "Warning", Icon: TriangleAlert, tone: "", text: "Two parts have no owner." },
    { name: "Catalogue", word: "Success", Icon: CircleCheck, tone: "", text: "The analysis is complete." },
    { name: "Returns", word: "Information", Icon: Info, tone: "", text: "The analysis continues." },
] as const;

export const WithBriefMessage: Story = {
    render: () => (
        <Rows>
            {messages.map((row) => (
                <div key={row.name} role="listitem">
                    <Item render={<Anchor href="#item" />} variant="outline">
                        <ItemContent>
                            <ItemTitle>{row.name}</ItemTitle>
                        </ItemContent>
                        <ItemActions>
                            <span
                                className={`inline-flex items-center gap-spacing-3xs text-sm font-medium ${row.tone}`}
                            >
                                <row.Icon aria-hidden="true" className="size-4" />
                                {row.word}
                            </span>
                            <span className="text-sm text-muted-foreground">{row.text}</span>
                        </ItemActions>
                    </Item>
                </div>
            ))}
        </Rows>
    ),
    play: async ({ canvas }) => {
        await expect(canvas.getByText("Error")).toBeVisible();
        await expect(canvas.getByText("The analysis stopped.")).toBeVisible();
        await expect(canvas.getByText("Information")).toBeVisible();
    },
};
