/**
 * Public REST endpoints behind the website's spec explorer. They need no
 * sign-in, so every request is rate limited and bounded.
 */

import { createDb } from "./db";
import { embedQuery } from "./embeddings";

const DEFAULT_RESULTS = 5;
const MAX_RESULTS = 20;
const MAX_QUERY_LENGTH = 500;
const MAX_SECTION_ID_LENGTH = 50;
const PARTS = [1, 2, 3, 4];

export interface RestEnv {
	DATABASE_URL: string;
	VOYAGE_API_KEY: string;
	SEARCH_RATE_LIMITER: RateLimit;
	SECTION_RATE_LIMITER: RateLimit;
}

class InvalidRequestError extends Error {}

export function handleSearch(request: Request, env: RestEnv): Promise<Response> {
	return respond(request, env.SEARCH_RATE_LIMITER, async () => {
		const body = await readJsonObject(request);

		const query = typeof body.query === "string" ? body.query.trim() : "";
		if (!query) throw new InvalidRequestError("Missing query");
		if (query.length > MAX_QUERY_LENGTH) {
			throw new InvalidRequestError(`query must be at most ${MAX_QUERY_LENGTH} characters`);
		}

		const limit = body.limit ?? DEFAULT_RESULTS;
		if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1) {
			throw new InvalidRequestError("limit must be a positive integer");
		}
		const partNumber = readPart(body.part);

		const db = createDb(env.DATABASE_URL);
		const embedding = await embedQuery(query, env.VOYAGE_API_KEY);
		const results = await db.search(embedding, {
			limit: Math.min(limit, MAX_RESULTS),
			partNumber,
		});
		return { query, results };
	});
}

export function handleGetSection(request: Request, env: RestEnv): Promise<Response> {
	return respond(request, env.SECTION_RATE_LIMITER, async () => {
		const params = new URL(request.url).searchParams;

		const sectionId = params.get("id")?.trim();
		if (!sectionId) throw new InvalidRequestError("Missing id parameter");
		if (sectionId.length > MAX_SECTION_ID_LENGTH) {
			throw new InvalidRequestError(`id must be at most ${MAX_SECTION_ID_LENGTH} characters`);
		}
		const part = params.get("part") || null;
		const partNumber = readPart(part === null ? undefined : Number(part));

		const db = createDb(env.DATABASE_URL);
		const { results, truncated } = await db.getBySection(sectionId, partNumber);
		return { sectionId, part, results, truncated };
	});
}

async function respond(
	request: Request,
	limiter: RateLimit,
	handle: () => Promise<unknown>,
): Promise<Response> {
	try {
		const { success } = await limiter.limit({ key: clientKey(request) });
		if (!success) {
			return Response.json(
				{ error: "Too many requests. Try again in a minute." },
				{ status: 429, headers: { "Retry-After": "60" } },
			);
		}
		return Response.json(await handle());
	} catch (error) {
		if (error instanceof InvalidRequestError) {
			return Response.json({ error: error.message }, { status: 400 });
		}
		// Workers Logs records an error nested in an object as {}.
		console.error("REST request failed", new URL(request.url).pathname, error);
		return Response.json({ error: "The request could not be completed" }, { status: 500 });
	}
}

// An IPv6 client usually holds a whole /64, so its addresses share one limit.
function clientKey(request: Request): string {
	const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
	if (!ip.includes(":")) return ip;

	const [head, tail = ""] = ip.split("::");
	const start = head.split(":").filter(Boolean);
	const end = tail.split(":").filter(Boolean);
	const zeros = Array<string>(Math.max(0, 8 - start.length - end.length)).fill("0");
	return `${[...start, ...zeros, ...end].slice(0, 4).join(":")}::/64`;
}

async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		throw new InvalidRequestError("Body must be valid JSON");
	}
	if (typeof body !== "object" || body === null) {
		throw new InvalidRequestError("Body must be a JSON object");
	}
	return body as Record<string, unknown>;
}

function readPart(part: unknown): number | undefined {
	if (part === undefined || part === null) return undefined;
	if (typeof part !== "number" || !PARTS.includes(part)) {
		throw new InvalidRequestError("part must be a number from 1 to 4");
	}
	return part;
}
