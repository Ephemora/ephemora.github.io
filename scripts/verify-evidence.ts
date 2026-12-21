/* Evidence gate: reproducible from this repository alone.

   Run: npm run verify:evidence
   Exit 0 means:
   - every public artifact is a repository-relative, SHA-256-pinned snapshot or
     an HTTPS remote artifact whose fetched bytes match the pin;
   - every facts[].proof is an exact substring of verified bytes;
   - the published Cell execution-report receipt has a valid Ed25519 signature
     over Cell 1.1.0's custom signed-envelope framing, the expected key ID and
     SPKI fingerprint, and a decoded payload matching the shipped schema.
     The framing is not standard DSSE PAE framing.

   Private status labels intentionally have no hash and prove no public bytes.
   Repository snapshots are not re-fetched: their immutable public origin URL is
   display/provenance metadata, so local verification does not depend on a
   sibling checkout or on network availability for text sources.
*/
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve, sep, win32 } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import {
  evidence,
  type EvidenceFact,
  type EvidenceRecord,
  type EvidenceSource,
} from "../src/lib/evidence.ts";
import { productById, productTruth, type ProductId, type ProductTruth } from "../src/lib/products.ts";

const REPO_ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const MAX_REMOTE_BYTES = 10 * 1024 * 1024;
const SHA256_RE = /^[a-f0-9]{64}$/;

export const EXECUTION_REPORT_PAYLOAD_TYPE =
  "https://ephemora.dev/execution-report.v1";
export const EXECUTION_EVIDENCE_SCHEMA = "ephemora-execution-evidence.v1";
export const CELL_RECEIPT_KEY_ID = "ephemora-host-2026-11-20";
export const CELL_RECEIPT_SPKI_SHA256 =
  "ef7c0e2e2885fcbf59c8a0b7b957192a7cf1ee614525627ba2ec4c860854db98";

export interface ReceiptVerificationResult {
  verified: boolean;
  errors: string[];
  payload?: Record<string, unknown>;
  payloadBytes?: Buffer;
  payloadSha256?: string;
  publicKeySpkiSha256?: string;
}

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: JsonObject, expected: readonly string[], where: string): string[] {
  const actual = Object.keys(value).sort();
  const wanted = [...expected].sort();
  return actual.length === wanted.length && actual.every((key, i) => key === wanted[i])
    ? []
    : [`${where} keys must be exactly ${wanted.join(", ")}; got ${actual.join(", ")}`];
}

function hasOnlyKeys(value: JsonObject, allowed: readonly string[], where: string): string[] {
  const unexpected = Object.keys(value).filter((key) => !allowed.includes(key)).sort();
  return unexpected.length === 0
    ? []
    : [`${where} contains unexpected keys: ${unexpected.join(", ")}`];
}

