function needsTranspile(source: string): boolean {
    return NEEDS_TRANSPILE_PATTERN.test(source)
}

const NEEDS_TRANSPILE_PATTERN = /\b(require|__filename|__dirname)\b|\b(module\.exports|exports\.[$A-Za-z_]|exports\[)|\bimport\s+[\w$]+\s*(,|from\b)|\bimport\s*[{*(]|(^|[;}]|\*\/)[ \t]*import\s*['"]|\bexport\b[^;'"]*\bfrom\s*['"]/m

export const codeStepSyntax = {
    NEEDS_TRANSPILE_PATTERN,
    needsTranspile,
}
