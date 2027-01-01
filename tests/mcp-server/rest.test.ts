import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { handleGetSection, handleSearch, type RestEnv } from "../../apps/mcp-server/src/rest";
import { type NeonQuery, resetNeon, STUB_DATABASE_URL, stubNeon } from "../neon-stub";

const realFetch = globalThis.fetch;
let queries: NeonQuery[];
let embedded: number;
let voyage: () => Response;
let limited: string[];
let allowed: boolean;

const limiter = (name: string) => ({
	limit: async ({ key }: { key: string }) => {
		limited.push(`${name}:${key}`);
		return { success: allowed };
	},
});

const env: RestEnv = {
	DATABASE_URL: STUB_DATABASE_URL,
	VOYAGE_API_KEY: "test",
	SEARCH_RATE_LIMITER: limiter("search"),
	SECTION_RATE_LIMITER: limiter("section"),
};

const headers = { "CF-Connecting-IP": "203.0.113.7" };
const search = (body: unknown) =>
	handleSearch(
		new Request("https://api.example.test/search", {
			method: "POST",
			headers,
			body: typeof body === "string" ? body : JSON.stringify(body),
		}),
		env,
	);
const section = (params: string) =>
	handleGetSection(new Request(`https://api.example.test/section?${params}`, { headers }), env);

beforeEach(() => {
	queries = [];
	embedded = 0;
	limited = [];
	allowed = true;
	voyage = () => Response.json({ data: [{ embedding: [0.1, 0.2], index: 0 }] });
	globalThis.fetch = mock(async () => {
		embedded++;
		return voyage();
	}) as unknown as typeof fetch;
	stubNeon(async (query) => {
		queries.push(query);
		return [];
	});
});

afterEach(() => {
	globalThis.fetch = realFetch;
	resetNeon();
});

test("search runs with the caller's limit up to 20 results", async () => {
	for (const [limit, expected] of [[undefined, "5"], [10, "10"], [5000, "20"]]) {
		const response = await search({ query: " table borders ", limit });
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ query: "table borders", results: [] });
		expect(String(queries.at(-1)?.params.at(-1))).toBe(expected as string);
	}
});

test("search rejects invalid input before paying for an embedding", async () => {
	for (const body of [
		"not json",
		"null",
		{},
		{ query: 42 },
		{ query: "   " },
		{ query: "x".repeat(501) },
		{ query: "tables", limit: 0 },
		{ query: "tables", limit: "20" },
		{ query: "tables", part: 9 },
	]) {
		expect((await search(body)).status).toBe(400);
	}
	expect(embedded).toBe(0);
	expect(queries).toEqual([]);
});

test("requests over the rate limit do no paid or database work", async () => {
	allowed = false;

	const responses = [await search({ query: "tables" }), await section("id=17.4")];

	for (const response of responses) {
		expect(response.status).toBe(429);
		expect(response.headers.get("Retry-After")).toBe("60");
	}
	expect(limited).toEqual(["search:203.0.113.7", "section:203.0.113.7"]);
	expect(embedded).toBe(0);
	expect(queries).toEqual([]);
});

test("IPv6 addresses in the same /64 share one limit", async () => {
	for (const ip of [
		"2001:db8::1",
		"2001:db8:0:0:a:b:c:d",
		"2001:db8:0:1::1",
		"2001:db8:1:2:3:4:5:6",
	]) {
		await handleGetSection(
			new Request("https://api.example.test/section?id=17.4", {
				headers: { "CF-Connecting-IP": ip },
			}),
			env,
		);
	}
	expect(limited).toEqual([
		"section:2001:db8:0:0::/64",
		"section:2001:db8:0:0::/64",
		"section:2001:db8:0:1::/64",
		"section:2001:db8:1:2::/64",
	]);
});

test("upstream error details stay in the logs", async () => {
	const log = spyOn(console, "error").mockImplementation(() => {});
	voyage = () => new Response("upstream account detail", { status: 429 });

	const response = await search({ query: "tables" });

	expect(response.status).toBe(500);
	expect(await response.text()).not.toContain("upstream account detail");
	expect(log).toHaveBeenCalledTimes(1);
	expect(String(log.mock.calls[0]?.at(-1))).toContain("upstream account detail");
	log.mockRestore();
});

test("section validates its parameters and keeps the response shape", async () => {
	expect((await section("")).status).toBe(400);
	expect((await section(`id=${"1".repeat(51)}`)).status).toBe(400);
	expect((await section("id=17.4&part=abc")).status).toBe(400);
	expect(queries).toEqual([]);

	const response = await section("id=17.4&part=1");
	expect(await response.json()).toEqual({
		sectionId: "17.4",
		part: "1",
		results: [],
		truncated: false,
	});
});
