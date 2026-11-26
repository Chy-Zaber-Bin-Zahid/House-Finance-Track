import { createHash, createHmac } from "node:crypto";

/**
 * A presigned S3 URL (AWS Signature Version 4, query-string form), which is
 * what Cloudflare R2 accepts for an upload straight from the browser.
 *
 * Written out rather than pulled in from `@aws-sdk/s3-request-presigner`: it is
 * one algorithm, about forty lines, checked in `presign.test.ts` against the
 * worked example in AWS's own documentation, and it saves a dependency.
 */

export type PresignInput = {
  method: "GET" | "PUT";
  /** e.g. `<account id>.r2.cloudflarestorage.com` */
  host: string;
  /** The object's path, unencoded: `/<bucket>/<key>`. */
  path: string;
  /** R2 uses `auto`. */
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** How long the URL works for, in seconds. */
  expiresIn: number;
  /**
   * Headers the request must carry exactly, beyond `host`. Signing
   * `content-type` is what stops a URL issued for a PDF being used to upload
   * something declared as HTML.
   */
  headers?: Record<string, string>;
  now?: Date;
  service?: string;
};

/** RFC 3986 encoding, which is stricter than `encodeURIComponent`. */
function encode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

const sha256 = (data: string) => createHash("sha256").update(data, "utf8").digest("hex");
const hmac = (key: string | Buffer, data: string) => createHmac("sha256", key).update(data, "utf8").digest();

export function presignUrl(input: PresignInput): string {
  const service = input.service ?? "s3";
  const amzDate = (input.now ?? new Date()).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const day = amzDate.slice(0, 8);
  const scope = `${day}/${input.region}/${service}/aws4_request`;

  const headers: Record<string, string> = { host: input.host };
  for (const [name, value] of Object.entries(input.headers ?? {})) headers[name.toLowerCase()] = value.trim();
  const headerNames = Object.keys(headers).sort();
  const signedHeaders = headerNames.join(";");

  const query: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${input.accessKeyId}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(input.expiresIn),
    "X-Amz-SignedHeaders": signedHeaders,
  };
  const canonicalQuery = Object.keys(query)
    .sort()
    .map((k) => `${encode(k)}=${encode(query[k])}`)
    .join("&");
  const canonicalPath = input.path.split("/").map(encode).join("/");

  const canonicalRequest = [
    input.method,
    canonicalPath,
    canonicalQuery,
    headerNames.map((name) => `${name}:${headers[name]}\n`).join(""),
    signedHeaders,
    "UNSIGNED-PAYLOAD",
  ].join("\n");

  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(canonicalRequest)].join("\n");
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${input.secretAccessKey}`, day), input.region), service), "aws4_request");
  const signature = createHmac("sha256", signingKey).update(stringToSign, "utf8").digest("hex");

  return `https://${input.host}${canonicalPath}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}
