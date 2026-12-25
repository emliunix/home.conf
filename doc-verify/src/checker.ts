import { execFileSync } from "node:child_process";
import { documentSectionsNote, explainSectionMatch, sectionIdMatches } from "./normalize.js";
import path from "node:path";
import { createMockJevJudgeBackend, type JudgeBackend } from "deepclause-sdk";

import {
  CompanionMetadata,
  DocVerifyConfig,
  DocumentIncludeRule,
  documentRuleFor,
  documentTraceFor,
  parseCompanion,
  parseConfig,
} from "./config.js";
import { fileOracleCache } from "./cache.js";
import { inventoryExists } from "./dependencies.js";
import { loadDocVerifyEnv } from "./local-env.js";
import { judgePrerequisiteGap, productionBackend } from "./judge.js";
import {
  bindingBasis,
  bindingReason,
  bindingSections,
  bindingSpan,
  composeModules,
  ModuleError,
  renderProof,
  renderReport,
  runProgram,
  type BindingReport,
  type EngineReport,
} from "./engine/index.js";
import { segmentMarkdown } from "./segments.js";
import { MissingBlobError, SnapshotMode, captureSnapshots } from "./snapshot.js";
import {
  ArtifactReport,
  BlockedError,
  ConfigNotFoundError,
  ConfigNotStagedError,
  Finding,
  FindingVerdict,
  Profile,
  RepoPath,
  Section,
  SectionId,
  TextBlob,
  UsageError,
  VerificationReport,
  Verdict,
  WarningDiagnostic,
  repoPath,
  sectionId,
} from "./types.js";

const bootstrapPatterns = ["design/**/*.md", "goals/**/*.md"];

export interface CheckOptions {
  root?: string;
  mode: SnapshotMode;
  profile: Profile;
  /** Section ids for the `selected(D, S)` fact; every section when absent. */
  sections?: string[];
  backend?: JudgeBackend;
  /**
   * The persistent oracle cache: `use` (default) unless the profile says `cache: refresh`;
   * `off` (`--no-cache`) neither reads nor writes it.
   */
  cache?: "use" | "off";
}

