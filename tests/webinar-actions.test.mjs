import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const ts = createRequire(import.meta.url)('typescript');
const source = readFileSync(new URL('../src/app/admin/actions.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

function fixture(status, beforeWrite = () => {}) {
  let row = { id: '1', slug: 'aula', status };
  const form = new FormData();
  form.set('id', row.id);
  form.set('confirmation', row.slug);
  form.set('fromList', '1');

  function from(table) {
    assert.equal(table, 'webinars');
    const filters = [];
    let write;
    return {
      select() { return this; },
      eq(field, value) { filters.push([field, value]); return this; },
      update(changes) { write = () => Object.assign(row, changes); return this; },
      delete() { write = () => { row = null; }; return this; },
      then(resolve) { resolve(this.maybeSingle()); },
      maybeSingle() {
        if (write) beforeWrite(row);
        if (!row || !filters.every(([field, value]) => row[field] === value)) return { data: null };
        const data = { ...row };
        write?.();
        return { data };
      },
    };
  }

  const actions = {};
  vm.runInNewContext(outputText, {
    exports: actions,
    require(name) {
      if (name === '@/lib/admin-auth') return { requireAdmin: async () => {} };
      if (name === '@/lib/supabase/server') return { supabaseAdmin: () => ({ from }) };
      if (name === 'next/cache') return { revalidatePath() {} };
      return {};
    },
  });
  return { actions, form, current: () => row };
}

test('archiving preserves the webinar and restoring leaves it unpublished', async () => {
  const { actions, form, current } = fixture('active');
  assert.equal((await actions.archiveWebinar(undefined, form)).ok, true);
  assert.equal(current().status, 'archived');
  await actions.restoreWebinar(form);
  assert.equal(current().status, 'draft');
});

test('permanent deletion requires both archiving and the correct slug', async () => {
  const { actions, form, current } = fixture('draft');
  const remove = () => actions.deleteWebinarPermanently(undefined, form);
  assert.match((await remove()).error, /Arquive/);
  await actions.archiveWebinar(undefined, form);
  form.set('confirmation', 'outra-aula');
  assert.match((await remove()).error, /Digite/);
  assert.equal(current().status, 'archived');
  form.set('confirmation', 'aula');
  assert.equal((await remove()).ok, true);
  assert.equal(current(), null);
});

test('a concurrent restore or rename prevents deletion after verification', async () => {
  for (const change of [{ status: 'draft' }, { slug: 'novo' }]) {
    const { actions, form, current } = fixture('archived', row => Object.assign(row, change));
    assert.match((await actions.deleteWebinarPermanently(undefined, form)).error, /mudou/);
    assert.ok(current());
  }
});

test('a webinar with an empty slug cannot be deleted without confirmation', async () => {
  const { actions, form, current } = fixture('archived');
  current().slug = '';
  form.delete('confirmation');
  assert.match((await actions.deleteWebinarPermanently(undefined, form)).error, /link/);
  assert.ok(current());
});
