import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import ts from "typescript";
import { layers } from "../layers";
import { tagText } from "../rules/jsdoc-tag";
import { journeyTags } from "./journey-tag";

// The journey graph: every user journey with its steps, the e2e tests tagged with each step, the domain terms it names
// with their `@definition`, and the code that implements it. It is read from the code each time and stored nowhere.
// The lint rules, `bun run journey` and shape-and-deliver all read journeys through it, so they agree.

/** A place in the repository: a path from its root and a line, counted from 1. */
type Location = { readonly file: string; readonly line: number };

type JourneyStep = { readonly n: number; readonly text: string; readonly line: number };

export type Journey = {
    readonly id: string;
    readonly name: string;
    readonly purpose: string;
    readonly steps: readonly JourneyStep[];
    /** The domain terms it names, as written. */
    readonly terms: readonly string[];
    readonly describedIn: Location;
    /** Every `@user-journey <id>` that marks a file as part of the journey. */
    readonly references: readonly Location[];
};

/** A domain term: an export of a domain `model.ts` with its `@definition`. */
export type Definition = {
    readonly symbol: string;
    readonly sentence: string;
    readonly file: string;
    readonly line: number;
    /** The tests beside its file: the file's own, and one named after the term. */
    readonly tests: readonly string[];
};

/** A test of a journey's spec, with the steps its `@step-<n>` tags say it proves. */
type JourneyTest = {
    readonly title: string;
    readonly file: string;
    readonly line: number;
    readonly steps: readonly number[];
};

/** Something the graph cannot link, at the place to fix it, with the journey it is about. */
type Problem = Location & { readonly journey: string; readonly message: string };

/** Where a repository keeps what the graph reads, as paths from its root. */
export type Layout = {
    readonly root: string;
    /** The screens' layer: `src/` holds its routes and features, `__tests__/journeys/` its journeys' specs. */
    readonly web: string;
    /** The domain's layer: `src/<capability>/model.ts` holds its terms. */
    readonly domain: string;
};

/**
 * Where this repository keeps its screens and its domain, from the root AGENTS.md's Layers table.
 * @returns the layout
 */
export const repositoryLayout = (): Layout => {
    const all = layers();
    const pathOf = (name: string) => all.find((layer) => layer.name === name)?.path ?? name;
    return { root: join(import.meta.dirname, "..", "..", "..", ".."), web: pathOf("web"), domain: pathOf("domain") };
};

export type Graph = {
    readonly layout: Layout;
    readonly journeys: ReadonlyMap<string, Journey>;
    /** Every domain term, by its key (its words run together, lower case); two for one key is an ambiguity. */
    readonly definitions: ReadonlyMap<string, readonly Definition[]>;
    /** Each journey's tests, by the id its spec's file name gives. */
    readonly tests: ReadonlyMap<string, readonly JourneyTest[]>;
    readonly problems: readonly Problem[];
    /** The import of each file of the screens' layer, resolved to a path from the root when it stays in that layer. */
    readonly imports: ReadonlyMap<string, readonly string[]>;
    /** The files of the screens' layer that declare a route. */
    readonly routeModules: ReadonlySet<string>;
};

const stepTag = /^@step-(\d+)$/;

/**
 * A term's key, which a journey's word and an export's name share: `Organization status` and `OrganizationStatus` are
 * both `organizationstatus`.
 * @param words a term as a journey writes it, or an export's name
 * @returns the key
 */
export const termKey = (words: string) => words.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

/**
 * A name as the file system spells it: lower-case words joined by hyphens.
 * @param words any words
 * @returns the kebab-case name
 */
const kebabOf = (words: string) =>
    words
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");

/**
 * Every source file under a folder, by its path from the root.
 * @param root the repository root
 * @param folder a folder, from the root
 * @returns the `.ts` and `.tsx` files, generated ones left out
 */
const sourcesUnder = (root: string, folder: string) =>
    existsSync(join(root, folder))
        ? readdirSync(join(root, folder), { recursive: true, encoding: "utf8" })
              .filter((file) => /\.tsx?$/.test(file) && !file.endsWith(".d.ts") && !file.endsWith(".gen.ts"))
              .map((file) => join(folder, file))
              .sort()
        : [];