function decodeStrictBase64(value: unknown, where: string): Buffer | undefined {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${where} must be a nonempty base64 string`);
  }
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error(`${where} is not standard padded base64`);
  }
  const bytes = Buffer.from(value, "base64");
  if (bytes.toString("base64") !== value) {
    throw new Error(`${where} is not canonical standard padded base64`);
  }
  return bytes;
}

function littleEndianUint32(value: number): Buffer {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value);
  return bytes;
}

/** Cell 1.1.0 execution_report.py signed-envelope framing; not standard DSSE PAE. */
export function cellEnvelopePae(payload: Buffer, payloadType: string): Buffer {
  const type = Buffer.from(payloadType, "utf8");
  return Buffer.concat([
    Buffer.from("DSSEv1", "ascii"),
    littleEndianUint32(type.length),
    type,
    littleEndianUint32(payload.length),
    payload,
  ]);
}

function isNonnegativeSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isNonnegativeFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isAwareIsoTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-](\d{2}):(\d{2}))$/.exec(value);
  if (!match || !Number.isFinite(Date.parse(value))) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const offsetHour = match[7] === undefined ? 0 : Number(match[7]);
  const offsetMinute = match[8] === undefined ? 0 : Number(match[8]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return (
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth[month - 1] &&
    hour <= 23 &&
    minute <= 59 &&
    second <= 59 &&
    offsetHour <= 23 &&
    offsetMinute <= 59
  );
}

function validateExecutionPayload(payload: unknown): string[] {
  if (!isObject(payload)) return ["receipt payload must decode to a JSON object"];
  const errors: string[] = [];
  const required = [
    "status",
    "exit_code",
    "elapsed_ms",
    "fuel_consumed",
    "fuel_budget",
    "fuel_utilization",
    "memory_mb",
    "stdout_bytes",
    "stderr_bytes",
    "warnings",
    "security_baseline",
    "evidence",
  ];
  const allowed = [
    ...required,
    "back_link",
    "exit_status_fidelity",
    "unqualified_runtime_allowed",
  ];
  errors.push(
    ...hasOnlyKeys(payload, allowed, "receipt payload"),
  );
  for (const key of required) {
    if (!Object.hasOwn(payload, key)) errors.push(`receipt payload is missing ${key}`);
  }

  if (typeof payload.status !== "string" || payload.status.length === 0) {
    errors.push("payload.status must be a nonempty string");
  }
  if (typeof payload.exit_code !== "number" || !Number.isSafeInteger(payload.exit_code)) {
    errors.push("payload.exit_code must be a safe integer");
  }
  if (!isNonnegativeFiniteNumber(payload.elapsed_ms)) {
    errors.push("payload.elapsed_ms must be a nonnegative finite number");
  }
  for (const key of ["fuel_consumed", "fuel_budget", "stdout_bytes", "stderr_bytes"] as const) {
    const value = payload[key];
    if (value !== null && !isNonnegativeSafeInteger(value)) {
      errors.push(`payload.${key} must be null or a nonnegative safe integer`);
    }
  }
  if (
    payload.fuel_utilization !== null &&
    (typeof payload.fuel_utilization !== "number" ||
      !Number.isFinite(payload.fuel_utilization) ||
      payload.fuel_utilization < 0 ||
      payload.fuel_utilization > 1)
  ) {
    errors.push("payload.fuel_utilization must be null or a number in [0, 1]");
  }
  if (payload.memory_mb !== null && !isNonnegativeFiniteNumber(payload.memory_mb)) {
    errors.push("payload.memory_mb must be null or a nonnegative finite number");
  }
  if (
    !Array.isArray(payload.warnings) ||
    payload.warnings.some((warning) => typeof warning !== "string")
  ) {
    errors.push("payload.warnings must be an array of strings");
  }
  if (!isObject(payload.security_baseline)) {
    errors.push("payload.security_baseline must be an object");
  }

  const binding = payload.evidence;
  if (!isObject(binding)) {
    errors.push("payload.evidence must be an object");
  } else {
    errors.push(
      ...hasOnlyKeys(binding, ["schema", "report_id", "issued_at", "tool"], "payload.evidence"),
    );
    for (const key of ["schema", "report_id", "issued_at"]) {
      if (!Object.hasOwn(binding, key)) errors.push(`payload.evidence is missing ${key}`);
    }
    if (binding.schema !== EXECUTION_EVIDENCE_SCHEMA) {
      errors.push(`payload.evidence.schema must be ${EXECUTION_EVIDENCE_SCHEMA}`);
    }
    if (
      typeof binding.report_id !== "string" ||
      !/^[a-f0-9]{32}$/.test(binding.report_id)
    ) {
      errors.push("payload.evidence.report_id must be 32 lowercase hexadecimal characters");
    }
    const issuedAt = binding.issued_at;
    if (!isAwareIsoTimestamp(issuedAt)) {
      errors.push("payload.evidence.issued_at must be a timezone-aware ISO timestamp");
    }
    if (Object.hasOwn(binding, "tool") && (typeof binding.tool !== "string" || binding.tool.length === 0)) {
      errors.push("payload.evidence.tool, when present, must be a nonempty string");
    }
  }

  if (
    Object.hasOwn(payload, "back_link") &&
    (!isObject(payload.back_link) || payload.back_link === null)
  ) {
    errors.push("payload.back_link, when present, must be an object");
  }
  if (
    Object.hasOwn(payload, "exit_status_fidelity") &&
    !["exact", "non_zero_only", "none"].includes(payload.exit_status_fidelity as string)
  ) {
    errors.push("payload.exit_status_fidelity must be exact, non_zero_only, or none");
  }
  if (
    Object.hasOwn(payload, "unqualified_runtime_allowed") &&
    typeof payload.unqualified_runtime_allowed !== "boolean"
  ) {
    errors.push("payload.unqualified_runtime_allowed, when present, must be boolean");
  }
  return errors;
}

export interface ReceiptTrustPolicy {
  payloadType: string;
  keyid: string;
  publicKeySpkiSha256: string;
}

const PUBLISHED_RECEIPT_TRUST: ReceiptTrustPolicy = {
  payloadType: EXECUTION_REPORT_PAYLOAD_TYPE,
  keyid: CELL_RECEIPT_KEY_ID,
  publicKeySpkiSha256: CELL_RECEIPT_SPKI_SHA256,
};

/**
 * Fail-closed verifier for a Cell execution-report sample. The shipped public
 * sample's trust policy is the default; tests may pin a deterministic key so
 * payload/schema failures are isolated from signature failures.
 */
export function verifyExecutionReportReceipt(
  envelope: unknown,
  publicKeyPem: unknown,
  trustPolicy: Partial<ReceiptTrustPolicy> = {},
): ReceiptVerificationResult {
  const trust: ReceiptTrustPolicy = { ...PUBLISHED_RECEIPT_TRUST, ...trustPolicy };
  const errors: string[] = [];
  if (!isObject(envelope)) {
    return { verified: false, errors: ["receipt envelope must be an object"] };
  }
  errors.push(...hasExactKeys(envelope, ["payloadType", "payload", "signatures"], "receipt envelope"));
  if (envelope.payloadType !== trust.payloadType) {
    errors.push(`receipt payloadType must be ${trust.payloadType}`);
  }
  if (!Array.isArray(envelope.signatures) || envelope.signatures.length !== 1) {
    errors.push("receipt signatures must contain exactly one signature for this published sample");
  }

  let payloadBytes: Buffer | undefined;
  let payload: Record<string, unknown> | undefined;
  let signature: Buffer | undefined;
  try {
    payloadBytes = decodeStrictBase64(envelope.payload, "receipt payload");
    const json = new TextDecoder("utf-8", { fatal: true }).decode(payloadBytes);
    const decoded: unknown = JSON.parse(json);
    if (!isObject(decoded)) throw new Error("receipt payload must decode to a JSON object");
    payload = decoded;
    errors.push(...validateExecutionPayload(decoded));
  } catch (error) {
    errors.push(`receipt payload decode/schema error: ${(error as Error).message}`);
  }

  if (Array.isArray(envelope.signatures) && envelope.signatures.length === 1) {
    const item: unknown = envelope.signatures[0];
    if (!isObject(item)) {
      errors.push("receipt signature must be an object");
    } else {
      errors.push(...hasExactKeys(item, ["alg", "sig", "keyid"], "receipt signature"));
      if (item.alg !== "EdDSA") errors.push("receipt signature alg must be EdDSA");
      if (item.keyid !== trust.keyid) {
        errors.push(`receipt signature keyid must be ${trust.keyid}`);
      }
      try {
        signature = decodeStrictBase64(item.sig, "receipt signature.sig");
        if (signature.length !== 64) errors.push("Ed25519 signature must be exactly 64 bytes");
      } catch (error) {
        errors.push(`receipt signature decode error: ${(error as Error).message}`);
      }
    }
  }

  let actualSpkiSha256: string | undefined;
  if (typeof publicKeyPem !== "string") {
    errors.push("publicKeyPem must be a PEM public key");
  } else {
    const pem = publicKeyPem.trim();
    const isSinglePublicPem =
      /^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+-----END PUBLIC KEY-----$/.test(pem) &&
      (pem.match(/-----BEGIN PUBLIC KEY-----/g) ?? []).length === 1 &&
      (pem.match(/-----END PUBLIC KEY-----/g) ?? []).length === 1;
    if (!isSinglePublicPem) {
      errors.push("publicKeyPem must be exactly one PEM public key");
    } else {
      try {
        const key = createPublicKey(pem);
        if (key.asymmetricKeyType !== "ed25519") {
          errors.push(`public key must be Ed25519, got ${key.asymmetricKeyType}`);
        } else {
          actualSpkiSha256 = createHash("sha256").update(key.export({ type: "spki", format: "der" })).digest("hex");
          if (actualSpkiSha256 !== trust.publicKeySpkiSha256) {
            errors.push(`public key SPKI SHA-256 mismatch: got ${actualSpkiSha256}`);
          }
          if (payloadBytes && signature && typeof envelope.payloadType === "string") {
            try {
              const pae = cellEnvelopePae(payloadBytes, envelope.payloadType);
              if (!verify(null, pae, key, signature)) {
                errors.push("Ed25519 signature verification failed");
              }
            } catch (error) {
              errors.push(`Ed25519 verification error: ${(error as Error).message}`);
            }
          }
        }
      } catch (error) {
        errors.push(`public key parse error: ${(error as Error).message}`);
      }
    }
  }

  return {
    verified: errors.length === 0,
    errors,
    ...(payload ? { payload } : {}),
    ...(payloadBytes ? { payloadBytes } : {}),
    ...(payloadBytes
      ? { payloadSha256: createHash("sha256").update(payloadBytes).digest("hex") }
      : {}),
    ...(actualSpkiSha256 ? { publicKeySpkiSha256: actualSpkiSha256 } : {}),
  };
}

function insideRepo(path: string): boolean {
  const rel = relative(REPO_ROOT, path);
  return rel === "" || (!isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${sep}`));
}

