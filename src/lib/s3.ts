// Real S3 object storage (AWS SDK v3). Used to upload SSL certificate files and
// the Settings "Test S3 connection" button. Works with AWS or S3-compatible
// endpoints (MinIO, etc.) via the optional custom endpoint.
import { S3Client, PutObjectCommand, HeadBucketCommand } from "@aws-sdk/client-s3";
import type { S3Cfg } from "@/lib/config";

function client(cfg: S3Cfg): S3Client {
  return new S3Client({
    region: cfg.region || "us-east-1",
    endpoint: cfg.endpoint || undefined,
    forcePathStyle: Boolean(cfg.endpoint), // needed for most S3-compatible endpoints
    credentials: cfg.accessKey ? { accessKeyId: cfg.accessKey, secretAccessKey: cfg.secretKey } : undefined,
  });
}

export async function s3Test(cfg: S3Cfg): Promise<{ ok: boolean; message: string }> {
  if (!cfg.bucket) return { ok: false, message: "Bucket name is required." };
  try {
    await client(cfg).send(new HeadBucketCommand({ Bucket: cfg.bucket }));
    return { ok: true, message: `Bucket "${cfg.bucket}" reachable in ${cfg.region}.` };
  } catch (e) {
    return { ok: false, message: s3Err(e) };
  }
}

export async function s3Put(
  cfg: S3Cfg,
  key: string,
  body: Buffer,
  contentType: string,
): Promise<{ ok: boolean; message: string; key?: string }> {
  if (!cfg.bucket) return { ok: false, message: "S3 bucket is not configured." };
  try {
    await client(cfg).send(new PutObjectCommand({
      Bucket: cfg.bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      ...(cfg.kms ? { ServerSideEncryption: "aws:kms", SSEKMSKeyId: cfg.kms } : {}),
    }));
    return { ok: true, message: "Uploaded.", key };
  } catch (e) {
    return { ok: false, message: s3Err(e) };
  }
}

function s3Err(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|getaddrinfo/i.test(m)) return `Cannot reach S3 endpoint: ${m}`;
  if (/403|AccessDenied|Forbidden/i.test(m)) return "Access denied — check access key / secret / bucket policy.";
  if (/404|NoSuchBucket|NotFound/i.test(m)) return "Bucket not found.";
  if (/credentials|InvalidAccessKeyId|SignatureDoesNotMatch/i.test(m)) return "Invalid S3 credentials.";
  return m;
}
