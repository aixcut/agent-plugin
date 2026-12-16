import { execFileSync } from "node:child_process";
import { copyFile, cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { verifyRelease } from "../codex/scripts/verify-release.mjs";
import { createReleaseManifest } from "../codex/scripts/release-manifest.mjs";

const source = resolve(import.meta.dirname, "../codex");
const output = process.argv[2];
if (!output?.endsWith(".zip")) throw new Error("请指定新的 .zip 输出路径");
await verifyRelease(source);
const temp = await mkdtemp(join(tmpdir(), "aixcut-codex-"));
const root = join(temp, "plugin");
const read = async file => JSON.parse(await readFile(join(root, file), "utf8"));
const write = (file, data) => writeFile(join(root, file), JSON.stringify(data, null, 2) + "\n");
try {
  await cp(source, root, { recursive: true });
  const plugin = await read(".codex-plugin/plugin.json");
  plugin.name = "aixcut-local";
  plugin.version = "1.0.12";
  plugin.description = "通过本机 MCP 服务检索素材、精剪口播、制作字幕并检查成片。需要连接 Aixcut 项目。";
  Object.assign(plugin.interface, {
    displayName: "Aixcut 剪辑助手（本地测试版）",
    shortDescription: "找素材、剪口播、做字幕，交付可继续编辑的工程。",
    longDescription: "连接本机 MCP（localhost:8888），从素材中找出停顿、节拍和转场位置。支持抠像、数字人口播、项目偏好与定时任务。首次使用建议先做只读检查。部分能力需要打开项目页或使用云端服务。",
    defaultPrompt: [
      "只读检查连接和当前项目，列出最近的 5 个视频素材。不要修改工程。",
      "分析我选中的访谈前 20 秒，列出可剪停顿和保留理由，先不剪。",
      "把选中的素材剪成 30 秒口播，保留原意，配逐句字幕。完成后检查画面和字幕，不导出。"
    ]
  });
  await write(".codex-plugin/plugin.json", plugin);
  await write("contracts/compatibility.json", { ...await read("contracts/compatibility.json"), plugin_version: plugin.version });
  const url = "http://localhost:8888/mcp";
  await write(".mcp.json", { mcpServers: { [plugin.name]: { type: "http", url, oauth_resource: url } } });
  await write("release-manifest.json", await createReleaseManifest(root));
  await verifyRelease(root);
  const zip = join(temp, "plugin.zip");
  execFileSync("zip", ["-Xqr", zip, "."], { cwd: root });
  await copyFile(zip, resolve(output), constants.COPYFILE_EXCL);
  console.log(resolve(output));
} finally {
  await rm(temp, { recursive: true, force: true });
}
