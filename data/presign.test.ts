import { describe, expect, it } from "vitest";
import { presignUrl } from "./presign";

describe("presigned URLs", () => {
  it("reproduces the worked example in AWS's Signature Version 4 documentation", () => {
    /* docs.aws.amazon.com/AmazonS3/latest/API/sigv4-query-string-auth.html */
    const url = presignUrl({
      method: "GET",
      host: "examplebucket.s3.amazonaws.com",
      path: "/test.txt",
      region: "us-east-1",
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
      secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      expiresIn: 86400,
      now: new Date("2013-05-24T00:00:00Z"),
    });
    expect(url).toBe(
      "https://examplebucket.s3.amazonaws.com/test.txt" +
        "?X-Amz-Algorithm=AWS4-HMAC-SHA256" +
        "&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request" +
        "&X-Amz-Date=20130524T000000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host" +
        "&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404",
    );
  });

  it("signs an R2 upload the same way AWS's own SignatureV4 does, content type included", () => {
    /* The expected signature was produced by @smithy/signature-v4 — the signer
     * inside @aws-sdk/client-s3 — for exactly these inputs. */
    const url = presignUrl({
      method: "PUT",
      host: "0123abcd.r2.cloudflarestorage.com",
      path: "/house-files/tenants/7/document/5f0c2a1e-1111-4a2b-9c3d-abcdefabcdef",
      region: "auto",
      accessKeyId: "AKIDEXAMPLEFORR2TEST",
      secretAccessKey: "r2-secret-for-a-local-comparison-only",
      expiresIn: 300,
      now: new Date("2026-11-26T10:20:30Z"),
      headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
    });
    expect(url).toContain("X-Amz-SignedHeaders=content-type%3Bhost");
    expect(url).toMatch(/X-Amz-Signature=bd21226a4fdc642862c00b106b493159aa57bf4a010fc3ef0128399005fefdab$/);
  });

  it("encodes the path a segment at a time, keeping the slashes", () => {
    const url = presignUrl({
      method: "PUT",
      host: "h",
      path: "/bucket/a b/c",
      region: "auto",
      accessKeyId: "k",
      secretAccessKey: "s",
      expiresIn: 60,
      now: new Date("2026-01-01T00:00:00Z"),
    });
    expect(url.startsWith("https://h/bucket/a%20b/c?")).toBe(true);
  });
});
