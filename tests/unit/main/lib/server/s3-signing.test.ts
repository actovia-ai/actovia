import { PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { createS3ClientFromSettings } from '@main/lib/server/utils/validation'
import { expect, test } from 'vitest'

test.each([
  {
    region: 'us-west-2',
    host: 'files.s3.us-west-2.amazonaws.com',
    path: '/uploads/demo.pdf'
  },
  {
    region: 'auto',
    endpoint: 'https://account.r2.cloudflarestorage.com',
    host: 'files.account.r2.cloudflarestorage.com',
    path: '/uploads/demo.pdf'
  },
  {
    region: 'cn-hangzhou',
    endpoint: 'https://s3.oss-cn-hangzhou.aliyuncs.com',
    host: 'files.s3.oss-cn-hangzhou.aliyuncs.com',
    path: '/uploads/demo.pdf'
  },
  {
    region: 'us-east-1',
    endpoint: 'http://localhost:9000',
    forcePathStyle: true,
    host: 'localhost:9000',
    path: '/files/uploads/demo.pdf'
  }
])(
  'signs private objects through $host',
  async ({ host, path, ...settings }) => {
    const client = createS3ClientFromSettings({
      s3: {
        ...settings,
        bucket: 'files',
        accessKeyId: 'fake-id',
        secretAccessKey: 'fake-secret'
      }
    } as never)
    try {
      for (const Command of [PutObjectCommand, GetObjectCommand]) {
        const url = new URL(
          await getSignedUrl(
            client,
            new Command({ Bucket: 'files', Key: 'uploads/demo.pdf' }),
            { expiresIn: 60 }
          )
        )
        expect(url.host).toBe(host)
        expect(url.pathname).toBe(path)
        expect(url.searchParams.get('X-Amz-Credential')).toContain(
          `/${settings.region}/s3/aws4_request`
        )
        expect(url.searchParams.get('X-Amz-Signature')).toBeTruthy()
      }
    } finally {
      client.destroy()
    }
  }
)