function isEvidencePath(path: string): boolean {
  return path.startsWith("public/evidence/") || path.startsWith("evidence/");
}

/** Resolve only normalized repository-relative evidence artifacts; reject symlink escapes. */
export function readEvidenceArtifact(input: string): { path: string; bytes: Buffer } {
  if (
    typeof input !== "string" ||
    input.length === 0 ||
    input.includes("\0") ||
    isAbsolute(input) ||
    win32.isAbsolute(input)
  ) {
    throw new Error("evidence path must be repository-relative, never an absolute host path");
  }
  const segments = input.split(/[\\/]/);
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    throw new Error(`evidence path is not normalized: ${input}`);
  }
  const resolved = resolve(REPO_ROOT, input);
  if (!insideRepo(resolved) || !isEvidencePath(input)) {
    throw new Error(`evidence path escapes the allowed evidence directories: ${input}`);
  }
  const real = realpathSync(resolved);
  if (!insideRepo(real) || !isEvidencePath(relative(REPO_ROOT, real).split(sep).join("/"))) {
    throw new Error(`evidence path escapes the repository through a symlink: ${input}`);
  }
  if (!statSync(real).isFile()) throw new Error(`evidence artifact is not a file: ${input}`);
  return { path: input, bytes: readFileSync(real) };
}

