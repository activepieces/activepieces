export function likePattern(value: string): string {
    return `%${value.replace(/[\\%_]/g, (match) => `\\${match}`)}%`
}
