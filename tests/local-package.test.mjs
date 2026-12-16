import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { verifyRelease } from "../codex/scripts/verify-release.mjs";

test("本地包在解压后可验证，且配置与正式版隔离", async () => {
  const root = mkdtempSync(join(tmpdir(), "aixcut-local-test-"));
  try {
    const zip = join(root, "local.zip");
    const out = join(root, "unpacked");
    execFileSync(process.execPath, [join(import.meta.dirname, "../scripts/package-local.mjs"), zip]);
    execFileSync("unzip", ["-q", zip, "-d", out]);
    const read = file => readFileSync(join(out, file), "utf8");
    assert.equal((await verifyRelease(out)).plugin, "aixcut-local");
    const plugin = JSON.parse(read(".codex-plugin/plugin.json"));
    assert.match(plugin.interface.displayName, /本地/);
    assert.match(plugin.interface.defaultPrompt[0], /只读/);
    assert.deepEqual(JSON.parse(read(".mcp.json")).mcpServers, {
      "aixcut-local": { type: "http", url: "http://localhost:8888/mcp", oauth_resource: "http://localhost:8888/mcp" }
    });
    assert.match(read("skills/aixcut-basics/SKILL.md"), /aixcut_read.*view="sources".*query.*media_type/);
    assert.match(read("skills/aixcut-creator/SKILL.md"), /schedule_activate/);
    assert.match(read("skills/aixcut-creator/SKILL.md"), /result_text/);
    assert.match(read("skills/aixcut-video-assembly/SKILL.md"), /source aspect ratio/);
    assert.match(read("skills/aixcut-timeline-editing/SKILL.md"), /action="fade".*fade_in_ms/);
    assert.match(read("skills/aixcut-video-assembly/SKILL.md"), /analyze_source.*scene_cuts/);
    assert.match(read("skills/aixcut-talking-head/SKILL.md"), /analyze_source.*silence/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
