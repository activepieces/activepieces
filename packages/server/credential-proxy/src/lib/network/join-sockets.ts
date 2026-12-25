import { Duplex } from 'node:stream'

export function joinSockets(left: Duplex, right: Duplex): void {
    connect(left, right)
    connect(right, left)
}

function connect(source: Duplex, sink: Duplex): void {
    source.on('error', () => sink.destroy())
    source.on('close', () => sink.destroy())
    source.pipe(sink)
}