/**
 * The line a character offset falls on.
 * @param text a file's text
 * @param at the offset
 * @returns the line, counted from 1
 */
const lineAt = (text: string, at: number) => text.slice(0, at).split("\n").length;

/**
 * Reads the journeys the screens' layer describes and references.
 * @param files the layer's source files
 * @param read reads a file by its path from the root
 * @returns each description and each reference, with where it is
 */
const journeysIn = (files: readonly string[], read: (file: string) => string) => {
    const described: Journey[] = [];
    const referenced: { id: string; at: Location }[] = [];
    for (const file of files.filter((each) => read(each).includes("@user-journey"))) {
        const text = read(file);
        for (const comment of text.matchAll(/\/\*\*[\s\S]*?\*\//g)) {
            const first = lineAt(text, comment.index);
            for (const tag of journeyTags(comment[0].slice(2, -2))) {
                const at = { file, line: first + tag.offset };
                if (tag.name === "") {
                    referenced.push({ id: tag.id, at });
                } else {
                    described.push({
                        id: tag.id,
                        name: tag.name,
                        purpose: tag.purpose,
                        steps: tag.steps.map((step) => ({ n: step.n, text: step.text, line: first + step.offset })),
                        terms: tag.terms,
                        describedIn: at,
                        references: [],
                    });
                }
            }
        }
    }
    return { described, referenced };
};

/**
 * Reads the terms a domain's model files define.
 * @param layout the repository
 * @param read reads a file by its path from the root
 * @returns each export with a `@definition`
 */
const definitionsIn = (layout: Layout, read: (file: string) => string) => {
    const found: Definition[] = [];
    const models = sourcesUnder(layout.root, join(layout.domain, "src")).filter((file) => file.endsWith("/model.ts"));
    for (const file of models) {
        const text = read(file);
        const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
        const seen = new Set<string>();
        for (const statement of source.statements) {
            const exported = ts.canHaveModifiers(statement)
                ? (ts.getModifiers(statement) ?? []).some((each) => each.kind === ts.SyntaxKind.ExportKeyword)
                : false;
            const names = ts.isVariableStatement(statement)
                ? statement.declarationList.declarations.map((each) => each.name.getText(source))
                : (ts.isClassDeclaration(statement) ||
                        ts.isFunctionDeclaration(statement) ||
                        ts.isTypeAliasDeclaration(statement) ||
                        ts.isInterfaceDeclaration(statement) ||
                        ts.isEnumDeclaration(statement)) &&
                    statement.name !== undefined
                  ? [statement.name.text]
                  : [];
            const comment = (ts.getLeadingCommentRanges(text, statement.getFullStart()) ?? []).at(-1);
            const sentence = comment ? tagText(text.slice(comment.pos + 2, comment.end - 2), "definition") : undefined;
            for (const symbol of names.filter(() => exported && sentence !== undefined && sentence !== "")) {
                if (seen.has(symbol)) {
                    continue;
                }
                seen.add(symbol);
                const folder = dirname(file);
                const tests = [join(folder, "model.test.ts"), join(folder, `${kebabOf(symbol)}.test.ts`)].filter(
                    (test) => existsSync(join(layout.root, test)),
                );
                found.push({
                    symbol,
                    sentence: sentence ?? "",
                    file,
                    line: source.getLineAndCharacterOfPosition(statement.getStart(source)).line + 1,
                    tests,
                });
            }
        }
    }
    return found;
};

/**
 * Reads the tests of one journey spec.
 * @param file the spec, from the root
 * @param text its text
 * @returns each `test(…)` call with its title, line and step tags
 */
const testsIn = (file: string, text: string): JourneyTest[] => {
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const found: JourneyTest[] = [];
    const textOf = (node: ts.Node | undefined) =>
        node !== undefined && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
            ? node.text
            : node !== undefined && ts.isTemplateExpression(node)
              ? node.getText(source).slice(1, -1)
              : undefined;
    const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "test") {
            const [title, options] = node.arguments;
            const tagged =
                options !== undefined && ts.isObjectLiteralExpression(options)
                    ? options.properties.find(
                          (property) =>
                              ts.isPropertyAssignment(property) &&
                              ts.isIdentifier(property.name) &&
                              property.name.text === "tag",
                      )
                    : undefined;
            const value = tagged !== undefined && ts.isPropertyAssignment(tagged) ? tagged.initializer : undefined;
            const tags =
                value !== undefined && ts.isArrayLiteralExpression(value)
                    ? value.elements.map((element) => textOf(element) ?? "")
                    : [textOf(value) ?? ""];
            found.push({
                title: textOf(title) ?? "",
                file,
                line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
                steps: tags.flatMap((tag) => {
                    const step = stepTag.exec(tag);
                    return step === null ? [] : [Number(step[1])];
                }),
            });
        }
        ts.forEachChild(node, visit);
    };
    visit(source);
    return found;
};

