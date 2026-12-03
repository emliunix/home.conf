import YAML from "yaml";
import { z } from "zod";

import { documentSelectorTrace, resolveDocumentSelector } from "./selection.js";
import { RepoPath, TextBlob, UsageError, repoPath } from "./types.js";

/** One named type a companion may select; it overrides the rule's default `modules`. */
const ruleTypeSchema = z.object({
  modules: z.array(z.string().min(1)).min(1),
}).strict();

const documentIncludeRuleSchema = z.object({
  pattern: z.string().min(1),
  exclude: z.literal(false).optional(),
  artifact_kind: z.string().min(1),
  /**
   * Design-04 verification modules, composed in order (later modules extend earlier ones; a name
   * defined twice is refused). Each is a repository path or an engine library `doc-verify:NAME`.
   */
  modules: z.array(z.string().min(1)).min(1),
  /**
   * Named type rule sets. A companion's `document.type` selects exactly one, replacing the
   * default `modules`; a document with no `type` keeps the default. An unknown type is refused.
   */
  types: z.record(z.string().min(1), ruleTypeSchema).optional(),
  /** Where the document keeps its status for the `meta(D, status, W)` fact: a `## Status` section (default) or its title suffix. */
  status_from: z.enum(["section", "title"]).optional(),
  required_sections: z.array(z.string().min(1)).default([]),
}).strict();

const documentExcludeRuleSchema = z.object({
  pattern: z.string().min(1),
  exclude: z.literal(true),
}).strict();

const documentRuleSchema = z.union([
  documentIncludeRuleSchema,
  documentExcludeRuleSchema,
]);

const configSchema = z.object({
  schema_version: z.literal(1),
  kind: z.literal("document-verification"),
  documents: z.array(documentRuleSchema).min(1),
  invalidation_patterns: z.array(z.string().min(1)).default([]),
  judge: z.object({
    kind: z.literal("jev"),
    model: z.string().min(1),
    client_sha256: z.string().regex(/^[a-f0-9]{64}$/),
    attestation_max_age_seconds: z.number().int().positive(),
  }).strict(),
  /**
   * Per-profile settings (design 04 §Modules and references). `cache: refresh` asks every oracle
   * again and rewrites its cache entry; `reuse` (the default) answers from the cache when it can.
   */
  profiles: z.object({
    draft: z.object({ cache: z.enum(["reuse", "refresh"]).optional() }).strict().optional(),
    promotion: z.object({ cache: z.enum(["reuse", "refresh"]).optional() }).strict().optional(),
  }).strict().optional(),
  policy: z.object({
    kind: z.literal("semantic-boundary"),
    version: z.number().int().positive(),
    max_evidence_bytes: z.number().int().positive(),
    forbidden_literals: z.array(z.string().min(1)).default([]),
  }).strict(),
}).strict();

export type DocVerifyConfig = z.infer<typeof configSchema>;
export type DocumentRule = z.infer<typeof documentRuleSchema>;
export type DocumentIncludeRule = z.infer<typeof documentIncludeRuleSchema>;

export function documentRuleFor(
  rules: readonly DocumentRule[],
  file: RepoPath,
): DocumentIncludeRule | undefined {
  const selected = resolveDocumentSelector(rules, file);
  return selected !== undefined && "artifact_kind" in selected ? selected : undefined;
}

export function documentTraceFor(
  rules: readonly DocumentRule[],
  file: RepoPath,
): ReturnType<typeof documentSelectorTrace> {
  return documentSelectorTrace(rules, file);
}

/** Names the README section (`README.md` §Migrating from v1 rubrics) a v1 consumer follows to move a rule onto modules. */
export const MIGRATION_HINT = "the v1 rubric reader was removed; replace `verification:` with `modules: [...]` " +
  "naming design-04 verification modules (repository paths or engine libraries such as doc-verify:design); " +
  "see \"Migrating from v1 rubrics\" in home.conf's README.md";

export function parseConfig(blob: TextBlob): DocVerifyConfig {
  const value: unknown = YAML.parse(blob.content);
  refuseV1Rules(blob.path, value);
  const parsed = configSchema.safeParse(value);
  if (!parsed.success) {
    throw new UsageError(`invalid ${blob.path}: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

function refuseV1Rules(file: string, value: unknown): void {
  const documents = (value as { documents?: unknown } | null)?.documents;
  if (!Array.isArray(documents)) {
    return;
  }
  const v1 = documents.flatMap((rule: unknown, index) => {
    if (rule === null || typeof rule !== "object" || !("verification" in rule)) {
      return [];
    }
    const pattern = (rule as { pattern?: unknown }).pattern;
    return [`documents[${String(index)}] (pattern ${JSON.stringify(typeof pattern === "string" ? pattern : "?")})`];
  });
  if (v1.length > 0) {
    throw new UsageError(`invalid ${file}: ${v1.join(", ")} ${v1.length === 1 ? "names" : "name"} a v1 \`verification:\` strategy; ${MIGRATION_HINT}`);
  }
}

