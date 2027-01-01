/**
 * The table page's Schema rows must agree with CT_Tbl in the published XSD,
 * which the schema tools serve. The XSDs are never committed, so this needs
 * `bun run xsd:fetch` first and is skipped without them.
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "bun:test";
import { docs } from "../../apps/web/src/data/docs";
import {
	eachChildByLocalName,
	nodeAttrs,
	nodeChildren,
	nodeTag,
	stripPrefix,
} from "../../scripts/ingest-xsd/ast";
import { parseSchemaSet } from "../../scripts/ingest-xsd/parse-schema";
import { declarationQNameKey } from "../../scripts/ingest-xsd/qname";

const SCHEMA_DIR = join(import.meta.dir, "../../data/xsd-cache/ecma-376-transitional");
const WML = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

test.skipIf(!existsSync(join(SCHEMA_DIR, "wml.xsd")))(
	"the table page's Schema rows match CT_Tbl",
	async () => {
		const schemas = await parseSchemaSet({ schemaDir: SCHEMA_DIR, entrypoints: ["wml.xsd"] });
		const declaration = (kind: "complexType" | "group", name: string) => {
			const found = schemas.declarationsByQName.get(declarationQNameKey(WML, kind, name))?.[0];
			if (!found) throw new Error(`${name} is missing from the schema`);
			return found.node;
		};

		const expected: Record<string, string> = {};
		const [sequence] = eachChildByLocalName(declaration("complexType", "CT_Tbl"), "sequence");
		for (const child of nodeChildren(sequence)) {
			const { name, ref, minOccurs = "1", maxOccurs = "1" } = nodeAttrs(child);
			const tag = stripPrefix(nodeTag(child) ?? "");
			if (tag === "element") expected[`\`w:${name}\``] = minOccurs === "0" ? "optional" : "required";
			if (tag === "group" && ref === "EG_ContentRowContent") {
				expect(maxOccurs).toBe("unbounded");
				expected["`w:tr`"] = `${minOccurs}+`;
			}
		}

		const schemaTable = docs.tables.content.findLast((block) => block.type === "table");
		if (schemaTable?.type !== "table") throw new Error("The table page has no Schema table");
		expect(Object.fromEntries(schemaTable.rows.map(([element, type]) => [element, type]))).toEqual(
			expected,
		);
	},
);