function assertPublicUrl(url: string, allowRepositoryUrl: boolean): void {
  if (allowRepositoryUrl && url.startsWith("/evidence/") && !url.includes("..")) return;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`invalid public evidence URL: ${url}`);
  }
  if (parsed.protocol !== "https:") throw new Error(`public evidence URL must use HTTPS: ${url}`);
}

function assertNoHostPaths(value: string, where: string): void {
  if (/\/Users\/|\/home\//.test(value) || /(?:^|[\s"'(=])[A-Za-z]:[\\/]/.test(value)) {
    throw new Error(`${where} exposes an absolute host path: ${value}`);
  }
}

function validateSourceMetadata(source: EvidenceSource): void {
  for (const key of ["label", "path", "url", "repo", "note"] as const) {
    const value = source[key];
    if (typeof value === "string") assertNoHostPaths(value, `source.${key}`);
  }
  if (!["public", "private-status"].includes(source.visibility)) {
    throw new Error("source.visibility must be public or private-status");
  }
  if (source.visibility === "private-status") {
    if (!source.label || source.path || source.url || source.sha256) {
      throw new Error("private-status sources must have a label only, with no path, URL, or hash");
    }
    return;
  }
  if (!source.path && !source.url) throw new Error("public source requires a path or URL");
  if (source.path) {
    if (!source.label) throw new Error(`repository artifact requires a display label: ${source.path}`);
    if (!source.url) throw new Error(`repository artifact requires a public origin URL: ${source.path}`);
    assertPublicUrl(source.url, true);
  } else if (source.label) {
    throw new Error("remote-only artifacts use their URL for display and must not hide it behind a label");
  }
  if (source.url) assertPublicUrl(source.url, Boolean(source.path));
  if (!source.sha256 || !SHA256_RE.test(source.sha256)) {
    throw new Error("public source requires a lowercase SHA-256 pin");
  }
}