/**
 * Resolves an import of the screens' layer to a file of that layer.
 * @param layout the repository
 * @param from the importing file, from the root
 * @param specifier what it imports
 * @returns the file, from the root, or undefined when the import leaves the layer or names nothing
 */
const resolved = (layout: Layout, from: string, specifier: string) => {
    const base = specifier.startsWith("@/")
        ? join(layout.web, "src", specifier.slice(2))
        : specifier.startsWith(".")
          ? join(dirname(from), specifier)
          : undefined;
    if (base === undefined) {
        return undefined;
    }
    const withoutJs = base.replace(/\.js$/, "");
    return ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]
        .map((suffix) => `${withoutJs}${suffix}`)
        .find((candidate) => /\.tsx?$/.test(candidate) && existsSync(join(layout.root, candidate)));
};

/**
 * How many single letters must change to turn one word into another.
 * @param a a word
 * @param b another
 * @returns the edit distance
 */
const distance = (a: string, b: string) => {
    let previous = Array.from({ length: b.length + 1 }, (_, at) => at);
    for (let i = 0; i < a.length; i += 1) {
        const current = [i + 1];
        for (let j = 0; j < b.length; j += 1) {
            current.push(
                Math.min(
                    (previous[j + 1] ?? 0) + 1,
                    (current[j] ?? 0) + 1,
                    (previous[j] ?? 0) + (a.charAt(i) === b.charAt(j) ? 0 : 1),
                ),
            );
        }
        previous = current;
    }
    return previous[b.length] ?? 0;
};

/**
 * The defined term a misspelt one most likely means.
 * @param term the term as a journey wrote it
 * @param definitions every definition, by key
 * @returns ", such as `<Symbol>`" for the nearest within three letters, or nothing
 */
const nearest = (term: string, definitions: ReadonlyMap<string, readonly Definition[]>) => {
    const key = termKey(term);
    const [best] = [...definitions.entries()]
        .map(([other, found]) => ({ found, far: distance(key, other) }))
        .filter((each) => each.far <= 3)
        .sort((a, b) => a.far - b.far);
    return best?.found[0] === undefined ? "" : `, such as \`${best.found[0].symbol}\``;
};

/**
 * Builds the graph of a repository.
 * @param layout where the repository keeps its screens and its domain
 * @returns the graph, with every problem found
 */
