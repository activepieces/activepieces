import { createHash, createHmac } from 'crypto'

function signedHeaders({ method, url, headers, body, credentials, region, service, now }: SignParams): Record<string, string> {
    const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
    const date = amzDate.slice(0, 8)
    const payloadHash = sha256Hex({ data: body })
    const allHeaders: Record<string, string> = {
        ...Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), normalizeHeaderValue({ value })])),
        'host': url.host,
        'x-amz-date': amzDate,
        'x-amz-content-sha256': payloadHash,
    }
    const names = Object.keys(allHeaders).sort()
    const signedHeaderNames = names.join(';')
    const canonicalRequest = [
        method,
        canonicalUri({ path: url.pathname }),
        canonicalQuery({ params: url.searchParams }),
        names.map((name) => `${name}:${allHeaders[name]}\n`).join(''),
        signedHeaderNames,
        payloadHash,
    ].join('\n')
    const scope = `${date}/${region}/${service}/aws4_request`
    const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex({ data: canonicalRequest })].join('\n')
    const signingKey = [date, region, service, 'aws4_request'].reduce<Buffer>(
        (key, part) => hmac({ key, data: part }),
        Buffer.from(`AWS4${credentials.secretAccessKey}`),
    )
    const signature = hmac({ key: signingKey, data: stringToSign }).toString('hex')
    const { host: _host, ...sent } = allHeaders
    return {
        ...sent,
        authorization: `AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, SignedHeaders=${signedHeaderNames}, Signature=${signature}`,
    }
}

function create({ endpoint, bucket, credentials, region, timeoutMs = 60_000 }: CreateParams): S3Client {
    const base = /^[a-z]+:\/\//.test(endpoint) ? new URL(endpoint) : new URL(`https://${endpoint}`)
    return {
        async request({ method, key, body = Buffer.alloc(0), headers = {} }: S3Request): Promise<S3Response> {
            const url = new URL(`${base.protocol}//${base.host}/${bucket}/${key}`)
            const response = await fetch(url, {
                method,
                headers: signedHeaders({ method, url, headers: { 'accept-encoding': 'identity', ...headers }, body, credentials, region, service: 's3', now: new Date() }),
                body: method === 'GET' || method === 'HEAD' ? undefined : Uint8Array.from(body),
                signal: AbortSignal.timeout(timeoutMs),
            })
            return { status: response.status, headers: response.headers, body: Buffer.from(await response.arrayBuffer()) }
        },
    }
}

function canonicalUri({ path }: { path: string }): string {
    return path.split('/').map((segment) => encodeRfc3986({ value: decodeURIComponent(segment) })).join('/')
}

function canonicalQuery({ params }: { params: URLSearchParams }): string {
    return [...params.entries()]
        .map(([name, value]) => [encodeRfc3986({ value: name }), encodeRfc3986({ value })])
        .sort(([a, aValue], [b, bValue]) => a === b ? compare({ a: aValue, b: bValue }) : compare({ a, b }))
        .map(([name, value]) => `${name}=${value}`)
        .join('&')
}

function compare({ a, b }: { a: string, b: string }): number {
    if (a === b) {
        return 0
    }
    return a < b ? -1 : 1
}

function encodeRfc3986({ value }: { value: string }): string {
    return encodeURIComponent(value).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`)
}

function normalizeHeaderValue({ value }: { value: string }): string {
    return value.trim().replace(/\s+/g, ' ')
}

function sha256Hex({ data }: { data: string | Buffer }): string {
    return createHash('sha256').update(data).digest('hex')
}

function hmac({ key, data }: { key: Buffer, data: string }): Buffer {
    return createHmac('sha256', key).update(data).digest()
}

export const s3Client = { create, signedHeaders }

export type S3Client = {
    request: (request: S3Request) => Promise<S3Response>
}

export type S3Request = {
    method: 'GET' | 'PUT' | 'DELETE' | 'HEAD'
    key: string
    body?: Buffer
    headers?: Record<string, string>
}

export type S3Response = {
    status: number
    headers: Headers
    body: Buffer
}

type Credentials = {
    accessKeyId: string
    secretAccessKey: string
}

type SignParams = {
    method: string
    url: URL
    headers: Record<string, string>
    body: Buffer | string
    credentials: Credentials
    region: string
    service: string
    now: Date
}

type CreateParams = {
    endpoint: string
    bucket: string
    credentials: Credentials
    region: string
    timeoutMs?: number
}