async function fetchRemote(url: string): Promise<Buffer> {
  assertPublicUrl(url, false);
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, {
        redirect: "follow",
        signal: AbortSignal.timeout(20_000),
        headers: { "user-agent": "ephemora-evidence-gate/1" },
      });
      assertPublicUrl(response.url, false);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > MAX_REMOTE_BYTES) {
        throw new Error(`remote artifact exceeds ${MAX_REMOTE_BYTES} bytes`);
      }
      return bytes;
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((done) => setTimeout(done, attempt * 250));
    }
  }
  throw new Error("unreachable remote fetch retry loop");
}

function checkFact(record: EvidenceRecord, fact: EvidenceFact, corpus: string): string[] {
  const errors: string[] = [];
  for (const key of ["label", "value", "condition", "proof"] as const) {
    if (typeof fact[key] === "string") assertNoHostPaths(fact[key]!, `fact.${key}`);
  }
  if (fact.proof && !corpus.includes(fact.proof)) {
    errors.push(`proof not in any verified source: ${JSON.stringify(fact.proof)}`);
  }
  if (!record.headline.trim()) errors.push("evidence headline must not be empty");
  assertNoHostPaths(record.headline, "evidence headline");
  return errors;
}

function checkApprovedTruthAlignment(record: EvidenceRecord, product: ProductTruth): string[] {
  const errors: string[] = [];
  const statusFacts = record.facts.filter((fact) => fact.label === "Status");
  if (statusFacts.some((fact) => fact.value !== product.status)) {
    errors.push(`evidence status differs from approved product status: ${product.status}`);
  }
  const licenseFacts = record.facts.filter((fact) => fact.label === "License");
  const licenseId = product.licenseId;
  if (licenseId && licenseFacts.some((fact) => !fact.value.includes(licenseId))) {
    errors.push(`evidence license differs from approved license: ${licenseId}`);
  }
  if (!product.licenseId && licenseFacts.some((fact) => !fact.value.toLowerCase().includes("proprietary"))) {
    errors.push("evidence license for an unreleased proprietary product must say proprietary");
  }
  if (
    product.id === "proofgate" &&
    !record.headline.toLowerCase().includes("independent verification before payment")
  ) {
    errors.push("ProofGate evidence must lead with independent verification before payment");
  }
  return errors;
}