export const buildGraph = (layout: Layout): Graph => {
    const cache = new Map<string, string>();
    const read = (file: string) => {
        const known = cache.get(file);
        if (known !== undefined) {
            return known;
        }
        const text = readFileSync(join(layout.root, file), "utf8");
        cache.set(file, text);
        return text;
    };
    const sources = sourcesUnder(layout.root, join(layout.web, "src")).filter(
        (file) => !file.includes("/lib/paraglide/"),
    );
    const routeModules = new Set(sources.filter((file) => read(file).includes("createFileRoute(")));
    const imports = new Map(
        sources.map((file) => [
            file,
            ts
                .preProcessFile(read(file), true, true)
                .importedFiles.map(({ fileName }) => resolved(layout, file, fileName) ?? fileName),
        ]),
    );
    const problems: Problem[] = [];

    const { described, referenced } = journeysIn(sources, read);
    const journeys = new Map<string, Journey>();
    for (const journey of described) {
        const first = journeys.get(journey.id);
        if (first === undefined) {
            journeys.set(journey.id, journey);
        } else {
            problems.push({
                ...journey.describedIn,
                journey: journey.id,
                message: `The journey ${journey.id} is already described at ${first.describedIn.file}:${String(first.describedIn.line)}: describe it once and write \`@user-journey ${journey.id}\` alone here.`,
            });
        }
    }
    for (const { id, at } of referenced) {
        const journey = journeys.get(id);
        if (journey === undefined) {
            problems.push({
                ...at,
                journey: id,
                message: `No journey is described with the id ${id}: ${[...journeys.keys()].join(", ")}.`,
            });
        } else {
            journeys.set(id, { ...journey, references: [...journey.references, at] });
        }
    }

    const definitions = new Map<string, Definition[]>();
    for (const definition of definitionsIn(layout, read)) {
        const key = termKey(definition.symbol);
        definitions.set(key, [...(definitions.get(key) ?? []), definition]);
    }

    const specs = join(layout.web, "__tests__", "journeys");
    const tests = new Map<string, JourneyTest[]>();
    for (const spec of sourcesUnder(layout.root, specs).filter((file) => file.endsWith(".spec.ts"))) {
        const id = basename(spec, ".spec.ts");
        const own = testsIn(spec, read(spec));
        tests.set(id, own);
        const journey = journeys.get(id);
        if (journey === undefined) {
            problems.push({
                file: spec,
                line: 1,
                journey: id,
                message: `No journey is described with the id ${id}, which this spec's file name gives: name it after its journey's id.`,
            });
            continue;
        }
        for (const test of own) {
            const unknown = test.steps.filter((n) => !journey.steps.some((step) => step.n === n));
            if (test.steps.length === 0) {
                problems.push({
                    file: test.file,
                    line: test.line,
                    journey: id,
                    message: `This test names no step of ${id}: add \`{ tag: "@step-<n>" }\` for each step of the journey it proves (1 to ${String(journey.steps.length)}).`,
                });
            } else if (unknown.length > 0) {
                problems.push({
                    file: test.file,
                    line: test.line,
                    journey: id,
                    message: `${id} has no step ${unknown.join(", ")}: its steps are 1 to ${String(journey.steps.length)}.`,
                });
            }
        }
    }

    for (const journey of journeys.values()) {
        const at = { ...journey.describedIn, journey: journey.id };
        const own = tests.get(journey.id);
        if (own === undefined) {
            problems.push({
                ...at,
                message: `The journey ${journey.id} has no spec: its scenarios go in ${join(specs, `${journey.id}.spec.ts`)}.`,
            });
        } else {
            for (const step of journey.steps.filter((each) => !own.some((test) => test.steps.includes(each.n)))) {
                problems.push({
                    ...at,
                    line: step.line,
                    message: `Step ${String(step.n)} of ${journey.id} has no test: tag the tests in ${join(specs, `${journey.id}.spec.ts`)} that prove it with \`@step-${String(step.n)}\`.`,
                });
            }
        }
        if (!journey.references.some((reference) => !routeModules.has(reference.file))) {
            problems.push({
                ...at,
                message: `Nothing marks the code that implements ${journey.id}: add \`@user-journey ${journey.id}\` to the JSDoc of the component that carries it, outside the route.`,
            });
        }
        for (const term of journey.terms) {
            const found = definitions.get(termKey(term)) ?? [];
            if (found.length !== 1) {
                problems.push({
                    ...at,
                    message:
                        found.length === 0
                            ? `The term "${term}" of ${journey.id} has no \`@definition\`: name a term a model.ts of ${layout.domain} exports${nearest(term, definitions)}.`
                            : `The term "${term}" of ${journey.id} matches ${found.map((each) => `${each.file}:${String(each.line)}`).join(" and ")}: rename one so each term has one definition.`,
                });
            }
        }
    }

    return { layout, journeys, definitions, tests, problems, imports, routeModules };
};

/** What a journey's own code is: the routes it passes through, the files that implement it, and what they share. */
export type OwnCode = {
    readonly routes: readonly string[];
    /** The files that implement it, from those its references mark through their imports in the same layer. */
    readonly files: readonly { readonly file: string; readonly tagged: boolean; readonly tests: readonly string[] }[];
    /** The workspace packages those files import, with the modules of each. */
    readonly shared: readonly { readonly name: string; readonly modules: readonly string[] }[];
};

