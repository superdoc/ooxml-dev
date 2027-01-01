import { afterEach, expect, test } from "bun:test";
import { executeMcpTool } from "../../apps/mcp-server/src/mcp";
import { resetNeon, STUB_DATABASE_URL, stubNeon } from "../neon-stub";

const env = { DATABASE_URL: STUB_DATABASE_URL, VOYAGE_API_KEY: "" } as never;

const row = (id: number, sectionId: string, content = `Content of ${sectionId}`) => ({
	id,
	part_number: 1,
	section_id: sectionId,
	title: `Title ${sectionId}`,
	content,
	content_type: "text",
	page_number: 1,
});

afterEach(resetNeon);

test("labels every result with its own section ID", async () => {
	stubNeon(async () => [row(1, "17.4.1"), row(2, "17.4.1.1")]);

	const text = await executeMcpTool("ooxml_section", { section_id: "17.4.1" }, env);

	expect(text).toContain("### 17.4.1: Title 17.4.1\n");
	expect(text).toContain("### 17.4.1.1: Title 17.4.1.1\n");
	expect(text).not.toContain("Not shown in full");
});

test("returns the requested section in full and names the subsections it leaves out", async () => {
	const long = "x".repeat(50_000);
	stubNeon(async () => [
		row(1, "17.4", long),
		row(2, "17.4", `${long}end of 17.4`),
		row(3, "17.4.1", "first subsection"),
		row(4, "17.4.2", "second subsection"),
	]);

	const text = await executeMcpTool("ooxml_section", { section_id: "17.4" }, env);

	expect(text).toContain("end of 17.4");
	expect(text).not.toContain("first subsection");
	expect(text).not.toContain("second subsection");
	expect(text).toContain("Not shown in full: 17.4.1, 17.4.2.");
});

test("limits the subsections of a section that has no text of its own", async () => {
	stubNeon(async () => Array.from({ length: 20 }, (_, i) => row(i, "17.4.1", "x".repeat(6_000))));

	const text = await executeMcpTool("ooxml_section", { section_id: "17.4" }, env);

	expect(text.length).toBeLessThan(70_000);
	expect(text).toContain("Not shown in full: 17.4.1.");
});

test("says where the text stops when one section is longer than the row limit", async () => {
	stubNeon(async () => Array.from({ length: 101 }, (_, i) => row(i, "Annex A", `chunk ${i}.`)));

	const text = await executeMcpTool("ooxml_section", { section_id: "Annex A" }, env);

	expect(text).toContain("chunk 99.");
	expect(text).not.toContain("chunk 100.");
	expect(text).toContain("More text follows section Annex A or continues it.");
	expect(text).toContain("ooxml_search");
});
