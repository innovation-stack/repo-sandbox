import { sql } from "drizzle-orm";

/**
 * The closed sets of the domain as a SQL list, so a table's check and the domain cannot name different members.
 * @param members the literals of a closed set
 * @returns the quoted, comma-separated members
 */
export const listed = (members: readonly string[]) => sql.raw(members.map((member) => `'${member}'`).join(", "));