export async function checkDocuments(options: CheckOptions): Promise<VerificationReport> {
  const started = performance.now();
  const root = options.root ?? gitRoot(process.cwd());
  loadDocVerifyEnv(root);
  const bootstrap = await captureSnapshots({
    root,
    mode: options.mode,
    documentRules: bootstrapPatterns.map((pattern) => ({ pattern })),
    invalidationPatterns: [".doc-verify.yaml"],
  });
  let configBlob: TextBlob;
  try {
    configBlob = await bootstrap.readCandidate(repoPath(".doc-verify.yaml"));
  } catch (error) {
    if (!(error instanceof MissingBlobError)) {
      throw error;
    }
    if (options.mode.kind === "staged") {
      throw new ConfigNotStagedError(
        "config .doc-verify.yaml is not in the Git index; run `git add .doc-verify.yaml` and retry",
      );
    }
    throw new ConfigNotFoundError(
      `config .doc-verify.yaml not found; expected ${path.join(root, ".doc-verify.yaml")}`,
    );
  }
  const config = parseConfig(configBlob);
  const pair = await captureSnapshots({
    root,
    mode: options.mode,
    documentRules: config.documents,
    invalidationPatterns: config.invalidation_patterns,
  });
  if (options.mode.kind === "paths") {
    const consumed = new Set<RepoPath>();
    for (const [artifact, impact] of pair.impactPaths) {
      consumed.add(artifact);
      for (const entry of impact) {
        consumed.add(entry);
      }
    }
    const unmatched = pair.changedRoots.filter((file) => !consumed.has(file));
    if (unmatched.length > 0) {
      throw new UsageError(
        `--paths selected no configured document or dependency: ${unmatched.join(", ")}`,
      );
    }
  }
  const selectedIds = options.sections?.map(sectionId);
  const exists = inventoryExists(root, pair.candidateInventory, pair.workingTree);
  const repository = { exists, files: pair.candidateInventory, gitRefs: pair.gitRefs, resolveSpec: specResolver(root),
    readTarget: targetReader(exists, pair.readCandidateText) };
  const artifacts: ArtifactReport[] = [];
  for (const file of pair.candidatePaths) {
    const rule = findDocumentRule(config, file);
    if (rule === undefined) {
      continue;
    }
    const entry = pair.candidate.entries.get(file);
    const impactPath = pair.impactPaths.get(file) ?? [file];
    if (entry === undefined || "deleted" in entry) {
      artifacts.push(deletedReport(file, rule, impactPath, documentTraceFor(config.documents, file)));
      continue;
    }
    artifacts.push(await checkArtifact({
      root,
      file,
      blob: entry,
      rule,
      config,
      impactPath,
      selectorTrace: documentTraceFor(config.documents, file),
      readCandidate: pair.readCandidate,
      repository,
      requestedProfile: options.profile,
      cacheEnabled: options.cache !== "off",
      ...(selectedIds === undefined ? {} : { selectedIds }),
      ...(options.backend === undefined ? {} : { backend: options.backend }),
    }));
  }
  const verdict = combineVerdicts(artifacts.map((artifact) => artifact.verdict));
  return {
    schemaVersion: 1,
    invocation: modeLabel(options.mode),
    requestedProfile: options.profile,
    baselineId: pair.baseline.id,
    candidateId: pair.candidate.id,
    policyVersion: config.policy.version,
    changedRoots: pair.changedRoots,
    affectedArtifacts: pair.candidatePaths,
    artifacts,
      warningCount: artifacts.reduce((sum, artifact) => sum + artifact.warnings.length, 0),
      semanticCalls: artifacts.reduce((sum, artifact) => sum + artifact.semanticCalls, 0),
      cacheHits: artifacts.reduce((sum, artifact) => sum + artifact.cacheHits, 0),
      coverage: {
        unasked: artifacts.flatMap((artifact) => (artifact.engine?.report.coverage.unasked ?? []).map((atom) => `${atom}: ${artifact.path}`)),
        unanswered: artifacts.flatMap((artifact) => (artifact.engine?.report.coverage.unanswered ?? []).map((atom) => `${atom}: ${artifact.path}`)),
        asked: artifacts.reduce((sum, artifact) => sum + (artifact.engine?.report.coverage.asked ?? 0), 0),
        evaluated: artifacts.reduce((sum, artifact) => sum + (artifact.engine?.report.coverage.evaluated ?? 0), 0),
        complete: artifacts.every((artifact) => artifact.engine === undefined || artifact.engine.report.coverage.complete),
      },
      verdict,
    timingMs: Math.round(performance.now() - started),
  };
}

