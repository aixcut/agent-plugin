import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

for (const host of ['codex', 'openai']) {
  test(host + ' 创作技能和服务动作一致', () => {
    const read = path => readFileSync(new URL('../' + host + '/' + path, import.meta.url), 'utf8');
    const skill = read('skills/aixcut-creator/SKILL.md');
    const catalog = JSON.parse(read('contracts/mcp-tool-catalog.json'));
    const actions = catalog.tools.find(t => t.name === 'aixcut_creator').actions;
    assert.ok(actions.includes('schedule_activate'));
    for (const action of actions) assert.ok(skill.includes(action), action);
    for (const term of ['builtin.effect.person-cutout', 'digital_human_binding_revision', 'source_version', 'accepted_quoted_credits']) assert.ok(skill.includes(term));
  });
}
