import { expect, test } from "bun:test";
import manifest from "../../apps/cli/package.json";
import { CLI_VERSION } from "../../apps/cli/src/constants";

test("reports the version that npm publishes", () => {
	expect(CLI_VERSION).toBe(manifest.version);
});

test("names the GitHub repository that npm trusted publishing checks", () => {
	expect(manifest.repository).toEqual({
		type: "git",
		url: "git+https://github.com/superdoc/ooxml-dev.git",
		directory: "apps/cli",
	});
});
