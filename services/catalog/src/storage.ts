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

export type ImageStorage = {
  put: (key: string, body: Buffer, contentType: string) => Promise<void>;
};

const CORS_MAX_AGE_SECONDS = 86_400;

export class S3Storage implements ImageStorage {
  private readonly client: S3Client;
  private readonly config: StorageConfig;

  constructor(config: StorageConfig) {
    const { endpoint, region, accessKeyId, secretAccessKey } = config;
    this.config = config;
    this.client = new S3Client({
      region,
      credentials: { accessKeyId, secretAccessKey },
      ...(endpoint === null ? {} : { endpoint, forcePathStyle: true }),
    });
  }

  async prepareBucket(): Promise<void> {
    await this.createBucketIfMissing();
    await this.allowOtherSites();
    await this.allowPublicReading();
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.config.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );
  }

  close(): void {
    this.client.destroy();
  }

  private async createBucketIfMissing(): Promise<void> {
    const target = { Bucket: this.config.bucket };
    try {
      await this.client.send(new HeadBucketCommand(target));
    } catch (error) {
      if (!(error instanceof S3ServiceException) || error.$metadata.httpStatusCode !== 404) {
        throw error;
      }
      await this.client.send(new CreateBucketCommand(target));
    }
  }

  private async allowOtherSites(): Promise<void> {
    const rule = {
      AllowedMethods: ["GET", "HEAD"],
      AllowedOrigins: this.config.corsOrigins,
      AllowedHeaders: ["*"],
      ExposeHeaders: ["ETag"],
      MaxAgeSeconds: CORS_MAX_AGE_SECONDS,
    };
    await this.client.send(
      new PutBucketCorsCommand({ Bucket: this.config.bucket, CORSConfiguration: { CORSRules: [rule] } }),
    );
  }

  private async allowPublicReading(): Promise<void> {
    const { bucket } = this.config;
    const statement = {
      Effect: "Allow",
      Principal: "*",
      Action: ["s3:GetObject"],
      Resource: [`arn:aws:s3:::${bucket}/images/*`],
    };
    const policy = JSON.stringify({ Version: "2012-10-17", Statement: [statement] });
    await this.client.send(new PutBucketPolicyCommand({ Bucket: bucket, Policy: policy }));
  }
}
