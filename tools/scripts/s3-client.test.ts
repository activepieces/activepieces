import { describe, expect, it } from 'bun:test'
import { s3Client } from './s3-client'

const CREDENTIALS = { accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' }
const NOW = new Date('2013-05-24T00:00:00Z')
const SCOPE = 'AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request'

function sign({ method, url, headers = {}, body = '' }: { method: string, url: string, headers?: Record<string, string>, body?: string }): Record<string, string> {
    return s3Client.signedHeaders({ method, url: new URL(url), headers, body: Buffer.from(body), credentials: CREDENTIALS, region: 'us-east-1', service: 's3', now: NOW })
}

describe('s3Client.signedHeaders against the AWS Signature Version 4 examples for S3', () => {
    it('signs GET Object with a Range header', () => {
        const headers = sign({ method: 'GET', url: 'https://examplebucket.s3.amazonaws.com/test.txt', headers: { Range: 'bytes=0-9' } })

        expect(headers.authorization).toBe(`AWS4-HMAC-SHA256 Credential=${SCOPE}, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41`)
        expect(headers['x-amz-content-sha256']).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
        expect(headers['x-amz-date']).toBe('20130524T000000Z')
    })

    it('signs PUT Object with a body, a Date header and a key that needs encoding', () => {
        const headers = sign({
            method: 'PUT',
            url: 'https://examplebucket.s3.amazonaws.com/test$file.text',
            headers: { 'Date': 'Fri, 24 May 2013 00:00:00 GMT', 'x-amz-storage-class': 'REDUCED_REDUNDANCY' },
            body: 'Welcome to Amazon S3.',
        })

        expect(headers['x-amz-content-sha256']).toBe('44ce7dd67c959e0d3524ffac1771dfbba87d2b6b4b4e99e42034a8b803f8b072')
        expect(headers.authorization).toBe(`AWS4-HMAC-SHA256 Credential=${SCOPE}, SignedHeaders=date;host;x-amz-content-sha256;x-amz-date;x-amz-storage-class, Signature=98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd`)
    })

    it('signs GET Bucket lifecycle, a query parameter with no value', () => {
        const headers = sign({ method: 'GET', url: 'https://examplebucket.s3.amazonaws.com/?lifecycle' })

        expect(headers.authorization).toBe(`AWS4-HMAC-SHA256 Credential=${SCOPE}, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=fea454ca298b7da1c68078a5d1bdbfbbe0d65c699e0f91ac7a200a0136783543`)
    })

    it('signs GET Bucket (list objects) with sorted query parameters', () => {
        const headers = sign({ method: 'GET', url: 'https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J' })

        expect(headers.authorization).toBe(`AWS4-HMAC-SHA256 Credential=${SCOPE}, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7`)
    })

    it('signs every header it sends, including the conditional and ACL headers, and never sends the secret', () => {
        const headers = sign({
            method: 'PUT',
            url: 'https://fra1.digitaloceanspaces.com/cdn/releases/releases.json',
            headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=300', 'x-amz-acl': 'public-read', 'If-Match': '"abc"' },
            body: '[]\n',
        })

        expect(headers.authorization).toContain('SignedHeaders=cache-control;content-type;host;if-match;x-amz-acl;x-amz-content-sha256;x-amz-date,')
        expect(Object.keys(headers)).not.toContain('host')
        expect(JSON.stringify(headers)).not.toContain(CREDENTIALS.secretAccessKey)
    })
})
