import { afterEach, expect, test } from "bun:test";
import webConfig from "../../apps/web/vite.config";

const original = process.env.VITE_API_URL;

afterEach(() => {
	if (original === undefined) delete process.env.VITE_API_URL;
	else process.env.VITE_API_URL = original;
});

async function configuredApiUrl(value: string) {
	// The process environment wins over local .env files, so these tests ignore them.
	process.env.VITE_API_URL = value;
	const config = await webConfig({ command: "serve", mode: "development" });
	return config.define?.["import.meta.env.VITE_API_URL"];
}

test("development uses the hosted API when no API URL is configured", async () => {
	expect(await configuredApiUrl("")).toBe(JSON.stringify("https://api.ooxml.dev"));
});

test("a configured API URL replaces the hosted API", async () => {
	expect(await configuredApiUrl("http://localhost:8787")).toBe(
		JSON.stringify("http://localhost:8787"),
	);
});
