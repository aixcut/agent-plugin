import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { test } from "node:test";

const root = resolve(new URL("..", import.meta.url).pathname);
const hosts = ["codex", "openai"];

const walk = (directory) =>
  readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

for (const host of hosts) {
  const hostRoot = join(root, host);
  const skillsRoot = join(hostRoot, "skills");
  test(`${host} distinguishes project status, new writes and receipt lookups`, () => {
    const guide = readFileSync(join(skillsRoot, "aixcut-basics/SKILL.md"), "utf8");
    assert.match(guide, /page_status.*omit .*timeline_id/);
    assert.match(guide, /UUID v4.*schedule_run_now/);
    assert.match(guide, /mutation_receipt.*original key/);
    const timeline = readFileSync(join(skillsRoot, "aixcut-timeline-editing/SKILL.md"), "utf8");
    assert.match(timeline, /NLE_IDEMPOTENCY_CONFLICT.*mutation_receipt.*never switch keys/i);
  });
  const catalog = readJson(join(hostRoot, "contracts/mcp-tool-catalog.json"));
  const tools = new Map(catalog.tools.map((tool) => [tool.name, new Set(tool.actions)]));
  const skillFiles = walk(skillsRoot).filter((path) => path.endsWith(".md"));
  test(`${host}: 口播从带时间的转写开始，字幕按成片时间分批写入`, () => {
    const speech = readFileSync(join(skillsRoot, "aixcut-talking-head/SKILL.md"), "utf8");
    assert.match(speech, /view="source_lines", source=media_id, include=\["time"\]/);
    assert.ok(speech.includes("source_start_ms"));
    assert.ok(speech.includes("duration_ms"));
    const captions = readFileSync(join(skillsRoot, "aixcut-captions/SKILL.md"), "utf8");
    assert.ok(captions.includes("output timeline"));
    assert.ok(captions.includes("start_ms"));
    assert.ok(captions.includes("safe area"));
  });
  test(`${host}: 首调示例必须可执行，画布操作指定时间轴`, () => {
    const basics = readFileSync(join(skillsRoot, "aixcut-basics/SKILL.md"), "utf8");
    assert.ok(basics.includes('aixcut_agent_bootstrap(action="start", intent="talking_head")'));
    const projects = readFileSync(join(skillsRoot, "aixcut-projects/SKILL.md"), "utf8");
    assert.ok(projects.includes('aixcut_open(target="project_list")'));
    for (const file of skillFiles) {
      const text = readFileSync(file, "utf8");
      assert.doesNotMatch(text, /intent=\.\.\.|aixcut_project\(action="list"\)/, file);
      for (const line of text.split("\n").filter(l => l.includes('aixcut_project(action="canvas"'))) {
        assert.match(line, /timeline_id/, file);
      }
    }
  });
  const selector = { aixcut_open: "target", aixcut_read: "view", aixcut_review: "view" };

  test(`${host}: every referenced MCP tool exists in the live catalog`, () => {
    for (const file of skillFiles) {
      const source = readFileSync(file, "utf8");
      for (const match of source.matchAll(/\baixcut_[a-z_]+\b/g)) {
        assert.ok(tools.has(match[0]), `${relative(root, file)} uses unknown tool ${match[0]}`);
      }
    }
  });

  test(`${host}: every explicit action or selector exists`, () => {
    for (const file of skillFiles) {
      const source = readFileSync(file, "utf8");
      for (const [tool, allowed] of tools) {
        const field = selector[tool] ?? "action";
        const regex = new RegExp(`\\b${tool}\\(\\s*${field}="([^"]+)"`, "g");
        for (const match of source.matchAll(regex)) {
          assert.ok(allowed.has(match[1]), `${relative(root, file)} has invalid ${tool}.${field}=${match[1]}`);
        }
      }
    }
  });

  test(`${host}: examples have no empty argument slots`, () => {
    for (const file of skillFiles) {
      assert.doesNotMatch(readFileSync(file, "utf8"), /,\s*,/, relative(root, file));
    }
  });

  test(`${host}: the timeline_id rule names the views that reject it`, () => {
    // Skill 说「每次 read 都带 timeline_id」，但媒体级/突变级 view 的 schema 会拒绝它。
    // 规则必须写出例外，否则 agent 每次都要浪费一次纠正调用。
    const actions = readFileSync(join(skillsRoot, "aixcut-timeline-editing/references/actions.md"), "utf8");
    const rule = actions.split("\n").find((line) => line.startsWith("- `timeline_id`:")) ?? "";
    assert.match(rule, /timeline-scoped|时间轴/);
    for (const view of ["sources", "source_lines", "mutation_receipt"]) assert.match(rule, new RegExp(view));
    // 动作面很大，规则必须给出「项目级动作不带」的类别和运行时的恢复话术，而不是让模型逐个试。
    assert.match(rule, /project- and asset-scoped/i);
    assert.match(rule, /this action is project-scoped and takes no timeline_id/);
    for (const scope of ["aixcut_media", "aixcut_upload_link"]) assert.match(rule, new RegExp(scope));
    assert.match(rule, /speech\/transcript and generation action/i);
  });

  test(`${host}: headless export binds the timeline it renders`, () => {
    // 不带 timeline_id 会渲染项目默认时间轴：导出必须显式绑定正在编辑的那条轴，
    // 并把两个渲染前校验错误当作绑定错误处理。
    const exportSkill = readFileSync(join(skillsRoot, "aixcut-export/SKILL.md"), "utf8");
    assert.match(exportSkill, /aixcut_export\(\s*action="submit"[^)]*timeline_id/i);
    assert.match(exportSkill, /omit[^.]{0,200}default timeline/i);
    assert.match(exportSkill, /RENDER_SEQUENCE_NOT_FOUND/);
    assert.match(exportSkill, /RENDER_CANVAS_SIZE_INVALID/);

    const knownErrors = readFileSync(join(skillsRoot, "aixcut-known-errors/SKILL.md"), "utf8");
    assert.match(knownErrors, /RENDER_SEQUENCE_NOT_FOUND/);
    assert.match(knownErrors, /RENDER_CANVAS_SIZE_INVALID/);
  });

  test(`${host}: music volume and extracted video audio are explicit`, () => {
    const timeline = readFileSync(join(skillsRoot, "aixcut-timeline-editing/SKILL.md"), "utf8");
    assert.match(timeline, /aixcut_audio\(action="update",[^)]*target[^)]*volume/i);
    assert.match(timeline, /aixcut_frontend\(action="media\.extract_audio"/);

    const assembly = [
      "aixcut-video-assembly/SKILL.md",
      "aixcut-video-assembly/references/pipeline.md",
    ]
      .map((file) => readFileSync(join(skillsRoot, file), "utf8"))
      .join("\n");
    assert.match(assembly, /aixcut_audio\(action="update",[^)]*target[^)]*volume/i);
  });

  test(`${host}: assembly guidance keeps audio optional and ordered after visual structure`, () => {
    const assembly = [
      "aixcut-video-assembly/SKILL.md",
      "aixcut-video-assembly/references/pipeline.md",
    ]
      .map((file) => readFileSync(join(skillsRoot, file), "utf8"))
      .join("\n");
    assert.match(assembly, /existing correct (?:voice|narration)[\s\S]{0,160}(?:preserve|reuse)/i);
    assert.match(assembly, /optional[- ]?music[\s\S]{0,160}(?:no music|keep music off|不添加音乐)/i);
    assert.match(assembly, /visual structure[\s\S]{0,240}(?:voice|配音)[\s\S]{0,240}(?:captions|字幕)[\s\S]{0,240}(?:music|音乐)/i);
  });

  test(`${host}: review guidance requires independent visual and audio evidence`, () => {
    const quality = readFileSync(join(root, host, "references/core/quality-gates.md"), "utf8");
    const verification = readFileSync(join(skillsRoot, "aixcut-verification/SKILL.md"), "utf8");
    const text = `${quality}\n${verification}`;
    assert.match(text, /composed frame|合成帧/i);
    assert.match(text, /listened|试听/i);
    assert.match(text, /structure[\s\S]{0,160}semantic[\s\S]{0,160}visual[\s\S]{0,160}audio/i);
    assert.match(text, /(?:字幕|caption track)[\s\S]{0,180}(?:视觉|visual packaging|Motion Graph)[\s\S]{0,180}(?:独立|dedicated visual tracks|分轨)/i);
  });

  test(`${host}: the generation Skill reports what a model ignored`, () => {
    // The receipt carries warnings when a model ignores a requested length or frame
    // (generation_duration_ignored, generation_frame_resized). Without this rule the
    // caller reports "done" and the user never learns the request was not honoured.
    const skill = readFileSync(join(skillsRoot, "aixcut-generation/SKILL.md"), "utf8");
    assert.match(skill, /warnings/i);
    assert.match(skill, /generation_duration_ignored/);
    assert.match(skill, /generation_frame_resized/);
    assert.match(skill, /generation_layer_decomposition_incomplete/);
  });

  test(`${host}: the generation Skill names the audio kind`, () => {
    // 音频创作（Seed Audio）是 MCP 的 kind=audio；技能不提，调用方就只会用音乐。
    const skill = readFileSync(join(skillsRoot, "aixcut-generation/SKILL.md"), "utf8");
    assert.match(skill, /Seed Audio/);
    assert.doesNotMatch(skill, /Seed Audio[^.]*bitrate/);
  });

  test(`${host}: does not reference retired MCP tool names outside retirement notes`, () => {
    const retirementNote = /旧\s*`aixcut_[a-z_]+`\s*Tool 已退役/;
    const offenders = [];
    for (const file of walk(hostRoot)) {
      if (!/\.(md|mjs|json|yaml)$/.test(file)) continue;
      for (const line of readFileSync(file, "utf8").split("\n")) {
        if (retirementNote.test(line)) continue;
        for (const match of line.matchAll(/\baixcut_[a-z_]+\b/g)) {
          if (!tools.has(match[0])) offenders.push(`${relative(root, file)}: ${match[0]}`);
        }
      }
    }
    assert.deepEqual(offenders, [], `retired MCP tool names: ${offenders.join(", ")}`);
  });
}
