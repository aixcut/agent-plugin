import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

for (const host of ["codex", "openai"]) {
  test(host + " 重复素材跳过上传和完成请求", async () => {
    const skill = await readFile(new URL("../" + host + "/skills/aixcut-timeline-editing/SKILL.md", import.meta.url), "utf8");
    const block = skill.slice(skill.indexOf('action="prepare_upload"')).split("2. PUT")[0];
    assert.match(block, /duplicate=true.*media_id.*skip both PUT and .*complete_upload/);
  });
}
