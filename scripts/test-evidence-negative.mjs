/* Deterministic positive/negative controls for the Cell receipt verifier.
   Run: node --experimental-strip-types scripts/test-evidence-negative.mjs */
import assert from "node:assert/strict";
import { createHash, createPrivateKey, createPublicKey, sign } from "node:crypto";
import { evidence } from "../src/lib/evidence.ts";
import {
  cellEnvelopePae,
  EXECUTION_EVIDENCE_SCHEMA,
  EXECUTION_REPORT_PAYLOAD_TYPE,
  verifyExecutionReportReceipt,
} from "./verify-evidence.ts";

const PKCS8_ED25519_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
function deterministicKey(fill) {
  const seed = Buffer.from(Array.from({ length: 32 }, (_, index) => (index + fill) & 0xff));
  const privateKey = createPrivateKey({
    key: Buffer.concat([PKCS8_ED25519_PREFIX, seed]),
    format: "der",
    type: "pkcs8",
  });
  const publicKey = createPublicKey(privateKey);
  return {
    privateKey,
    publicKey,
    publicKeyPem: publicKey.export({ format: "pem", type: "spki" }).toString(),
    spkiSha256: createHash("sha256")
      .update(publicKey.export({ format: "der", type: "spki" }))
      .digest("hex"),
  };
}

const approved = deterministicKey(1);
const other = deterministicKey(129);
const trust = {
  payloadType: EXECUTION_REPORT_PAYLOAD_TYPE,
  keyid: "deterministic-negative-test-key",
  publicKeySpkiSha256: approved.spkiSha256,
};

const publishedReceipt = evidence.cell.receipt;
assert.ok(publishedReceipt, "published Cell receipt metadata is required");
const publishedResult = verifyExecutionReportReceipt(
  JSON.parse(publishedReceipt.envelope),
  publishedReceipt.publicKeyPem,
);
assert.equal(publishedResult.verified, true, publishedResult.errors.join("\n"));

const publishedPayload = JSON.parse(
  Buffer.from(JSON.parse(publishedReceipt.envelope).payload, "base64").toString("utf8"),
);

function signatureFor(payloadBytes, payloadType = EXECUTION_REPORT_PAYLOAD_TYPE, key = approved.privateKey) {
  return sign(null, cellEnvelopePae(payloadBytes, payloadType), key);
}

function signPayload(payload, payloadType = EXECUTION_REPORT_PAYLOAD_TYPE, key = approved.privateKey) {
  const payloadBytes = Buffer.from(JSON.stringify(payload), "utf8");
  return {
    payloadType,
    payload: payloadBytes.toString("base64"),
    signatures: [
      {
        alg: "EdDSA",
        sig: signatureFor(payloadBytes, payloadType, key).toString("base64"),
        keyid: trust.keyid,
      },
    ],
  };
}

function clone(value) {
  return structuredClone(value);
}

const valid = signPayload(publishedPayload);
const validResult = verifyExecutionReportReceipt(valid, approved.publicKeyPem, trust);
assert.equal(validResult.verified, true, validResult.errors.join("\n"));

let cases = 0;
function expectFailure(name, envelope, publicKeyPem = approved.publicKeyPem, policy = trust, pattern) {
  const result = verifyExecutionReportReceipt(envelope, publicKeyPem, policy);
  assert.equal(result.verified, false, `${name}: verifier unexpectedly accepted the input`);
  assert.ok(result.errors.length > 0, `${name}: failure did not include a reason`);
  if (pattern) {
    assert.ok(
      result.errors.some((error) => error.includes(pattern)),
      `${name}: expected ${JSON.stringify(pattern)} in ${JSON.stringify(result.errors)}`,
    );
  }
  cases++;
  console.log(`  ok   rejects ${name}`);
}

// Signature binding and cryptographic verification.
{
  const changed = clone(valid);
  changed.payload = Buffer.from(JSON.stringify({ ...publishedPayload, elapsed_ms: 3 })).toString("base64");
  expectFailure("payload mutation without a matching signature", changed, approved.publicKeyPem, trust, "signature verification failed");
}
{
  const changed = clone(valid);
  const signature = Buffer.from(changed.signatures[0].sig, "base64");
  signature[0] ^= 0xff;
  changed.signatures[0].sig = signature.toString("base64");
  expectFailure("flipped signature bytes", changed, approved.publicKeyPem, trust, "signature verification failed");
}
expectFailure("wrong public key", valid, other.publicKeyPem, trust, "SPKI SHA-256 mismatch");
expectFailure(
  "wrong pinned key fingerprint",
  valid,
  approved.publicKeyPem,
  { ...trust, publicKeySpkiSha256: "0".repeat(64) },
  "SPKI SHA-256 mismatch",
);
expectFailure("invalid PEM", valid, "not a public key", trust, "PEM public key");
expectFailure(
  "multiple PEM public-key blocks",
  valid,
  approved.publicKeyPem.trim() + "\n" + approved.publicKeyPem,
  trust,
  "exactly one PEM public key",
);

