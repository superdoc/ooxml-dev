/**
 * Runs the MCP server's own section query against Postgres. The Neon HTTP
 * driver is routed to the local test database.
 */

import { afterAll, beforeAll, expect, test } from "bun:test";
import { createDb } from "../../apps/mcp-server/src/db";
import { createDbClient, type DbClient } from "../../packages/shared/src/db";
import { resetNeon, STUB_DATABASE_URL, stubNeon } from "../neon-stub";
import { getTestDatabaseUrl } from "../test-db";

const databaseUrl = getTestDatabaseUrl();
const part = 902;
const db = createDb(STUB_DATABASE_URL);
let local: DbClient;

beforeAll(async () => {
	local = createDbClient(databaseUrl);
	stubNeon(async ({ query, params }) => [...(await local.sql.unsafe(query, params as string[]))]);
	await local.sql`DELETE FROM spec_content WHERE part_number = ${part}`;
	for (const sectionId of ["17.4.10", "17.4.1.2", "17.4.19", "17.4.1", "17.4.1.1", "17.4"]) {
		await local.sql`
			INSERT INTO spec_content (part_number, section_id, title, content)
			VALUES (${part}, ${sectionId}, ${`Title ${sectionId}`}, 'text')
		`;
	}
});

afterAll(async () => {
	resetNeon();
	await local.sql`DELETE FROM spec_content WHERE part_number = ${part}`;
	await local.close();
});

async function lookup(sectionId: string, limit?: number) {
	const { results, truncated } = await db.getBySection(sectionId, part, limit);
	return { ids: results.map((row) => row.sectionId), truncated };
}

test("returns the section and its subsections, not siblings that share its digits", async () => {
	expect(await lookup("17.4.1")).toEqual({
		ids: ["17.4.1", "17.4.1.1", "17.4.1.2"],
		truncated: false,
	});
	expect((await lookup("17.4")).ids).toHaveLength(6);
	expect((await lookup("17.4.10")).ids).toEqual(["17.4.10"]);
});

test("accepts a trailing dot and treats wildcards as text", async () => {
	expect((await lookup("17.4.1.")).ids).toEqual(["17.4.1", "17.4.1.1", "17.4.1.2"]);
	expect((await lookup("%")).ids).toEqual([]);
	expect((await lookup("17_4")).ids).toEqual([]);
});

test("applies the same rules without a part filter", async () => {
	const { results } = await db.getBySection("17.4.1");
	const ids = results.filter((row) => row.partNumber === part).map((row) => row.sectionId);
	expect(ids).toEqual(["17.4.1", "17.4.1.1", "17.4.1.2"]);
});

test("keeps the requested section first and reports when the limit drops rows", async () => {
	expect(await lookup("17.4", 2)).toEqual({ ids: ["17.4", "17.4.1"], truncated: true });
});
