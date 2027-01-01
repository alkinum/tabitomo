// Collects every interface string and checks the translation catalogs.
//   node scripts/i18n-audit.mjs          check
//   node scripts/i18n-audit.mjs --list   print the English source strings as JSON
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const catalogRoot = path.join(root, 'packages/tabitomo-core/src/i18n/messages');
const LOCALES = ['zh', 'zh-Hant', 'ja', 'ko', 'fr', 'es'];
const SOURCES = ['packages/tabitomo-core/src', 'src', 'apps/mobile/App.tsx', 'apps/mobile/src'];
// Messages thrown by Swift and Objective-C++ reach the interface through errorText().
const NATIVE = ['packages/tabitomo-native-speech', 'packages/tabitomo-native-vision', 'packages/tabitomo-native-cloudkit',
  'packages/tabitomo-native-local-models', 'apps/mobile/modules/tabitomo-travel'];

function* files(target, extensions) {
  const full = path.join(root, target);
  if (fs.statSync(full).isFile()) { yield full; return; }
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    if (['node_modules', 'vendor', 'messages', 'build'].includes(entry.name)) continue;
    const next = path.join(target, entry.name);
    if (entry.isDirectory()) yield* files(next, extensions);
    else if (extensions.some(extension => entry.name.endsWith(extension)) && !/\.test\.tsx?$|^smoke\.ts$/.test(entry.name)) yield path.join(root, next);
  }
}

/** Text -> { one?, where }. A plural is keyed by its general form. */
const found = new Map();
const problems = [];
const add = (text, where, one) => {
  const known = found.get(text);
  if (!known) found.set(text, { one, where: [where] });
  else {
    known.one ??= one;
    if (!known.where.includes(where)) known.where.push(where);
  }
};

function literals(node) {
  if (!node) return [];
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node)) return literals(node.expression);
  if (ts.isConditionalExpression(node)) return [...literals(node.whenTrue), ...literals(node.whenFalse)];
  if (ts.isBinaryExpression(node)) {
    if (node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const [left, right] = [literals(node.left), literals(node.right)];
      return left.length === 1 && right.length === 1 ? [left[0] + right[0]] : [];
    }
    return [...literals(node.left), ...literals(node.right)];
  }
  return [];
}

for (const target of SOURCES) for (const file of files(target, ['.ts', '.tsx'])) {
  const name = path.relative(root, file);
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true,
    file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = node => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const call = node.expression.text;
      const where = `${name}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
      if (call === 't' || call === 'msg') {
        literals(node.arguments[0]).forEach(text => add(text, where));
        if (node.arguments[0] && ts.isTemplateExpression(node.arguments[0])) problems.push(`${where}: t() needs a fixed string`);
      } else if (call === 'translate') literals(node.arguments[1]).forEach(text => add(text, where));
      else if (call === 'errorText') literals(node.arguments[1]).forEach(text => add(text, where));
      else if (call === 'plural') {
        const [one] = literals(node.arguments[1]);
        const [other] = literals(node.arguments[2]);
        if (one === undefined || other === undefined) problems.push(`${where}: plural() needs fixed strings`);
        else add(other, where, one);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

for (const target of NATIVE) for (const file of files(target, ['.swift', '.mm', '.cpp', '.ts'])) {
  const name = path.relative(root, file);
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
    for (const [, text] of line.matchAll(/"((?:[^"\\]|\\.)*)"|(?<=Error\()'((?:[^'\\]|\\.)*)'/g).map(match => [0, match[1] ?? match[2]])) {
      // Sentences only. Keys, file names and interpolated details are not interface text.
      if (/^[A-Z][^%]*\s[^%]*[.?!]$/.test(text) && !text.includes('\\(')) add(text, `${name}:${index + 1}`);
    }
  });
}

const sorted = [...found].sort(([a], [b]) => a.localeCompare(b, 'en'));
if (process.argv.includes('--list')) {
  console.log(JSON.stringify(Object.fromEntries(sorted.map(([text, value]) => [text, value])), null, 1));
  process.exit(0);
}

const placeholders = text => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join(' ');
for (const locale of LOCALES) {
  const catalog = JSON.parse(fs.readFileSync(path.join(catalogRoot, `${locale}.json`), 'utf8'));
  for (const [text, { one, where }] of sorted) {
    const entry = catalog[text];
    if (entry === undefined) { problems.push(`${locale}: missing "${text}" (${where[0]})`); continue; }
    const forms = Array.isArray(entry) ? entry : [entry];
    if (Array.isArray(entry) && (one === undefined || entry.length !== 2)) problems.push(`${locale}: "${text}" is not a plural pair`);
    forms.forEach((form, index) => {
      if (typeof form !== 'string' || !form.trim()) { problems.push(`${locale}: empty "${text}"`); return; }
      // The singular may spell the count out.
      const expected = placeholders(text);
      const actual = placeholders(form);
      const optional = index === 0 && forms.length === 2;
      if (actual !== expected && !(optional && actual === placeholders(text.replaceAll('{n}', '')))) {
        problems.push(`${locale}: placeholders differ in "${text}": ${actual || 'none'}`);
      }
      if (/^\s|\s$/.test(form) !== /^\s|\s$/.test(text)) problems.push(`${locale}: outer spaces differ in "${text}"`);
    });
  }
  for (const text of Object.keys(catalog)) if (!found.has(text)) problems.push(`${locale}: unused "${text}"`);
}

if (problems.length) {
  console.error(problems.slice(0, 200).join('\n'));
  console.error(`\ni18n audit failed: ${problems.length} problem(s).`);
  process.exit(1);
}
console.log(`i18n audit passed: ${found.size} strings in ${LOCALES.length} languages.`);
