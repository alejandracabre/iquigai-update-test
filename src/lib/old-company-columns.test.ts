// Company fields moved from Record to Company. A Prisma select kept in a
// variable skips the excess-key type check, so a read of an old Record column
// compiles and then fails at runtime ("Unknown field"). This test reads the
// source and fails when a Record query or raw SQL names an old column.
// Only the migration, its report script, and backups may read them.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { COMPANY_FIELDS } from "./company-groups";

const OLD_COLUMNS = new Set<string>([...COMPANY_FIELDS, "company", "aliases"]);
const QUERY_ARGS = new Set(["select", "where", "orderBy", "omit", "data", "create", "update", "cursor"]);
const LOGIC = new Set(["AND", "OR", "NOT"]);
const RECORD_METHODS = new Set([
  "findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany", "count", "aggregate", "groupBy",
  "create", "createMany", "createManyAndReturn", "update", "updateMany", "updateManyAndReturn", "upsert", "delete", "deleteMany",
]);
// Relation fields that point at Record from other models.
const RECORD_RELATIONS = new Set(["record", "records"]);
const ALLOWED_FILES = new Set(["scripts/companies-report.ts", "src/lib/backup.ts"]);

const root = path.resolve(__dirname, "../..");

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (name === "generated" || name === "node_modules" || name === "migrations") continue;
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full));
    else if (/\.(ts|tsx|mjs)$/.test(name) && !/\.test\.ts$/.test(name)) out.push(full);
  }
  return out;
}

// Problems in one file: "file:line key" for each old column a Record query
// or raw SQL names.
export function oldColumnReads(file: string, text: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const consts = new Map<string, ts.Expression>();
  const problems: string[] = [];
  const where = (node: ts.Node) => `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;

  (function collect(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) consts.set(node.name.text, node.initializer);
    ts.forEachChild(node, collect);
  })(source);

  function unwrap(node: ts.Expression | undefined, seen = new Set<string>()): ts.ObjectLiteralExpression | null {
    if (!node) return null;
    if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node) || ts.isTypeAssertionExpression(node)) return unwrap(node.expression, seen);
    if (ts.isObjectLiteralExpression(node)) return node;
    if (ts.isIdentifier(node) && !seen.has(node.text)) {
      seen.add(node.text);
      return unwrap(consts.get(node.text), seen);
    }
    return null;
  }

  function keyName(prop: ts.ObjectLiteralElementLike): string | null {
    if (!prop.name) return null;
    if (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) return prop.name.text;
    return null;
  }

  // Keys of a Record-level object (a select, where, data, ...). Nested
  // relations such as org are other models and are not checked here.
  function checkRecordObject(node: ts.Expression | undefined) {
    const object = unwrap(node);
    if (!object) return;
    for (const prop of object.properties) {
      if (ts.isSpreadAssignment(prop)) {
        checkRecordObject(prop.expression);
        continue;
      }
      const key = keyName(prop);
      if (!key) continue;
      if (OLD_COLUMNS.has(key)) problems.push(`${where(prop)} ${key}`);
      if (LOGIC.has(key) && ts.isPropertyAssignment(prop)) {
        const value = prop.initializer;
        if (ts.isArrayLiteralExpression(value)) value.elements.forEach((item) => checkRecordObject(item));
        else checkRecordObject(value);
      }
    }
  }

  function checkQueryArgs(node: ts.Expression | undefined) {
    const args = unwrap(node);
    if (!args) return;
    for (const prop of args.properties) {
      const key = keyName(prop);
      if (!key || !ts.isPropertyAssignment(prop)) continue;
      if (QUERY_ARGS.has(key)) {
        const value = prop.initializer;
        if (ts.isArrayLiteralExpression(value)) value.elements.forEach((item) => checkRecordObject(item));
        else checkRecordObject(value);
      }
      if (key === "distinct" && ts.isArrayLiteralExpression(prop.initializer)) {
        for (const item of prop.initializer.elements) if (ts.isStringLiteral(item) && OLD_COLUMNS.has(item.text)) problems.push(`${where(item)} ${item.text}`);
      }
    }
  }

  (function visit(node: ts.Node) {
    // db.record.findMany({...}), tx.record.update({...})
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text;
      const target = node.expression.expression;
      if (RECORD_METHODS.has(method) && ts.isPropertyAccessExpression(target) && target.name.text === "record") checkQueryArgs(node.arguments[0]);
    }
    // include: { record: { select: {...} } } from another model
    if (ts.isPropertyAssignment(node) && RECORD_RELATIONS.has(keyName(node) ?? "")) {
      const relation = unwrap(node.initializer);
      if (relation) checkQueryArgs(relation);
    }
    // Raw SQL naming an old column on "Record"
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) {
      const raw = node.getText(source);
      if (raw.includes('"Record"')) {
        for (const column of OLD_COLUMNS) if (raw.includes(`"${column}"`)) problems.push(`${where(node)} "${column}" in SQL`);
      }
    }
    ts.forEachChild(node, visit);
  })(source);
  return problems;
}

test("the checker finds old column reads, and passes reads through org", () => {
  const bad = `
    const leadSelect = { id: true, company: true, hq: true } as const;
    const extra = { ...leadSelect, role: true };
    db.record.findMany({ select: extra });
    tx.record.findFirst({ where: { OR: [{ website: { not: null } }] } });
    db.touch.findMany({ include: { record: { select: { description: true } } } });
    sql.query('SELECT "investors" FROM "Record"');
  `;
  assert.deepEqual(
    oldColumnReads("bad.ts", bad).map((line) => line.replace(/^bad\.ts:\d+ /, "")).sort(),
    ['"investors" in SQL', "company", "description", "hq", "website"].sort(),
  );
  const good = `
    const leadSelect = { id: true, role: true, org: true } as const;
    db.record.findMany({ select: leadSelect, where: { org: { website: { not: null } } } });
    db.person.findMany({ select: { company: true } });
    db.company.update({ where: { id }, data: { hq: "Toronto" } });
  `;
  assert.deepEqual(oldColumnReads("good.ts", good), []);
});

test("no code reads the old Record company columns", () => {
  const files = [...sourceFiles(path.join(root, "src")), ...sourceFiles(path.join(root, "scripts")), path.join(root, "prisma/seed.ts")];
  const problems = files.flatMap((full) => {
    const file = path.relative(root, full);
    if (ALLOWED_FILES.has(file)) return [];
    return oldColumnReads(file, readFileSync(full, "utf8"));
  });
  assert.deepEqual(problems, [], `Read these through org and cardView instead:\n${problems.join("\n")}`);
});