async function checkArtifact(input: {
  root: string;
  file: RepoPath;
  blob: TextBlob;
  rule: DocumentIncludeRule;
  config: DocVerifyConfig;
  impactPath: RepoPath[];
  selectorTrace: ArtifactReport["selectorTrace"];
  readCandidate: (path: RepoPath) => Promise<TextBlob>;
  repository: RepositoryView;
  requestedProfile: Profile;
  cacheEnabled: boolean;
  selectedIds?: SectionId[];
  backend?: JudgeBackend;
}): Promise<ArtifactReport> {
  const sections = segmentMarkdown(input.blob.content);
  const findings: Finding[] = [];
  const warnings: WarningDiagnostic[] = [];
  for (const required of input.rule.required_sections) {
    if (!sections.some((section) => sectionIdMatches(sectionId(required), section.id))) {
      findings.push(finding(input.file, sections[0], "structure.required-section", "NO-GO",
        `missing required section -- ${explainSectionMatch(required, sections.map((s) => s.id))} [${documentSectionsNote(sections.map((s) => s.id))}]`));
    }
  }
  // A deterministic pre-check, no judge: a canon module page holds current law only, so dated or
  // progress prose is NO-GO. A literal date or phrase inside a code span or fenced block is a
  // format example, not history, and is skipped. The judge's `current_not_history` covers the
  // subtle cases.
  if (input.rule.artifact_kind.startsWith("module-")) {
    for (const section of sections) {
      const prose = section.content.replace(/```[\s\S]*?```/g, "").replace(/`[^`]*`/g, "");
      const hit = DATED_PROSE.map((pattern) => pattern.exec(prose)).find((match) => match !== null);
      if (hit !== undefined) {
        findings.push(finding(input.file, section, "structure.dated-prose", "NO-GO",
          `section '${section.id}' carries dated or progress prose ('${hit[0]}'); canon holds current law only — reword it, or put a literal example in a code span or fenced block`));
      }
    }
  }
  const companionPath = repoPath(input.file.replace(/\.md$/i, ".yaml"));
  const companion = await optionalCompanion(input.readCandidate, companionPath);
  if (companion === undefined) {
    warnings.push(warning(input.file, "metadata.missing-companion", "no adjacent companion; using repository defaults"));
  } else if (companion.document.kind !== input.rule.artifact_kind) {
    throw new UsageError(`invalid ${companionPath}: document.kind must be ${input.rule.artifact_kind}`);
  }
  if (companion?.legacyVerification === true) {
    warnings.push(warning(input.file, "metadata.legacy-verification",
      `${companionPath} carries a v1 verification: block, which is ignored; the rule's modules verify this document`));
  }
  return checkWithModules({ ...input, modules: modulesFor(input.rule, companion, companionPath), sections, findings, warnings,
    ...(companion?.document.status === undefined ? {} : { companionStatus: companion.document.status }),
    ...(companion?.maxOracleEvidenceBytes === undefined ? {} : { maxOracleEvidenceBytes: companion.maxOracleEvidenceBytes }) });
}

/**
 * The rule's modules for this document. A companion's `document.type` selects one of the rule's
 * named types, replacing its default `modules`; with no `type` the default applies. An unknown
 * type is refused, naming the declared ones.
 */
function modulesFor(rule: DocumentIncludeRule, companion: CompanionMetadata | undefined, companionPath: RepoPath): string[] {
  const type = companion?.document.type;
  if (type === undefined) {
    return rule.modules;
  }
  const chosen = rule.types?.[type];
  if (chosen === undefined) {
    const known = Object.keys(rule.types ?? {});
    throw new UsageError(`invalid ${companionPath}: document.type ${JSON.stringify(type)} is not one of ${known.length === 0 ? "(the rule declares no types)" : known.join(", ")}`);
  }
  return chosen.modules;
}

/**
 * The design-04 path: compose the rule's modules, derive the document's facts, and run the
 * engine. A draft runs only the constraints without `profiles` (the structural ones);
 * every other status runs the `promotion` profile. The verdict and findings are the engine's.
 */
async function checkWithModules(input: {
  root: string;
  file: RepoPath;
  blob: TextBlob;
  rule: DocumentIncludeRule;
  config: DocVerifyConfig;
  impactPath: RepoPath[];
  selectorTrace: ArtifactReport["selectorTrace"];
  readCandidate: (path: RepoPath) => Promise<TextBlob>;
  repository: RepositoryView;
  requestedProfile: Profile;
  cacheEnabled: boolean;
  selectedIds?: SectionId[];
  backend?: JudgeBackend;
  modules: string[];
  sections: Section[];
  findings: Finding[];
  warnings: WarningDiagnostic[];
  companionStatus?: string;
  maxOracleEvidenceBytes?: number;
}): Promise<ArtifactReport> {
  const statusSection = input.sections.find((section) => section.id === "status");
  const status = input.rule.status_from === "title"
    ? titleStatus(input.blob.content)
    : (sectionBody(statusSection) ?? input.companionStatus)?.toLowerCase().replace(/[^a-z-]/g, "");
  const profile: Exclude<Profile, "auto"> = input.requestedProfile !== "auto"
    ? input.requestedProfile
    : status === "draft" ? "draft" : "promotion";
  const base: Omit<ArtifactReport, "findings" | "verdict" | "semanticCalls"> = {
    path: input.file,
    artifactKind: input.rule.artifact_kind,
    profile,
    impactPath: input.impactPath,
    selectorTrace: input.selectorTrace,
    requiredSections: input.rule.required_sections,
    sections: input.sections.map(({ content: _content, ...section }) => section),
    cacheHits: 0,
    warnings: input.warnings,
  };
  const findings = [...input.findings];
  if (findings.length > 0) {
    return { ...base, findings, semanticCalls: 0, verdict: combineVerdicts(findings.map((item) => item.verdict)) };
  }
  let composed;
  try {
    composed = await composeModules(input.modules, input.readCandidate);
  } catch (error) {
    if (error instanceof ModuleError) {
      throw new UsageError(`invalid modules for ${input.file}: ${error.message}`);
    }
    throw error;
  }
  // No key is not a reason to skip the structural constraints: the engine runs without a judge,
  // decides every constraint whose goal reads no oracle, and fails BLOCKED only at the round
  // that must ask one.
  let backend = input.backend;
  let unavailable: string | undefined;
  if (backend === undefined) {
    try {
      backend = productionBackend(input.config.judge.model, input.root);
    } catch (error) {
      if (!(error instanceof BlockedError)) {
        throw error;
      }
      unavailable = error.message;
    }
  }
  const meta: Record<string, string> = { kind: input.rule.artifact_kind };
  if (status !== undefined && status.length > 0) {
    meta.status = status;
  }
  // The status word is the line's first token, so `status` alone cannot tell "reviewed" from
  // "Reviewed — nearly done". `status_words` counts the line's tokens for a module to constrain.
  const line = input.rule.status_from === "title" ? undefined : statusLine(statusSection);
  if (line !== undefined) {
    meta.status_words = String(line.split(/\s+/).length);
  }
  const cacheSetting = input.config.profiles?.[profile]?.cache;
  const cache = input.cacheEnabled ? fileOracleCache(input.root, cacheSetting === "refresh" ? "refresh" : "use") : undefined;
  const report = await runProgram({
    moduleYaml: composed.yaml,
    documents: [{ path: input.file, markdown: input.blob.content, meta, ...input.repository,
      ...(input.maxOracleEvidenceBytes === undefined ? {} : { maxOracleEvidenceBytes: input.maxOracleEvidenceBytes }),
      ...(input.selectedIds === undefined ? {} : { selected: input.selectedIds }) }],
    backend,
    ...(unavailable === undefined ? {} : { unavailable }),
    model: input.config.judge.model,
    policy: {
      maxEvidenceBytes: input.config.policy.max_evidence_bytes,
      forbiddenLiterals: input.config.policy.forbidden_literals,
      version: input.config.policy.version,
    },
    profile,
    ...(cache === undefined ? {} : { cache }),
  });
  // One finding per binding that did not hold: a violated error is NO-GO, a violated warning
  // WARN, an undetermined binding NEEDS-REVIEW (BLOCKED when its oracle could not be asked). Engine-level notes (unasked atoms, a judge answer
  // that disagrees with its distribution) follow as NEEDS-REVIEW. An empty population is
  // vacuously satisfied and adds nothing. The artifact verdict stays the engine's own.
  for (const constraint of report.constraints) {
    for (const binding of constraint.bindings) {
      // A skip-waived binding carries no finding: the consolidation warning is its whole signal.
      if (binding.status === "satisfied" || binding.waived === true) {
        continue;
      }
      // An undetermined binding whose oracle was never asked because the engine failed (no
      // judge, an over-budget round) is BLOCKED, not a judgment to review.
      const unasked = report.failure !== undefined && bindingBasis(binding).some((line) => line.startsWith("unasked "));
      const verdict: FindingVerdict = binding.status === "violated"
        ? constraint.severity === "error" ? "NO-GO" : "WARN"
        : unasked ? "BLOCKED" : "NEEDS-REVIEW";
      const item = bindingFinding(input.file, input.sections, `module.${constraint.id}`, verdict, binding, report.oracles);
      const reason = unasked ? report.failure?.message ?? "evidence not resolved" : item.reason;
      findings.push(reason === undefined ? item : { ...item, reason });
    }
  }
  // Over-cap evidence skips are warnings, never findings: the document is due for consolidation
  // (definitions belong in one place; the others reference by id) and the verdict does not
  // degrade for the skipped atom. A warning names document, oracle, bytes and cap.
  for (const skip of report.oracleSkips) {
    base.warnings.push(warning(input.file, "semantic.evidence-over-cap",
      `${skip.atom}: ${skip.reason}`));
  }
  // An engine failure that decided nothing (every constraint was decided without the judge)
  // does not turn a PASS into a finding.
  if (report.failure !== undefined && report.verdict !== "PASS") {
    // #317: when the judge was reached but could not answer, the engine's message names the failed
    // request. Append the prerequisite that is actually absent, so the reader is told what to fix
    // rather than which call failed.
    const gap = unavailable === undefined && /judge request/i.test(report.failure.message)
      ? judgePrerequisiteGap(input.root)
      : undefined;
    const message = gap === undefined ? report.failure.message : `${report.failure.message} ${gap}`;
    findings.push(finding(input.file, input.sections[0], unavailable !== undefined && report.failure.message === unavailable
      ? "semantic.prerequisite" : "module.engine", report.failure.verdict, message));
  }
  for (const note of report.findings) {
    findings.push(finding(input.file, input.sections[0], "module.engine", "NEEDS-REVIEW", note));
  }
  return {
    ...base,
    findings,
    semanticCalls: report.requests.length,
    cacheHits: report.oracles.filter((leaf) => leaf.cacheHit).length,
    engine: { modules: composed.sources, hash: report.hash, requests: report.requests.length, text: renderReport(report), report },
    verdict: report.verdict,
  };
}

/** What reference facts may consult about the candidate (`core.ref`, `core.resolves`). */
interface RepositoryView {
  exists: (repoPath: string) => boolean;
  files: readonly string[];
  gitRefs: readonly string[];
  /** Resolves `<rev>:<path>` against the repository's own objects; see `specResolver`. */
  resolveSpec: (spec: string) => "ok" | "revision" | "path";
  /** A cited document's text, for its headings (round 11); see `targetReader`. */
  readTarget: (repoPath: string) => string | undefined;
}

/**
 * `readTarget` for section references: the candidate's text of a repository file, memoised for
 * the run by path, and only for a path the candidate holds (so nothing outside the tree is read).
 */
function targetReader(exists: (repoPath: string) => boolean, read: (repoPath: string) => string | undefined): (repoPath: string) => string | undefined {
  const cache = new Map<string, string | undefined>();
  return (repoPath) => {
    if (!cache.has(repoPath)) {
      cache.set(repoPath, exists(repoPath) ? read(repoPath) : undefined);
    }
    return cache.get(repoPath);
  };
}

/**
 * Resolve a revision-qualified reference (`<rev>:<path>`) against the repository's objects.
 *
 * ⚠ THE TWO COMPONENTS ARE ASKED SEPARATELY, WHICH IS WHY THIS IS NOT ONE `cat-file` CALL. A single
 * `git cat-file -e <spec>` answers "resolvable" and nothing more: an unknown revision and a bad path
 * produce the same failure, so the receipt would say "does not exist" without saying what to fix.
 * Resolving the revision first and the path second makes the failure name its component.
 *
 * ⚠ A PARSE FAILURE IS NOT A RESOLUTION. Only `git` is allowed to call a revision unknown; this
 * function does not decide the grammar (the classifier does, and only for spans that look like a
 * spec), so anything it cannot ask about is reported as the component that did not resolve rather
 * than being silently counted as fine.
 */
function specResolver(root: string): (spec: string) => "ok" | "revision" | "path" {
  const cache = new Map<string, "ok" | "revision" | "path">();
  return (spec) => {
    const hit = cache.get(spec);
    if (hit !== undefined) {
      return hit;
    }
    const colon = spec.indexOf(":");
    const verdict = ((): "ok" | "revision" | "path" => {
      if (colon <= 0) {
        return "revision";
      }
      const revision = spec.slice(0, colon);
      const file = spec.slice(colon + 1);
      // ⚠ `^{tree}`, NOT `^{commit}` AND NOT A BARE `<rev>`. A revision must be able to PREFIX a
      // path, which only a tree-ish can: `git cat-file -e <blob>` succeeds but `<blob>:<path>` is
      // meaningless, so a bare existence test would report "the path is wrong" for a reference that
      // can never have a path at all. `^{tree}` accepts a commit, a tree, or a tag for either, and
      // refuses a blob -- which is exactly the question this branch needs answered.
      if (!gitResolves(root, ["cat-file", "-e", `${revision}^{tree}`])) {
        return "revision";
      }
      return gitResolves(root, ["cat-file", "-e", `${revision}:${file}`]) ? "ok" : "path";
    })();
    cache.set(spec, verdict);
    return verdict;
  };
}

/** Whether a `git` invocation succeeds, with output discarded. Used for object-existence questions. */
function gitResolves(root: string, args: string[]): boolean {
  try {
    execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    return true;
  } catch {
    return false;
  }
}

/** A goal keeps its status as the title suffix: `# <goal> — OPEN|BLOCKED|CLOSED-GREEN (<date>)`. */
export function titleStatus(markdown: string): string | undefined {
  const match = /^# .*?\s[—–-]\s+([A-Z][A-Z-]*[A-Z])\b/m.exec(markdown);
  return match?.[1]?.toLowerCase();
}

function deletedReport(
  file: RepoPath,
  rule: DocumentIncludeRule,
  impactPath: RepoPath[],
  selectorTrace: ArtifactReport["selectorTrace"],
): ArtifactReport {
  // Owner decision 2026-11-27: deleting a configured document is allowed (a retired design, a
  // renamed page). It is reported, not refused: a warning, and the artifact passes.
  return {
    path: file,
    artifactKind: rule.artifact_kind,
    profile: "draft",
    impactPath,
    selectorTrace,
    requiredSections: rule.required_sections,
    sections: [],
    semanticCalls: 0,
    cacheHits: 0,
    warnings: [warning(file, "structure.deleted", "configured document was deleted")],
    findings: [],
    verdict: "PASS",
  };
}

/**
 * A finding for one binding that did not hold. It sits at the binding's section (`S`, else `C`,
 * else the first section an oracle read), or at the document's first section when it names none.
 */
function bindingFinding(file: RepoPath, sections: Section[], ruleId: string, verdict: FindingVerdict, binding: BindingReport, oracles: EngineReport["oracles"]): Finding {
  const read = bindingSections(binding);
  const named = [binding.values.S, binding.values.C].filter((value): value is string =>
    value !== undefined && sections.some((section) => section.id === value));
  const ids = [...new Set([...named, ...read])];
  const anchor = sections.find((section) => section.id === ids[0]) ?? sections[0];
  // The span and reason usually come from the binding's own proof; when a violated require's
  // proof omits the oracle leaf (a certain-false oracle is a structural miss), take them from the
  // report's oracle leaves on the same sections. A confident `fails` carries no `reason` (the
  // answer line does); only an `unknown` label is `below the oracle's threshold`.
  const basis = bindingBasis(binding);
  const proofSpan = bindingSpan(binding);
  const onMissing = oracles.filter((entry) => missingMatchesOracleAtom(binding.missing, entry.atom));
  const onSections = oracles.filter((entry) =>
    (entry.label === "fails" || entry.label === "unknown") && entry.sections.some((section) => ids.includes(section)));
  const oracleCandidates = onMissing.length > 0 ? onMissing : onSections;
  const oracle = proofSpan === undefined ? oracleCandidates.find((entry) => entry.span !== undefined) ?? oracleCandidates[0] : undefined;
  const span = proofSpan ?? oracle?.span;
  // A constraint that names a `line:` variable places its finding at that line (`binding.line`).
  const line = binding.line;
  if (oracle !== undefined && !basis.some((line) => line.startsWith("answered "))) {
    const distribution = oracle.distribution;
    const peak = distribution.length === 0 ? undefined : Math.max(...distribution);
    const where = oracle.sections.join(", ") || "no section";
    basis.push(distribution.length === 0
      ? `answered ${oracle.label} (no distribution; threshold ${String(oracle.threshold)}) over ${where}`
      : `answered ${oracle.label} (p=${String(peak)} ${(peak ?? 0) >= oracle.threshold ? ">=" : "<"} threshold ${String(oracle.threshold)}) over ${where}`);
  }
  const reason = bindingReason(binding) ?? (oracle?.label === "unknown"
    ? (oracle.distribution.length === 0 ? "no distribution from the judge" : "below the oracle's threshold")
    : undefined);
  return {
    ...finding(file, anchor, ruleId, verdict, binding.message),
    status: binding.status,
    ...(line === undefined ? {} : { line }),
    ...(binding.repair === undefined ? {} : { repair: binding.repair }),
    sections: ids,
    ...(span === undefined ? {} : { span }),
    ...(reason === undefined ? {} : { reason }),
    basis,
    proof: renderProof(binding.proof, ""),
  };
}

/**
 * Matches a violated binding's `missing` literals against an oracle leaf atom (`pred(args)`),
 * covering positive `ask` (`pred(args)`), negated (`not pred(args)`), and `choose` label forms
 * (`pred(args, label)` / `not pred(args, label)`).
 */
function missingMatchesOracleAtom(missing: readonly string[], oracleAtom: string): boolean {
  const choosePrefix = oracleAtom.endsWith(")") ? `${oracleAtom.slice(0, -1)}, ` : undefined;
  return missing.some((entry) => {
    const bare = entry.startsWith("not ") ? entry.slice(4) : entry;
    return bare === oracleAtom || (choosePrefix !== undefined && bare.startsWith(choosePrefix) && bare.endsWith(")"));
  });
}

function finding(pathValue: RepoPath, section: Section | undefined, ruleId: string, verdict: FindingVerdict, message: string): Finding {
  return {
    path: pathValue,
    line: section?.startLine ?? 1,
    sectionId: section?.id ?? sectionId("@document"),
    ruleId,
    verdict,
    message,
    evidenceId: section?.contentHash ?? "tombstone",
  };
}

/** Dated or progress prose a current-law module page must not carry (a deterministic pre-check). */
const DATED_PROSE = [/\b20\d\d-\d\d-\d\d\b/, /\bround\s+\d+\b/i, /\bwe tried\b/i, /\bthen changed\b/i];

function warning(pathValue: RepoPath, ruleId: string, message: string): WarningDiagnostic {
  return {
    path: pathValue,
    line: 1,
    sectionId: sectionId("@document"),
    ruleId,
    message,
  };
}

async function optionalCompanion(reader: (path: RepoPath) => Promise<TextBlob>, file: RepoPath): Promise<CompanionMetadata | undefined> {
  try {
    return parseCompanion(await reader(file));
  } catch (error) {
    if (error instanceof UsageError) {
      throw error;
    }
    return undefined;
  }
}

function findDocumentRule(config: DocVerifyConfig, file: RepoPath): DocumentIncludeRule | undefined {
  return documentRuleFor(config.documents, file);
}

/** The first non-empty line under a section's heading. */
function statusLine(section: Section | undefined): string | undefined {
  return section?.content.split("\n").slice(1).map((line) => line.trim()).find((line) => line.length > 0);
}

function sectionBody(section: Section | undefined): string | undefined {
  if (section === undefined) {
    return undefined;
  }
  return section.content.split("\n").slice(1).join("\n").trim().split(/\s+/, 1)[0];
}

/**
 * The worst verdict; a `WARN` finding does not move it.
 *
 * ⚠ AN EMPTY POPULATION IS `BLOCKED`, NOT `PASS` (#38). The old `?? "PASS"` made zero artifacts -- the
 * normal state of a docs-only commit through `check --staged` -- indistinguishable from a real pass:
 * `[].includes(v)` is false for every verdict, so the fallback fired and a hook that was asked to
 * verify nothing reported success. That is the same shape as a suite that skips its arms and reports
 * green. `BLOCKED` already means "could not be evaluated" and already exits 3, so no new verdict is
 * needed: an empty population is a population that could not be evaluated.
 */
export function combineVerdicts(verdicts: Array<Verdict | FindingVerdict>): Verdict {
  if (verdicts.length === 0) {
    return "BLOCKED";
  }
  const precedence: Verdict[] = ["NO-GO", "BLOCKED", "NEEDS-REVIEW", "PASS"];
  return precedence.find((verdict) => verdicts.includes(verdict)) ?? "PASS";
}

function gitRoot(cwd: string): string {
  try {
    return execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd, encoding: "utf8" }).trim();
  } catch {
    throw new UsageError("doc-verify must run inside a Git repository");
  }
}

function modeLabel(mode: SnapshotMode): string {
  switch (mode.kind) {
    case "paths": return `paths:${mode.paths.join(",")}`;
    case "staged": return "staged";
    case "range": return `range:${mode.range}`;
    case "all": return "all";
  }
}

export function mockSupportedBackend(): JudgeBackend {
  return createMockJevJudgeBackend({ choice: "first" });
}