// Re-signed schema mutations: signatures are valid under the test key, so a
// schema rejection cannot be confused with a signature rejection.
{
  const payload = clone(publishedPayload);
  payload.exit_code = "0";
  const result = verifyExecutionReportReceipt(signPayload(payload), approved.publicKeyPem, trust);
  assert.equal(result.verified, false);
  assert.ok(result.errors.some((error) => error.includes("exit_code must be a safe integer")));
  assert.ok(!result.errors.some((error) => error.includes("signature verification failed")));
  cases++;
  console.log("  ok   rejects re-signed invalid required-field type");
}
{
  const payload = clone(publishedPayload);
  delete payload.evidence.schema;
  const result = verifyExecutionReportReceipt(signPayload(payload), approved.publicKeyPem, trust);
  assert.equal(result.verified, false);
  assert.ok(result.errors.some((error) => error.includes("evidence.schema")));
  assert.ok(!result.errors.some((error) => error.includes("signature verification failed")));
  cases++;
  console.log("  ok   rejects re-signed missing evidence schema");
}
{
  const payload = clone(publishedPayload);
  payload.elapsed_ms = -1;
  expectFailure("re-signed negative elapsed time", signPayload(payload), approved.publicKeyPem, trust, "elapsed_ms");
}
{
  const payload = clone(publishedPayload);
  payload.warnings = "none";
  expectFailure("re-signed invalid warnings type", signPayload(payload), approved.publicKeyPem, trust, "warnings");
}
{
  const payload = clone(publishedPayload);
  payload.fuel_consumed = -1;
  expectFailure("re-signed negative fuel count", signPayload(payload), approved.publicKeyPem, trust, "fuel_consumed");
}
{
  const payload = clone(publishedPayload);
  payload.fuel_utilization = 2;
  expectFailure("re-signed out-of-range fuel utilization", signPayload(payload), approved.publicKeyPem, trust, "fuel_utilization");
}
{
  const payload = clone(publishedPayload);
  payload.evidence.report_id = "not-a-uuid-hex-id";
  expectFailure("re-signed malformed report ID", signPayload(payload), approved.publicKeyPem, trust, "report_id");
}
{
  const payload = clone(publishedPayload);
  payload.evidence.issued_at = "2026-11-20T09:21:48";
  expectFailure("re-signed timezone-naive issue time", signPayload(payload), approved.publicKeyPem, trust, "timezone-aware");
}
{
  const payload = clone(publishedPayload);
  payload.evidence.issued_at = "2026-02-30T09:21:48+00:00";
  expectFailure("re-signed impossible calendar date", signPayload(payload), approved.publicKeyPem, trust, "timezone-aware");
}
{
  const payload = clone(publishedPayload);
  payload.evidence.schema = "foreign-evidence-schema";
  expectFailure(
    "re-signed wrong evidence schema",
    signPayload(payload),
    approved.publicKeyPem,
    trust,
    EXECUTION_EVIDENCE_SCHEMA,
  );
}
{
  const payload = clone(publishedPayload);
  payload.unexpected_field = true;
  expectFailure("re-signed unexpected payload field", signPayload(payload), approved.publicKeyPem, trust, "unexpected keys");
}
{
  const bytes = Buffer.from("{", "utf8");
  expectFailure(
    "signed invalid JSON payload",
    {
      payloadType: EXECUTION_REPORT_PAYLOAD_TYPE,
      payload: bytes.toString("base64"),
      signatures: [{ alg: "EdDSA", sig: signatureFor(bytes).toString("base64"), keyid: trust.keyid }],
    },
    approved.publicKeyPem,
    trust,
    "decode/schema error",
  );
}

// Envelope and algorithm policy mutations.
{
  const foreignType = "https://example.invalid/foreign-execution-report";
  const result = verifyExecutionReportReceipt(
    signPayload(publishedPayload, foreignType),
    approved.publicKeyPem,
    trust,
  );
  assert.equal(result.verified, false);
  assert.ok(result.errors.some((error) => error.includes("payloadType must be")));
  assert.ok(!result.errors.some((error) => error.includes("signature verification failed")));
  cases++;
  console.log("  ok   rejects re-signed foreign payloadType");
}
{
  const changed = clone(valid);
  changed.signatures[0].keyid = "foreign-key-id";
  expectFailure("wrong keyid", changed, approved.publicKeyPem, trust, "keyid must be");
}
{
  const changed = clone(valid);
  changed.signatures[0].alg = "ES256";
  expectFailure("foreign signature algorithm", changed, approved.publicKeyPem, trust, "alg must be EdDSA");
}
expectFailure("empty signature list", { ...valid, signatures: [] }, approved.publicKeyPem, trust, "exactly one");
expectFailure(
  "multiple signatures",
  { ...valid, signatures: [valid.signatures[0], valid.signatures[0]] },
  approved.publicKeyPem,
  trust,
  "exactly one",
);
{
  const changed = clone(valid);
  changed.signatures[0].sig = "%%%%";
  expectFailure("malformed signature base64", changed, approved.publicKeyPem, trust, "standard padded base64");
}
{
  const changed = clone(valid);
  changed.payload = "%%%%";
  expectFailure("malformed payload base64", changed, approved.publicKeyPem, trust, "standard padded base64");
}
{
  const changed = clone(valid);
  changed.payload += "\n";
  expectFailure("noncanonical base64 whitespace", changed, approved.publicKeyPem, trust, "standard padded base64");
}
{
  const changed = clone(valid);
  changed.signatures[0].sig = Buffer.alloc(63).toString("base64");
  expectFailure("wrong-length signature", changed, approved.publicKeyPem, trust, "exactly 64 bytes");
}
expectFailure("unexpected envelope field", { ...valid, extra: true }, approved.publicKeyPem, trust, "envelope keys");
{
  const changed = clone(valid);
  delete changed.payloadType;
  expectFailure("missing payloadType", changed, approved.publicKeyPem, trust, "envelope keys");
}
expectFailure("unexpected signature field", {
  ...valid,
  signatures: [{ ...valid.signatures[0], extra: true }],
}, approved.publicKeyPem, trust, "signature keys");
expectFailure("non-array signatures", { ...valid, signatures: {} }, approved.publicKeyPem, trust, "exactly one");
expectFailure("null envelope", null, approved.publicKeyPem, trust, "envelope must be an object");

console.log(`\nNEGATIVE TEST PASS — published receipt, deterministic positive control, and ${cases} rejection cases`);
