import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');

// As páginas do lead leem webinar, oferta e chat de um cache (lib/public-webinar.ts).
// Uma gravação do painel que não chame `expirePublicContent()` deixaria o lead
// vendo a versão antiga por até 1 minuto — horário, vídeo ou oferta errados.
const WRITERS = [
  '../src/app/admin/actions.ts',
  '../src/app/admin/chat-capture.ts',
  '../src/app/admin/api/upload/route.ts',
];

const WRITE_CALL = new Set(['insert', 'update', 'delete', 'upsert', 'rpc']);

function callsMethod(node, names) {
  let found = false;
  const visit = (child) => {
    if (found) return;
    if (
      ts.isCallExpression(child) &&
      ts.isPropertyAccessExpression(child.expression) &&
      names.has(child.expression.name.text)
    ) {
      found = true;
      return;
    }
    ts.forEachChild(child, visit);
  };
  visit(node);
  return found;
}

function callsFunction(node, name) {
  let found = false;
  const visit = (child) => {
    if (found) return;
    if (ts.isCallExpression(child) && ts.isIdentifier(child.expression) && child.expression.text === name) {
      found = true;
      return;
    }
    ts.forEachChild(child, visit);
  };
  visit(node);
  return found;
}

test('every admin write expires the cached public content', () => {
  let writers = 0;
  for (const file of WRITERS) {
    const text = readFileSync(new URL(file, import.meta.url), 'utf8');
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true);
    const exported = source.statements.filter(
      (node) =>
        ts.isFunctionDeclaration(node) &&
        node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    );
    for (const fn of exported) {
      if (!fn.body || !callsMethod(fn.body, WRITE_CALL)) continue;
      writers++;
      assert.ok(
        callsFunction(fn.body, 'expirePublicContent'),
        `${file}: ${fn.name.text} grava no banco mas não chama expirePublicContent()`
      );
    }
  }
  // Garante que o teste está de fato enxergando as ações (19 + 2 + upload).
  assert.ok(writers >= 22, `esperava ao menos 22 gravações, encontrei ${writers}`);
});