export async function runEvidenceGate(): Promise<number> {
  const failures: string[] = [];
  const ok = (message: string) => console.log(`  ok   ${message}`);
  const bad = (message: string) => {
    failures.push(message);
    console.log(`  FAIL ${message}`);
  };
  // Every approved product may hold a status record, including the ones kept out of publicProductIds.
  const approvedIds = new Set(productTruth.map((product) => product.id));

  for (const [id, record] of Object.entries(evidence)) {
    console.log(`[${id}] ${record.kind} — ${record.headline}`);
    if (record.productId !== id || !approvedIds.has(id)) {
      bad(`evidence product ID does not match an approved product: ${id}`);
    }
    const approvedProduct = productById[id as ProductId];
    if (approvedProduct) {
      for (const error of checkApprovedTruthAlignment(record, approvedProduct)) bad(error);
    }
    const sources = [record.source, ...(record.sources ?? [])];
    let corpus = "";
    const artifactBytes = new Map<string, Buffer>();

    for (const source of sources) {
      let bytes: Buffer | undefined;
      let display: string;
      try {
        validateSourceMetadata(source);
        if (source.visibility === "private-status") {
          ok(`status-only label (no public bytes claimed): ${source.label}`);
          continue;
        }
        if (source.path) {
          const artifact = readEvidenceArtifact(source.path);
          bytes = artifact.bytes;
          artifactBytes.set(artifact.path, bytes);
          display = source.path;
        } else if (source.url) {
          bytes = await fetchRemote(source.url);
          display = `remote ${source.url}`;
        } else {
          throw new Error("public source has no verifiable artifact");
        }
        const actual = createHash("sha256").update(bytes).digest("hex");
        if (actual !== source.sha256) {
          bad(`sha256 mismatch ${display}: got ${actual}, want ${source.sha256}`);
          continue;
        }
        ok(`sha256 ${display} (${bytes.length} bytes)`);
        corpus += bytes.toString("utf8") + "\n";
      } catch (error) {
        bad(`${source.path ?? source.url ?? source.label ?? "source"}: ${(error as Error).message}`);
      }
    }

    if (record.receipt) {
      try {
        const receipt = record.receipt;
        if (receipt.keyid !== CELL_RECEIPT_KEY_ID) {
          bad("receipt metadata keyid does not match the approved keyid");
        }
        const result = verifyExecutionReportReceipt(JSON.parse(receipt.envelope), receipt.publicKeyPem);
        if (!result.verified) {
          for (const error of result.errors) bad(`receipt: ${error}`);
        } else {
          ok("Ed25519 signature, payload type, keyid, SPKI fingerprint, and payload schema verify");
        }
        if (result.payloadSha256 !== receipt.payloadSha256) {
          bad(`receipt decoded-payload sha256 mismatch: got ${result.payloadSha256}, want ${receipt.payloadSha256}`);
        }
        if (result.publicKeySpkiSha256 !== receipt.publicKeySpkiSha256) {
          bad(`receipt SPKI sha256 mismatch: got ${result.publicKeySpkiSha256}, want ${receipt.publicKeySpkiSha256}`);
        }
        if (result.verified && result.payload) {
          corpus += JSON.stringify(result.payload) + "\n";
        }

        const receiptBytes = artifactBytes.get("public/evidence/cell/cell-receipt.json");
        if (!receiptBytes) {
          bad("published receipt artifact was not successfully verified");
        } else if (!isDeepStrictEqual(JSON.parse(receiptBytes.toString("utf8")), JSON.parse(receipt.envelope))) {
          bad("inline receipt differs from the published receipt artifact");
        }
        const keyBytes = artifactBytes.get("public/evidence/cell/cell-receipt.pub");
        if (!keyBytes) {
          bad("published receipt key artifact was not successfully verified");
        } else if (keyBytes.toString("utf8").trim() !== receipt.publicKeyPem.trim()) {
          bad("inline public key differs from the published key artifact");
        }
      } catch (error) {
        bad(`receipt verification/metadata error: ${(error as Error).message}`);
      }
    }

    for (const fact of record.facts) {
      try {
        for (const error of checkFact(record, fact, corpus)) bad(error);
      } catch (error) {
        bad(`evidence metadata error: ${(error as Error).message}`);
      }
    }
  }

  console.log(
    failures.length === 0
      ? "\nEVIDENCE GATE PASS — public bytes, receipt signature, and proof substrings verified"
      : `\nEVIDENCE GATE FAIL (${failures.length} failures)`,
  );
  return failures.length === 0 ? 0 : 1;
}

const invokedScript = process.argv[1] ? resolve(process.argv[1]) : "";
if (invokedScript === fileURLToPath(import.meta.url)) {
  process.exitCode = await runEvidenceGate();
}
