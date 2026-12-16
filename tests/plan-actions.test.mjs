import test from "node:test";
import assert from "node:assert/strict";

for (const host of ["codex", "openai"]) {
  const { semanticErrors } = await import(`../${host}/scripts/contract-semantics.mjs`);
  test(host + " validates add actions before dispatch", () => {
    const check = (mode, action) => {
      const scope = { preserve: [], delete_refs: [], authorized_actions: [action] };
      for (const [name, value] of [["edit-plan", { mode, scope }], ["plan-context", { mode, ...scope }]]) {
        const errors = semanticErrors(name, value);
        if (!action.startsWith("aixcut_")) assert.match(errors.join(), /aixcut_/);
        else if (action === "aixcut_clip.add" && mode === "mechanical") assert.match(errors.join(), /local_edit/);
        else assert.deepEqual(errors, []);
      }
    };
    check("mechanical", "aixcut_clip.add");
    check("local_edit", "clip.add");
    check("local_edit", "aixcut_clip.add");
    check("mechanical", "aixcut_caption.add");
  });
}
