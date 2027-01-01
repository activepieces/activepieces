export const browserlessFiles = {
    parseContentDispositionFilename,
    extensionForContentType,
    resolveFileName,
};

function parseContentDispositionFilename(header: string | null): string | null {
    if (!header) {
        return null;
    }
    const utf8Match = /filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\r\n]+)/i.exec(header);
    if (utf8Match?.[1]) {
        try {
            const decoded = decodeURIComponent(utf8Match[1].trim().replace(/^["']|["']$/g, ''));
            const safe = sanitizeFileName(decoded);
            if (safe) {
                return safe;
            }
        } catch {
            // fall through to standard filename match
        }
    }
    const match = /filename\s*=\s*(?:"([^"]+)"|'([^']+)'|([^;\r\n]+))/i.exec(header);
    const raw = match?.[1] ?? match?.[2] ?? match?.[3];
    return raw ? sanitizeFileName(raw) : null;
}

function sanitizeFileName(name: string): string | null {
    const base = name.trim().replace(/^.*[\\/]/, '').replace(/[\r\n\0]/g, '');
    return base === '' ? null : base;
}

function extensionForContentType(contentType: string): string {
    const mime = contentType.split(';')[0].trim().toLowerCase();
    if (mime.includes('html')) return 'html';
    if (mime.includes('pdf')) return 'pdf';
    if (mime.includes('zip')) return 'zip';
    if (mime.includes('csv')) return 'csv';
    if (mime.includes('json')) return 'json';
    if (mime.includes('png')) return 'png';
    if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
    if (mime.includes('webp')) return 'webp';
    if (mime.includes('gif')) return 'gif';
    if (mime.includes('svg')) return 'svg';
    if (mime.includes('xml')) return 'xml';
    if (mime.includes('plain')) return 'txt';
    if (mime.includes('spreadsheetml')) return 'xlsx';
    if (mime.includes('wordprocessingml')) return 'docx';
    return 'bin';
}

function resolveFileName({
    override,
    contentDisposition,
    contentType,
    fallbackStem,
}: {
    override?: string | null;
    contentDisposition: string | null;
    contentType: string;
    fallbackStem: string;
}): string {
    if (typeof override === 'string' && override.trim() !== '') {
        const safe = sanitizeFileName(override);
        if (safe) {
            return safe;
        }
    }
    const fromHeader = parseContentDispositionFilename(contentDisposition);
    if (fromHeader) {
        return fromHeader;
    }
    return `${fallbackStem}.${extensionForContentType(contentType)}`;
}
