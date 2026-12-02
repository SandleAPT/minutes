const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const code = fs.readFileSync(path.join(root, 'assets/js/app/haja.js'), 'utf8');
const source = JSON.parse(fs.readFileSync(path.join(root, 'haja.json'), 'utf8'));

async function screen(change) {
  const data = structuredClone(source);
  if (change) change(data);
  const elements = {};
  ['hajaSub', 'hajaDong', 'hajaHo', 'hajaLookup', 'hajaResult', 'hajaStats', 'hajaTables', 'hajaSources'].forEach(id => {
    elements[id] = {innerHTML: '', textContent: '', value: id === 'hajaDong' ? '201' : '', scrollIntoView() {}};
  });
  const context = {
    window: {},
    document: {getElementById: id => elements[id]},
    fetch: async () => ({ok: true, json: async () => data}),
    console: {warn() {}}
  };
  vm.runInNewContext(code, context);
  context.window.Haja.render();
  await new Promise(resolve => setImmediate(resolve));
  return {
    elements,
    show(dong, ho) {
      context.window.Haja.show(dong, ho);
      return elements.hajaResult.innerHTML;
    }
  };
}

test('received details explain each observed notice interval as an estimate', async () => {
  const ui = await screen();
  const cases = [
    ['204', 101, '4차 공고(2025.06.11)', '5차 공고(2025.07.30)'],
    ['204', 103, '5차 공고(2025.07.30)', '6차 공고(2026.03.13)'],
    ['201', 201, '6차 공고(2026.03.13)', '7차 공고(2026.12.02)']
  ];
  for (const [dong, ho, from, to] of cases) {
    const html = ui.show(dong, ho);
    assert.ok(html.includes(from + '까지 미수령 명단에 있었지만'));
    assert.ok(html.includes(to + '부터 명단에 없어'));
    assert.match(html, /두 공고 사이에 수령한 것으로 추정됩니다/);
    assert.match(html, /정확한 지급일·금액은 관리사무소에 확인/);
  }
});

test('already absent in the first pending notice does not invent an earlier bound', async () => {
  const ui = await screen();
  const html = ui.show('201', 102);
  assert.match(html, /확인 가능한 첫 미수령 명단인 4차 공고\(2025\.06\.11\)/);
  assert.match(html, /해당 공고 전에 수령한 것으로 추정/);
  assert.doesNotMatch(html, /3차|2025\.02\.04/);
});

test('grid stays status-only, all buildings open, pending details show documents', async () => {
  const ui = await screen();
  const grid = ui.elements.hajaTables.innerHTML;
  assert.equal((grid.match(/class="haja-ho ok"/g) || []).length, 226);
  assert.equal((grid.match(/class="haja-ho pending"/g) || []).length, 144);
  assert.equal((grid.match(/<details class="haja-dong" open>/g) || []).length, 8);
  assert.doesNotMatch(grid, /수령 시기|추정|차 공고|p-r/);
  const pending = ui.show('201', 101);
  assert.match(pending, /7차 공고 미수령 명단/);
  assert.match(pending, /등기부등본/);
  assert.doesNotMatch(pending, /수령 시기 추정|두 공고 사이/);
  assert.match(ui.show('201', 9999), /명단에 없습니다/);
});

test('missing snapshot or building is skipped rather than treated as an empty list', async () => {
  for (const change of [
    data => { delete data.pendingByRound['6']; },
    data => { delete data.pendingByRound['6']['201']; }
  ]) {
    const ui = await screen(change);
    const html = ui.show('201', 201);
    assert.match(html, /5차 공고\(2025\.07\.30\)까지/);
    assert.match(html, /7차 공고\(2026\.12\.02\)부터/);
    assert.doesNotMatch(html, /6차 공고/);
  }
  const empty = await screen(data => { data.pendingByRound['6']['201'] = []; });
  assert.match(empty.show('201', 201), /6차 공고\(2026\.03\.13\)부터/);
});

test('insufficient or contradictory histories do not assert a receipt interval', async () => {
  for (const change of [
    data => { data.pendingByRound = {}; },
    data => { delete data.pendingByRound['7']['201']; },
    data => { data.pendingByRound['5']['201'] = []; }
  ]) {
    const ui = await screen(change);
    const html = ui.show('201', 201);
    assert.match(html, /수령 시기를 추정하기 어렵습니다/);
    assert.doesNotMatch(html, /두 공고 사이에 수령한 것으로 추정됩니다/);
  }
});
