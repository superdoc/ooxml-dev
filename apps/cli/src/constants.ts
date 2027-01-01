import manifest from "../package.json" with { type: "json" };

export const CLI_NAME = "ooxml";
export const CLI_VERSION = manifest.version;
export const MCP_URL = "https://api.ooxml.dev/mcp";
export const DEFAULT_CALLBACK_PORT = 53_682;

export function callbackPort(): number {
	const rawPort = process.env.OOXML_CALLBACK_PORT;
	if (!rawPort) return DEFAULT_CALLBACK_PORT;

	const port = Number(rawPort);
	if (!Number.isInteger(port) || port < 1 || port > 65_535) {
		throw new Error("OOXML_CALLBACK_PORT must be an integer between 1 and 65535");
	}
	return port;
}
