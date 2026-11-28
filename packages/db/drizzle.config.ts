import { defineConfig } from "drizzle-kit";

// `generate` and `check` need no database. `migrate` (the deploy's migration job, and local dev) reads DATABASE_URL.
const url = process.env.DATABASE_URL;

export default defineConfig({
    dialect: "postgresql",
    schema: ["./src/client/relations.ts", "./src/*/schema/*.ts"],
    out: "./drizzle",
    ...(url === undefined ? {} : { dbCredentials: { url } }),
});
