import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Button } from "./button";
import { ErrorState } from "./error-state";
import { NoDataState } from "./no-data-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./table";

const projects = Array.from({ length: 30 }, (_, index) => ({
    name: `Project ${String(index + 1)}`,
    owner: index % 3 === 0 ? "Platform" : index % 3 === 1 ? "Payments" : "Catalogue",
    runs: [3, 12, 148, 1204, 27, 9, 56][index % 7] ?? 0,
}));

const meta = {
    title: "Frame/Table",
    tags: ["acceptance"],
    component: Table,
} satisfies Meta<typeof Table>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ManyRows: Story = {
    render: () => (
        <Table aria-label="Projects">
            <TableHeader>
                <TableRow>
                    <TableHead>Project</TableHead>
                    <TableHead>Owner</TableHead>
                    <TableHead numeric>Runs</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {projects.map((project) => (
                    <TableRow key={project.name}>
                        <TableCell>
                            <button type="button" className="underline underline-offset-4">
                                {project.name}
                            </button>
                        </TableCell>
                        <TableCell>{project.owner}</TableCell>
                        <TableCell numeric>{project.runs.toLocaleString("en")}</TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    ),
    play: async ({ canvas }) => {
        await expect(canvas.getAllByRole("columnheader")).toHaveLength(3);
        // The header and 30 rows.
        await expect(canvas.getAllByRole("row")).toHaveLength(31);
        // The numbers end at one edge, the cell's content edge, whatever their width: where the text ends is measured,
        // not the cell box, which every cell of a column shares.
        const cells = canvas.getAllByRole("cell").filter((_, index) => index % 3 === 2);
        const ends = cells.map((cell) => {
            const range = document.createRange();
            range.selectNodeContents(cell);
            const padding = Number.parseFloat(getComputedStyle(cell).paddingRight);
            const contentEdge = cell.getBoundingClientRect().right - padding;
            return { end: range.getBoundingClientRect().right, contentEdge, align: getComputedStyle(cell).textAlign };
        });
        const widths = new Set(cells.map((cell) => cell.textContent));
        await expect(widths.has("9")).toBe(true);
        await expect(widths.has("1,204")).toBe(true);
        for (const { end, contentEdge, align } of ends) {
            await expect(["right", "end"]).toContain(align);
            await expect(Math.abs(end - contentEdge)).toBeLessThan(1);
        }
        await expect(new Set(ends.map(({ end }) => Math.round(end))).size).toBe(1);
    },
};

export const NoRows: Story = {
    render: () => (
        <Table aria-label="Projects">
            <TableHeader>
                <TableRow>
                    <TableHead>Project</TableHead>
                    <TableHead>Owner</TableHead>
                    <TableHead numeric>Runs</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                <TableRow>
                    <TableCell colSpan={3}>
                        <NoDataState title="No projects yet" message="Projects appear here once one is created.">
                            <Button>Create a project</Button>
                        </NoDataState>
                    </TableCell>
                </TableRow>
            </TableBody>
        </Table>
    ),
    play: async ({ canvas }) => {
        await expect(canvas.getByText("No projects yet")).toBeVisible();
        await expect(canvas.getByRole("button", { name: "Create a project" })).toBeVisible();
    },
};

export const LoadError: Story = {
    render: () => (
        <Table aria-label="Projects">
            <TableHeader>
                <TableRow>
                    <TableHead>Project</TableHead>
                    <TableHead>Owner</TableHead>
                    <TableHead numeric>Runs</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                <TableRow>
                    <TableCell colSpan={3}>
                        <ErrorState title="The projects did not load" message="Check your connection and try again.">
                            <Button>Try again</Button>
                        </ErrorState>
                    </TableCell>
                </TableRow>
            </TableBody>
        </Table>
    ),
    play: async ({ canvas }) => {
        await expect(canvas.getByRole("alert")).toHaveTextContent("The projects did not load");
        await expect(canvas.getByRole("button", { name: "Try again" })).toBeVisible();
    },
};
