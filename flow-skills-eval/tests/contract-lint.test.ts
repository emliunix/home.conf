import { describe, expect, it } from "vite-plus/test";

import { loadSkillDocuments } from "../src/eval/skill-loader.ts";

/**
 * L0 contract lint (design/01-fact-based-eval.md, ref-eval-design-guide.md):
 * cross-skill invariants asserted against the checked-in SKILL.md texts. Zero
 * model calls; runs in every `vp test`.
 */

const [common, grill, retro] = await loadSkillDocuments([
  "flow-common",
  "flow-grill-review",
  "flow-retro",
]);
const skills = [common, grill, retro] as const;

function frontmatter(content: string): string {
  const match = /^---\n([\s\S]*?)\n---/.exec(content);
  if (!match) throw new Error("skill is missing frontmatter");
  return match[1]!;
}

function body(content: string): string {
  return content.slice(frontmatter(content).length + 8);
}

const STATUS_WORDS = ["draft", "ready", "pending-retro", "landed"] as const;

describe("L0 contract lint: lifecycle status words", () => {
  it("flow-common's lifecycle table lists each status word exactly once with one owner", () => {
    const expectedOwners: Record<(typeof STATUS_WORDS)[number], string> = {
      draft: "drafter",
      ready: "manager",
      "pending-retro": "implementation gate",
      landed: "flow-retro",
    };

    for (const word of STATUS_WORDS) {
      const row = new RegExp(`^\\| \`${word}\` \\|[^\\n]*$`, "m");
      const matches = common!.content.match(new RegExp(row.source, "gm")) ?? [];
      expect(matches, word).toHaveLength(1);
      expect(matches[0]!, word).toContain(expectedOwners[word]);
    }
  });

  it("each status word is set by exactly one gate across the skills", () => {
    // Promotion gate (doc-verify --profile promotion in flow-common) sets ready;
    // implementation gate (flow-common) sets pending-retro; flow-retro sets landed.
    expect(common!.content).toContain("set `Status: ready`");
    expect(common!.content).toContain("set `Status: pending-retro`");
    expect(retro!.content).toContain("set `Status: landed`");

    // flow-grill-review is retired as a mandatory gate and sets no lifecycle status.
    expect(grill!.content).toContain("**Status: retired from the standard flow lifecycle.**");
    expect(grill!.content).toContain("Do **not** run grill/defend/rematch rounds");
    expect(grill!.content).not.toMatch(/\bset `Status: landed`/i);
    expect(retro!.content).not.toMatch(/set `Status: (draft|ready|reviewed)`/i);
  });
});

describe("L0 contract lint: write-target split", () => {
  it("write targets referenced by flow-common and flow-retro agree on the design/worklog split", () => {
    expect(common!.content).toContain("worklog/NN-<same-topic>.md");
    expect(common!.content).toContain("design body stays canon");
    expect(common!.content).toContain("never pasted into the design body");

    // flow-retro's retro record targets the same worklog the section map owns.
    expect(retro!.content).toContain("worklog/NN-<same-topic>.md");
  });

  it("prose ledgers are banned from the design body on both sides of the split", () => {
    expect(common!.content).toContain("never pasted into the design body");
    expect(retro!.content).toContain("Do not paste retro prose into the design body");
  });
});

describe("L0 contract lint: verification-to-key-tests chain", () => {
  it("flow-common requires translating ## Verification directly into key tests", () => {
    const impl = sectionText(common!.content, "## Implementation gate");
    expect(impl).toContain("Translate `## Verification` directly into key tests");
    expect(impl).toContain("seeded-defect-gate");
  });
});

