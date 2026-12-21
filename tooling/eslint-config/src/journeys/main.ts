import { join } from "node:path";
import {
    buildGraph,
    ownCodeOf,
    termKey,
    touching,
    unusedTerms,
    type Graph,
    type Journey,
    repositoryLayout,
} from "./graph";

// `bun run journey`: what the journey graph knows, for a person or, with `--json`, for an agent.
//   journey <id>                 one journey: its steps and their tests, its terms, its own code
//   journey --list               every journey, with its counts
//   journey --touching <file>…   the journeys a change to these files can break
//   journey --unused-terms       the domain terms no journey names (a report; it never fails)

const usage = `Usage:
  bun run journey <id> [--json]
  bun run journey --list [--json]
  bun run journey --touching <file>… [--json]
  bun run journey --unused-terms [--json]`;

/**
 * One journey as data: what `--json` prints and an agent reads.
 * @param graph the graph
 * @param journey the journey
 * @returns its steps with their tests, its terms with their definitions, its own code and its problems
 */
const journeyView = (graph: Graph, journey: Journey) => {
    const tests = graph.tests.get(journey.id) ?? [];
    const own = ownCodeOf(graph, journey);
    return {
        id: journey.id,
        name: journey.name,
        purpose: journey.purpose,
        describedIn: journey.describedIn,
        spec: join(graph.layout.web, "__tests__", "journeys", `${journey.id}.spec.ts`),
        steps: journey.steps.map((step) => ({
            n: step.n,
            text: step.text,
            tests: tests.filter((test) => test.steps.includes(step.n)).map(({ title, line }) => ({ line, title })),
        })),
        terms: journey.terms.map((term) => {
            const [definition] = graph.definitions.get(termKey(term)) ?? [];
            return definition === undefined
                ? { term, definition: undefined }
                : {
                      term,
                      symbol: definition.symbol,
                      definition: definition.sentence,
                      file: definition.file,
                      line: definition.line,
                      tests: definition.tests,
                  };
        }),
        routes: own.routes,
        ownCode: own.files,
        shared: own.shared,
        problems: graph.problems.filter((problem) => problem.journey === journey.id),
    };
};

/**
 * Prints one journey for a person.
 * @param view the journey as data
 * @returns the text
 */
const journeyText = (view: ReturnType<typeof journeyView>) => {
    const out = [
        view.id,
        view.name,
        view.purpose,
        `Described in  ${view.describedIn.file}:${String(view.describedIn.line)}`,
        "",
        `STEPS AND THEIR TESTS   (${view.spec})`,
    ];
    for (const step of view.steps) {
        out.push(`${String(step.n)}  ${step.text}`);
        out.push(
            ...(step.tests.length === 0
                ? ["     (no test)"]
                : step.tests.map((test) => `     :${String(test.line)}  ${test.title}`)),
        );
    }
    out.push("", "TERMS");
    out.push(
        ...(view.terms.length === 0
            ? ["(none)"]
            : view.terms.map((term) =>
                  term.definition === undefined
                      ? `${term.term}  (no @definition)`
                      : `${term.term.padEnd(26)} ${term.symbol.padEnd(26)} ${term.file}:${String(term.line)}${term.tests.length > 0 ? `   tests: ${term.tests.join(", ")}` : ""}\n${" ".repeat(27)}${term.definition}`,
              )),
    );
    out.push(
        "",
        "ROUTES",
        ...view.routes,
        "",
        "OWN CODE   (tagged) = carries @user-journey <id>; the others are reached by imports from a tagged file",
    );
    out.push(
        ...view.ownCode.map(
            (each) =>
                `${each.file}${each.tagged ? "   (tagged)" : ""}${each.tests.length > 0 ? `   tests: ${each.tests.join(", ")}` : ""}`,
        ),
    );
    out.push("", "SHARED");
    out.push(...view.shared.map((each) => `${each.name}   ${each.modules.join(", ")}`));
    out.push("", "PROBLEMS");
    out.push(
        ...(view.problems.length === 0
            ? ["none"]
            : view.problems.map((problem) => `${problem.file}:${String(problem.line)}  ${problem.message}`)),
    );
    return out.join("\n");
};

/**
 * Every journey with its counts.
 * @param graph the graph
 * @returns one row per journey
 */
const listOf = (graph: Graph) =>
    [...graph.journeys.values()]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((journey) => {
            const view = journeyView(graph, journey);
            return {
                id: journey.id,
                name: journey.name,
                steps: journey.steps.length,
                tests: (graph.tests.get(journey.id) ?? []).length,
                untestedSteps: view.steps.filter((step) => step.tests.length === 0).map((step) => step.n),
                terms: journey.terms.length,
                ownFiles: view.ownCode.length,
                problems: view.problems.length,
            };
        });

/**
 * Runs the command.
 * @param args the arguments after the script
 * @returns the exit code
 */
const main = (args: readonly string[]) => {
    const json = args.includes("--json");
    const rest = args.filter((arg) => arg !== "--json");
    const graph = buildGraph(repositoryLayout());
    const print = (value: unknown, text: string) => {
        process.stdout.write(`${json ? JSON.stringify(value, null, 2) : text}\n`);
    };
    if (rest[0] === "--list") {
        const rows = listOf(graph);
        const total = (key: "steps" | "tests" | "terms" | "problems") => rows.reduce((sum, row) => sum + row[key], 0);
        print(
            rows,
            [
                `${"ID".padEnd(48)}STEPS  TESTS  UNTESTED  TERMS  OWN FILES  PROBLEMS`,
                ...rows.map(
                    (row) =>
                        `${row.id.padEnd(48)}${String(row.steps).padEnd(7)}${String(row.tests).padEnd(7)}${(row.untestedSteps.join(",") || "-").padEnd(10)}${String(row.terms).padEnd(7)}${String(row.ownFiles).padEnd(11)}${String(row.problems)}`,
                ),
                "",
                `${String(rows.length)} journeys · ${String(total("steps"))} steps · ${String(total("tests"))} tests · ${String(total("terms"))} term uses · ${String(graph.problems.length)} problems`,
            ].join("\n"),
        );
        return 0;
    }
    if (rest[0] === "--touching") {
        const found = touching(graph, rest.slice(1));
        print(
            found,
            found.length === 0
                ? "No journey is touched by these files."
                : found.map((each) => `${each.id.padEnd(48)}${each.why.join("; ")}`).join("\n"),
        );
        return 0;
    }
    if (rest[0] === "--unused-terms") {
        const unused = unusedTerms(graph);
        print(
            unused.map(({ symbol, file, line, sentence }) => ({ symbol, file, line, definition: sentence })),
            [
                "Terms with a @definition that no journey names (a warning; nothing fails):",
                ...unused.map((each) => `  ${each.symbol.padEnd(32)} ${each.file}:${String(each.line)}`),
                "",
                `${String(unused.length)} terms`,
            ].join("\n"),
        );
        return 0;
    }
    const journey = rest.length === 1 && rest[0] !== undefined ? graph.journeys.get(rest[0]) : undefined;
    if (journey === undefined) {
        process.stderr.write(
            `${rest.length === 1 ? `No journey has the id ${rest[0] ?? ""}.\n` : ""}${usage}\n\nJourneys: ${[...graph.journeys.keys()].sort().join(", ")}\n`,
        );
        return 2;
    }
    const view = journeyView(graph, journey);
    print(view, journeyText(view));
    return 0;
};

process.exitCode = main(process.argv.slice(2));
