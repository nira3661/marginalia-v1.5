import { createHash, createHmac } from "node:crypto";

/**
 * Minimal zero-dependency S3-compatible client using AWS Signature V4.
 * Works with Backblaze B2, Cloudflare R2, AWS S3, and MinIO.
 */

function sha256Hex(input) {
  return createHash("sha256").update(input).digest("hex");
}

function hmac(key, data) {
  return createHmac("sha256", key).update(data).digest();
}

function encodeS3Path(objectKey) {
  return objectKey
    .split("/")
    .map((segment) =>
      encodeURIComponent(segment).replace(/[!'()*]/g, (c) =>
        `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
      ),
    )
    .join("/");
}

function formatAmzDate(date = new Date()) {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

function getSigningKey(secretKey, dateStamp, region, service = "s3") {
  const kDate = hmac(`AWS4${secretKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  return hmac(kService, "aws4_request");
}

export function getS3Config() {
  const provider = (process.env.STORAGE_PROVIDER || "local").trim().toLowerCase();
  const endpoint = (process.env.S3_ENDPOINT || "").trim().replace(/\/+$/, "");
  const region = (process.env.S3_REGION || "auto").trim();
  const bucket = (process.env.S3_BUCKET || "").trim();
  const accessKeyId = (process.env.S3_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = (process.env.S3_SECRET_ACCESS_KEY || "").trim();
  const publicBaseUrl = (process.env.S3_PUBLIC_BASE_URL || "").trim().replace(/\/+$/, "");

  const enabled =
    provider === "s3" &&
    Boolean(endpoint && bucket && accessKeyId && secretAccessKey && publicBaseUrl);

  return {
    enabled,
    provider: enabled ? "s3" : "local",
    endpoint,
    region,
    bucket,
    accessKeyId,
    secretAccessKey,
    publicBaseUrl,
  };
}

export function isS3Enabled() {
  return getS3Config().enabled;
}

export function buildObjectKey(bucket, storagePath) {
  const cleaned = storagePath.replace(/^\/+/, "");
  return `${bucket}/${cleaned}`;
}

export function buildPublicObjectUrl(bucket, storagePath) {
  const cfg = getS3Config();
  if (!cfg.enabled) {
    return `/uploads/${bucket}/${storagePath.replace(/^\/+/, "")}`;
  }
  return `${cfg.publicBaseUrl}/${encodeS3Path(buildObjectKey(bucket, storagePath))}`;
}

function buildCanonicalUri(endpointUrl, bucketName, objectKey) {
  const basePath = endpointUrl.pathname.replace(/\/+$/, "");
  return `${basePath}/${encodeS3Path(bucketName)}/${encodeS3Path(objectKey)}`;
}

/**
 * Generates a short-lived SigV4 presigned PUT URL so browsers upload directly
 * to Backblaze B2 / Cloudflare R2 without routing audio bytes through Node.
 */
export function createPresignedPutUrl({ bucket, storagePath, contentType, expiresIn = 300 }) {
  const cfg = getS3Config();
  if (!cfg.enabled) {
    throw new Error("S3 storage is not configured");
  }

  const endpointUrl = new URL(cfg.endpoint);
  const host = endpointUrl.host;
  const objectKey = buildObjectKey(bucket, storagePath);
  const canonicalUri = buildCanonicalUri(endpointUrl, cfg.bucket, objectKey);
  const { amzDate, dateStamp } = formatAmzDate();
  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;

  const signedHeaders = contentType ? "content-type;host" : "host";
  const canonicalHeaders = contentType
    ? `content-type:${contentType}\nhost:${host}\n`
    : `host:${host}\n`;

  const queryParams = new URLSearchParams({
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${cfg.accessKeyId}/${credentialScope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(Math.min(Math.max(expiresIn, 60), 3600)),
    "X-Amz-SignedHeaders": signedHeaders,
  });

  const sortedQuery = Array.from(queryParams.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");

  const canonicalRequest = [
    "PUT",
    canonicalUri,
    sortedQuery,
    canonicalHeaders,
    signedHeaders,
    "UNSIGNED-PAYLOAD",
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const signingKey = getSigningKey(cfg.secretAccessKey, dateStamp, cfg.region);
  const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");

  const uploadUrl = `${endpointUrl.origin}${canonicalUri}?${sortedQuery}&X-Amz-Signature=${signature}`;
  const publicUrl = buildPublicObjectUrl(bucket, storagePath);

  return {
    uploadUrl,
    publicUrl,
    objectKey,
    headers: contentType ? { "Content-Type": contentType } : {},
    expiresIn,
  };
}

async function signedS3Request(method, bucket, storagePath) {
  const cfg = getS3Config();
  if (!cfg.enabled) return null;

  const endpointUrl = new URL(cfg.endpoint);
  const host = endpointUrl.host;
  const objectKey = buildObjectKey(bucket, storagePath);
  const canonicalUri = buildCanonicalUri(endpointUrl, cfg.bucket, objectKey);
  const { amzDate, dateStamp } = formatAmzDate();
  const payloadHash = sha256Hex("");
  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;

  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";

  const canonicalRequest = [
    method,
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const signingKey = getSigningKey(cfg.secretAccessKey, dateStamp, cfg.region);
  const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");

  const authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return fetch(`${endpointUrl.origin}${canonicalUri}`, {
    method,
    headers: {
      Host: host,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      Authorization: authorization,
    },
  });
}

export async function headS3Object(bucket, storagePath) {
  const res = await signedS3Request("HEAD", bucket, storagePath);
  if (!res) return null;
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`S3 HEAD failed with status ${res.status}`);
  }
  const contentLength = Number(res.headers.get("content-length") || "0");
  return {
    exists: true,
    size: Number.isFinite(contentLength) ? contentLength : 0,
    contentType: res.headers.get("content-type") || "",
  };
}

export async function deleteS3Object(bucket, storagePath) {
  const res = await signedS3Request("DELETE", bucket, storagePath);
  if (!res) return false;
  if (res.status === 404) return false;
  if (!res.ok && res.status !== 204) {
    throw new Error(`S3 DELETE failed with status ${res.status}`);
  }
  return true;
}