describe("L0 contract lint: dispatch phrases and skill mentions", () => {
  it("every dispatch phrase claimed in a body is mentioned by some frontmatter description", () => {
    const phrases = new Set<string>();
    for (const skill of skills) {
      for (const match of body(skill.content).matchAll(/flow:[a-z][a-z-]*/g)) {
        phrases.add(match[0]);
      }
    }

    expect(phrases.size).toBeGreaterThan(0);
    const descriptions = skills.map((skill) => frontmatter(skill.content)).join("\n");
    for (const phrase of phrases) {
      expect(descriptions, phrase).toContain(phrase);
    }
  });

  it("flow:impl is explicitly declared to imply no separate skill file", () => {
    expect(common!.content).toMatch(/flow:impl[\s\S]*?never implies a separate skill file/);
  });

  it("every composed or referenced skill mention resolves to a checked-in skill", async () => {
    // Status words, doc-verify tool/constraint ids, and design-file prefixes are not skill mentions.
    const nonSkillTokens = new Set(["pending-retro", "draft-followup", "goal-", "ref-", "doc-verify"]);
    const mentions = new Set<string>();
    for (const skill of skills) {
      for (const match of skill.content.matchAll(/`([a-z][a-z-]+)`/g)) {
        const token = match[1]!;
        if (
          !nonSkillTokens.has(token) &&
          !token.startsWith("design-") &&
          !token.startsWith("artifact-") &&
          token.includes("-")
        ) {
          mentions.add(token);
        }
      }
    }

    const { readdir } = await import("node:fs/promises");
    const { getSkillsRoot } = await import("../src/eval/skill-loader.ts");
    const checkedIn = new Set(await readdir(getSkillsRoot()));
    for (const mention of mentions) {
      expect(checkedIn.has(mention), mention).toBe(true);
    }
  });

  it("frontmatter names match the skill directory names", () => {
    for (const skill of skills) {
      expect(frontmatter(skill.content)).toContain(`name: ${skill.name}`);
    }
  });
});

/** The stage check each flow skill carries for module documents (design/08). */
const MODULE_DOCS_STAGES = [
  { skill: common, section: "## Design contract and promotion gate" },
  { skill: common, section: "## Implementation gate" },
  { skill: retro, section: "### 5. Close the loop" },
] as const;

function sectionText(content: string, heading: string): string {
  const start = content.indexOf(heading);
  if (start < 0) throw new Error(`missing section ${heading}`);
  const level = /^#+/.exec(heading)![0].length;
  const rest = content.slice(start + heading.length);
  const next = new RegExp(`\\n#{1,${String(level)}} `).exec(rest);
  return next ? rest.slice(0, next.index) : rest;
}

describe("L0 contract lint: module documents", () => {
  it("each stage names the module documents and points at project-skeleton", () => {
    for (const { skill, section } of MODULE_DOCS_STAGES) {
      const text = sectionText(skill.content, section);
      expect(/module doc/i.test(text), `${skill.name} ${section}`).toBe(true);
      expect(text, `${skill.name} ${section}`).toContain("`project-skeleton` § Module docs");
    }
  });

  it("no flow skill restates the quad's definitions", () => {
    for (const skill of skills) {
      const defines = ["contract.md", "model.md", "properties.md", "verification.md"].filter((file) =>
        new RegExp(`\`${file.replace(".", "\\.")}\`\\s*\\|`).test(skill.content),
      );
      expect(defines, skill.name).toEqual([]);
    }
  });
});

describe("L0 contract lint: retro outcomes (design/09)", () => {
  const verdicts = sectionText(retro.content, "### 4. Route each finding");

  it("flow-retro states the row test and the four verdicts", () => {
    expect(verdicts).toContain("**The test.**");
    expect(verdicts).toMatch(/\*\*Covers\*\*[\s\S]*\*\*Verification\*\*/);
    for (const verdict of ["**Land**", "**Land with follow-ups**", "**Route back to implementation**", "**Breakout**"]) {
      expect(verdicts, verdict).toContain(verdict);
    }
    expect(verdicts).toContain("`draft-followup`");
    expect(verdicts).toContain("round budget");
  });

  it("flow-retro makes no direct edits and keeps no direct-edit wording", () => {
    expect(retro.content).toContain("**The retro makes no direct edits.**");
    for (const stale of [
      "rewrite the design body",
      "complexity removals applied",
      "bounded correction to the documents or the code",
      "**Complexity removed:**",
      "**Design revisions:**",
      "Module documents match the as-built",
    ]) {
      expect(retro.content.includes(stale), stale).toBe(false);
    }
  });

  it("flow-common names both routes back and the retro breakout trigger", () => {
    expect(common.content).toContain("implementation (verdict 3, counts a round) and breakout (verdict 4)");
    expect(common.content).toContain("including a retro's verdict 4");
  });
});