/**
 * The code a journey stands on: its routes, the files that carry its reference tag and what they import inside the screens'
 * layer, never another route or the generated messages; what they take from other packages is named, not followed.
 * @param graph the graph
 * @param journey the journey
 * @returns its own code
 */
export const ownCodeOf = (graph: Graph, journey: Journey): OwnCode => {
    const { layout, imports, routeModules } = graph;
    const routes = [...new Set([journey.describedIn.file, ...journey.references.map((each) => each.file)])].filter(
        (file) => routeModules.has(file),
    );
    const tagged = new Set(journey.references.map((each) => each.file).filter((file) => !routeModules.has(file)));
    const reached = new Set(tagged);
    const queue = [...tagged];
    const shared = new Map<string, Set<string>>();
    for (const file of queue) {
        for (const target of imports.get(file) ?? []) {
            if (target.startsWith("@repo-sandbox/")) {
                const [, name = "", ...rest] = target.split("/");
                shared.set(name, new Set([...(shared.get(name) ?? []), rest.join("/")]));
            } else if (
                target.startsWith(join(layout.web, "src")) &&
                !target.includes("/lib/") &&
                !routeModules.has(target) &&
                !/\.test\.tsx?$/.test(target) &&
                !reached.has(target)
            ) {
                reached.add(target);
                queue.push(target);
            }
        }
    }
    const testsOf = (file: string) =>
        [".test.ts", ".test.tsx"]
            .map((suffix) => file.replace(/\.tsx?$/, suffix))
            .filter((test) => existsSync(join(layout.root, test)));
    return {
        routes,
        files: [...reached].sort().map((file) => ({ file, tagged: tagged.has(file), tests: testsOf(file) })),
        shared: [...shared.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([name, modules]) => ({ name: `@repo-sandbox/${name}`, modules: [...modules].sort() })),
    };
};

/** Why a file touches a journey. */
export type Touch = { readonly id: string; readonly why: readonly string[] };

/**
 * The journeys a change to some files can break.
 * @param graph the graph
 * @param files paths from the root, or absolute
 * @returns each journey that one of the files describes, implements, defines a term of, or tests, with why
 */
export const touching = (graph: Graph, files: readonly string[]): Touch[] => {
    const wanted = new Set(
        files.map((file) => (file.startsWith("/") ? relative(graph.layout.root, file) : file.replace(/^\.\//, ""))),
    );
    const found: Touch[] = [];
    for (const journey of graph.journeys.values()) {
        const why: string[] = [];
        const own = ownCodeOf(graph, journey);
        if (wanted.has(journey.describedIn.file)) {
            why.push("describes it");
        }
        for (const route of own.routes.filter((file) => wanted.has(file) && file !== journey.describedIn.file)) {
            why.push(`route ${route}`);
        }
        for (const { file } of own.files.filter((each) => wanted.has(each.file))) {
            why.push(`own code ${file}`);
        }
        for (const term of journey.terms) {
            const definition = graph.definitions.get(termKey(term))?.[0];
            if (
                definition !== undefined &&
                (wanted.has(definition.file) || definition.tests.some((t) => wanted.has(t)))
            ) {
                why.push(`term ${term}`);
            }
        }
        if (wanted.has(join(graph.layout.web, "__tests__", "journeys", `${journey.id}.spec.ts`))) {
            why.push("its spec");
        }
        if (why.length > 0) {
            found.push({ id: journey.id, why });
        }
    }
    return found;
};

/**
 * The domain terms no journey names: the capitalised exports, since a lower-case one is a rule or a helper a person
 * never names.
 * @param graph the graph
 * @returns each such definition, by file and line
 */
export const unusedTerms = (graph: Graph): Definition[] => {
    const named = new Set([...graph.journeys.values()].flatMap((journey) => journey.terms.map(termKey)));
    return [...graph.definitions.entries()]
        .filter(([key]) => !named.has(key))
        .flatMap(([, definitions]) => definitions)
        .filter((definition) => /^\p{Lu}/u.test(definition.symbol))
        .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
};