const documentMetadataSchema = z.object({
  path: z.string().min(1),
  kind: z.string().min(1),
  status: z.string().min(1).optional(),
  /** One of the rule's `types`; absent means the rule's default modules apply. */
  type: z.string().min(1).optional(),
  depends_on: z.array(z.string().min(1)).optional(),
}).loose();

export const companionSchema = z.object({
  schema_version: z.literal(1),
  kind: z.literal("document-contract"),
  document: documentMetadataSchema,
  /**
   * Either the document's verification knobs (`max_oracle_evidence_bytes`) or a v1 strategy
   * block. A v1 block (one with `kind` or `inherits`, or any non-object) is ignored: what
   * verifies a document is its rule's `modules`, and the checker reports a
   * `metadata.legacy-verification` warning so the dead block can be removed.
   */
  verification: z.unknown().optional(),
}).loose();

export interface CompanionMetadata {
  schema_version: 1;
  kind: "document-contract";
  document: {
    path: RepoPath;
    kind: string;
    status?: string;
    type?: string;
    depends_on?: RepoPath[];
  };
  /**
   * The document's oracle evidence cap, replacing every oracle's `max_bytes` for this document
   * (`verification.max_oracle_evidence_bytes`). Over-cap evidence skips the oracle atom with a
   * consolidation warning; the cap is the deliberate response for genuinely dense documents.
   */
  maxOracleEvidenceBytes?: number;
  /** The companion still carries a v1 `verification:` block, which is ignored. */
  legacyVerification: boolean;
}

export function parseCompanion(blob: TextBlob): CompanionMetadata {
  let value: unknown;
  try {
    value = YAML.parse(blob.content);
  } catch {
    throw new UsageError(`invalid ${blob.path}: malformed YAML`);
  }
  const parsed = companionSchema.safeParse(value);
  if (!parsed.success) {
    throw new UsageError(`invalid ${blob.path}: ${z.prettifyError(parsed.error)}`);
  }
  const expectedDocument = blob.path.replace(/\.ya?ml$/i, ".md");
  if (parsed.data.document.path !== expectedDocument) {
    throw new UsageError(`invalid ${blob.path}: document.path must be ${expectedDocument}`);
  }
  const verification = parseVerificationBlock(blob.path, parsed.data.verification);
  const { depends_on: dependsOn } = parsed.data.document;
  return {
    schema_version: parsed.data.schema_version,
    kind: parsed.data.kind,
    legacyVerification: verification.legacy,
    ...(verification.cap === undefined ? {} : { maxOracleEvidenceBytes: verification.cap }),
    document: {
      path: repoPath(parsed.data.document.path),
      kind: parsed.data.document.kind,
      ...(parsed.data.document.status === undefined ? {} : { status: parsed.data.document.status }),
      ...(parsed.data.document.type === undefined ? {} : { type: parsed.data.document.type }),
      ...(dependsOn === undefined ? {} : { depends_on: dependsOn.map(repoPath) }),
    },
  };
}

/**
 * The companion's `verification:` block. A v1 strategy block is any non-object, or an object
 * carrying the v1 keys `kind`/`inherits`; it is ignored with a warning. Otherwise the block is
 * strict: `max_oracle_evidence_bytes` (a positive integer) is the only key, and any other key
 * is a usage error naming the block.
 */
function parseVerificationBlock(file: string, value: unknown): { legacy: boolean; cap?: number } {
  if (value === undefined) {
    return { legacy: false };
  }
  if (value === null || typeof value !== "object" || Array.isArray(value) || "kind" in value || "inherits" in value) {
    return { legacy: true };
  }
  const parsed = z.object({
    /**
     * The document's oracle evidence cap in bytes, replacing every oracle's `max_bytes`. Over-cap
     * evidence is skipped with a consolidation warning, never a hard failure; raise this only for
     * a genuinely dense document -- the first response to the warning is deduplication.
     */
    max_oracle_evidence_bytes: z.number().int().positive().optional(),
  }).strict().safeParse(value);
  if (!parsed.success) {
    throw new UsageError(`invalid ${file}: verification: ${z.prettifyError(parsed.error)}`);
  }
  const cap = parsed.data.max_oracle_evidence_bytes;
  return cap === undefined ? { legacy: false } : { legacy: false, cap };
}
