import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, lazyPlugins } from "vite-plus";

const HOSTED_API_URL = "https://api.ooxml.dev";

export default defineConfig(({ mode }) => {
	const envKeys = ["VITE_CLERK_PUBLISHABLE_KEY", "CLERK_PUBLISHABLE_KEY"];
	const rootEnv = loadEnv(mode, resolve(__dirname, "../.."), envKeys);
	const webEnv = loadEnv(mode, __dirname, envKeys);
	const clerkPublishableKey =
		process.env.VITE_CLERK_PUBLISHABLE_KEY ??
		process.env.CLERK_PUBLISHABLE_KEY ??
		webEnv.VITE_CLERK_PUBLISHABLE_KEY ??
		webEnv.CLERK_PUBLISHABLE_KEY ??
		rootEnv.VITE_CLERK_PUBLISHABLE_KEY ??
		rootEnv.CLERK_PUBLISHABLE_KEY ??
		"";
	const apiUrl = loadEnv(mode, __dirname).VITE_API_URL || HOSTED_API_URL;

	return {
		plugins: lazyPlugins(() => [tailwindcss(), react()]),
		// The browser only receives Clerk's public key; secret keys remain server-only.
		define: {
			"import.meta.env.VITE_CLERK_PUBLISHABLE_KEY": JSON.stringify(clerkPublishableKey),
			"import.meta.env.VITE_API_URL": JSON.stringify(apiUrl),
		},
		resolve: {
			alias: {
				"@": resolve(__dirname, "src"),
			},
		},
	};
});
