// Check out: https://developer.mozilla.org/en-US/docs/Web/HTTP/MIME_types
// Check out: https://developer.mozilla.org/en-US/docs/Web/HTTP/MIME_types/Common_types
// Only list types that packages/pieces/framework/src/mime-db-min.cjs maps an extension to: published pieces use that MIME table, so any other value can never match by extension.
export const predefinedMimeTypes = [
    // important MIME types for Web developers
    { label: 'Octet-stream', value: 'application/octet-stream' },
    // Textual Files
    { label: 'Plain Text', value: 'text/plain' },
    { label: 'CSS Stylesheet', value: 'text/css' },
    { label: 'HTML Document', value: 'text/html' },
    { label: 'JavaScript', value: 'application/javascript' },
    { label: 'CSV File', value: 'text/csv' },
    { label: 'iCalendar Format', value: 'text/calendar' },
    // Image Types
    { label: 'AVIF Image', value: 'image/avif' },
    { label: 'GIF Image', value: 'image/gif' },
    { label: 'JPEG Image', value: 'image/jpeg' },
    { label: 'PNG Image', value: 'image/png' },
    { label: 'SVG Image', value: 'image/svg+xml' },
    { label: 'WebP Image', value: 'image/webp' },
    { label: 'BMP Image', value: 'image/bmp' },
    { label: 'Icon Format', value: 'image/x-icon' },
    { label: 'TIFF Image', value: 'image/tiff' },
    // Audio Types
    { label: 'MP3 Audio', value: 'audio/mpeg' },
    { label: 'OGG Audio', value: 'audio/ogg' },
    { label: 'WAV Audio', value: 'audio/wav' },
    { label: 'WEBM Audio', value: 'audio/webm' },
    // Video Types
    { label: 'MP4 Video', value: 'video/mp4' },
    { label: 'WebM Video', value: 'video/webm' },
    { label: 'AVI Video', value: 'video/x-msvideo' },
    { label: 'MPEG Video', value: 'video/mpeg' },
    // Font Types
    { label: 'OpenType Font', value: 'font/otf' },
    { label: 'TrueType Font', value: 'font/ttf' },
    { label: 'WOFF Font', value: 'font/woff' },
    { label: 'WOFF2 Font', value: 'font/woff2' },
    // Archive and Compressed Files
    { label: 'GZip Archive', value: 'application/gzip' },
    { label: 'TAR Archive', value: 'application/x-tar' },
    { label: 'ZIP Archive', value: 'application/zip' },
    { label: '7-Zip Archive', value: 'application/x-7z-compressed' },
    // Document Types
    { label: 'PDF', value: 'application/pdf' },
    { label: 'Microsoft Word', value: 'application/msword' },
    { label: 'Microsoft Word (OpenXML)', value: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
    { label: 'Microsoft Excel', value: 'application/vnd.ms-excel' },
    { label: 'Microsoft Excel (OpenXML)', value: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
    { label: 'Microsoft PowerPoint', value: 'application/vnd.ms-powerpoint' },
    { label: 'Microsoft PowerPoint (OpenXML)', value: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
    { label: 'Rich Text Format', value: 'application/rtf' },
    // Other Important MIME Types
    { label: 'JSON', value: 'application/json' },
    { label: 'JSON-LD', value: 'application/ld+json' },
    { label: 'XML', value: 'application/xml' },
]

// Other names for a predefinedMimeTypes value, such as those wasmagic (libmagic) reports; re-check when upgrading wasmagic.
export const mimeTypeAliases: Record<string, string> = {
    'application/vnd.ms-opentype': 'font/otf',
    'application/x-gtar': 'application/x-tar',
    'application/x-gzip': 'application/gzip',
    'application/x-ustar': 'application/x-tar',
    'application/x-zip': 'application/zip',
    'audio/x-wav': 'audio/wav',
    'image/vnd.microsoft.icon': 'image/x-icon',
    'image/x-ms-bmp': 'image/bmp',
    'text/javascript': 'application/javascript',
    'text/rtf': 'application/rtf',
    'text/xml': 'application/xml',
    'video/x-m4v': 'video/mp4',
}
