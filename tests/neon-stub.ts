/**
 * Route the Neon HTTP driver to a function, so tests can run the MCP server's
 * real queries without a Neon endpoint.
 */

import { neonConfig } from "../apps/mcp-server/node_modules/@neondatabase/serverless";

const TEXT_OID = 25;
const INT_OID = 23;

export interface NeonQuery {
	query: string;
	params: unknown[];
}

export function stubNeon(run: (query: NeonQuery) => Promise<Record<string, unknown>[]>): void {
	neonConfig.fetchFunction = async (_url: string, init: { body: string }) => {
		const rows = await run(JSON.parse(init.body) as NeonQuery);
		const names = Object.keys(rows[0] ?? {});
		return Response.json({
			command: "SELECT",
			rowCount: rows.length,
			rowAsArray: true,
			fields: names.map((name) => ({
				name,
				dataTypeID: typeof rows[0]?.[name] === "number" ? INT_OID : TEXT_OID,
			})),
			rows: rows.map((row) => names.map((name) => (row[name] === null ? null : String(row[name])))),
		});
	};
}

export function resetNeon(): void {
	neonConfig.fetchFunction = undefined;
}

export const STUB_DATABASE_URL = "postgresql://user:password@db.example.test/spec";
