import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketCorsCommand,
  PutBucketPolicyCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";

import type { StorageConfig } from "./config.ts";

/** Where our copies of pictures live. Anything that speaks S3 will do; RustFS is what we run ourselves. */
export type ImageStorage = {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
};

export class S3Storage implements ImageStorage {
  private readonly client: S3Client;
  private readonly config: StorageConfig;

  constructor(config: StorageConfig) {
    this.config = config;
    this.client = new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      // With an endpoint of our own there is no DNS entry per bucket.
      forcePathStyle: config.endpoint !== undefined,
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    });
  }

  /** Creates the bucket if needed, lets anyone read the pictures, and lets other sites load them into WebGL. */
  async prepareBucket() {
    const { bucket: Bucket, corsOrigins } = this.config;
    try {
      await this.client.send(new HeadBucketCommand({ Bucket }));
    } catch (error) {
      if (!(error instanceof S3ServiceException) || error.$metadata.httpStatusCode !== 404) {
        throw error;
      }
      await this.client.send(new CreateBucketCommand({ Bucket }));
    }
    await this.client.send(
      new PutBucketCorsCommand({
        Bucket,
        CORSConfiguration: {
          CORSRules: [
            {
              AllowedMethods: ["GET", "HEAD"],
              AllowedOrigins: corsOrigins,
              AllowedHeaders: ["*"],
              ExposeHeaders: ["ETag"],
              MaxAgeSeconds: 86_400,
            },
          ],
        },
      }),
    );
    const Policy = JSON.stringify({
      Version: "2012-10-17",
      Statement: [
        { Effect: "Allow", Principal: "*", Action: ["s3:GetObject"], Resource: [`arn:aws:s3:::${Bucket}/images/*`] },
      ],
    });
    await this.client.send(new PutBucketPolicyCommand({ Bucket, Policy }));
  }

  async put(Key: string, Body: Buffer, ContentType: string) {
    // The key holds the picture's fingerprint, so what is behind it never changes.
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.config.bucket,
        Key,
        Body,
        ContentType,
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );
  }

  close() {
    this.client.destroy();
  }
}
