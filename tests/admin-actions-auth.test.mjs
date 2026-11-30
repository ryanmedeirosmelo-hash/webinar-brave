import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');

// Toda função exportada destes arquivos "use server" vira um endpoint POST
// público. A checagem de sessão precisa ser a PRIMEIRA instrução de cada uma.
const SERVER_ACTION_FILES = ['../src/app/admin/actions.ts', '../src/app/admin/disparos.ts'];

test('every exported admin server action checks the admin session first', () => {
  for (const file of SERVER_ACTION_FILES) {
    const text = readFileSync(new URL(file, import.meta.url), 'utf8');
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true);
    const exported = source.statements.filter(
      (node) =>
        ts.isFunctionDeclaration(node) &&
        node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    );
    assert.ok(exported.length > 0, `${file} should export actions`);
    for (const fn of exported) {
      const first = fn.body?.statements[0];
      assert.ok(first, `${fn.name.text} has an empty body`);
      assert.equal(
        first.getText(source),
        'await requireAdmin();',
        `${file}: ${fn.name.text} must start with "await requireAdmin();"`
      );
    }
  }
});

function loadAdminAuth({ cookie, configured }) {
  const code = readFileSync(new URL('../src/lib/admin-auth.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  const redirects = [];
  vm.runInNewContext(compiled, {
    module: mod,
    exports: mod.exports,
    Buffer,
    process: { env: { ADMIN_SESSION_TOKEN: configured } },
    require(name) {
      if (name === 'next/headers')
        return { cookies: async () => ({ get: () => (cookie === undefined ? undefined : { value: cookie }) }) };
      if (name === 'next/navigation')
        return {
          redirect(to) {
            redirects.push(to);
            throw new Error('NEXT_REDIRECT');
          },
        };
      if (name === '@/proxy') return { ADMIN_COOKIE: 'aw_admin' };
      return require(name);
    },
  });
  return { ...mod.exports, redirects };
}

test('admin session rejects missing, forged, wrong-length and unconfigured tokens', async () => {
  for (const [cookie, configured] of [
    [undefined, 'server-session'],
    ['forged-session', 'server-session'],
    ['x', 'server-session'],
    ['', ''],
    [undefined, undefined],
    ['anything', undefined],
  ]) {
    const auth = loadAdminAuth({ cookie, configured });
    assert.equal(await auth.isAdminSession(), false, `cookie=${cookie} configured=${configured}`);
    await assert.rejects(auth.requireAdmin(), /NEXT_REDIRECT/);
    assert.deepEqual(auth.redirects, ['/admin/login']);
  }
});

test('admin session accepts the configured token', async () => {
  const auth = loadAdminAuth({ cookie: 'server-session', configured: 'server-session' });
  assert.equal(await auth.isAdminSession(), true);
  await auth.requireAdmin();
  assert.deepEqual(auth.redirects, []);
});
