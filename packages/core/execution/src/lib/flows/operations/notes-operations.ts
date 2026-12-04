import dayjs from 'dayjs'
import { FlowVersion } from '../flow-version'
import { Note } from '../note'
import { AddNoteRequest, DeleteNoteRequest, UpdateNoteRequest } from '.'

const _updateNote = (flowVersion: FlowVersion, request: UpdateNoteRequest): FlowVersion => {
    return {
        ...flowVersion,
        notes: flowVersion.notes.map((note: Note) => {
            if (note.id === request.id) {
                return { ...note, ...request, updatedAt: dayjs().toISOString() }
            }
            return note
        }),
    }
}

const _deleteNote = (flowVersion: FlowVersion, request: DeleteNoteRequest): FlowVersion => {
    return {
        ...flowVersion,
        notes: flowVersion.notes.filter((note: Note) => note.id !== request.id),
    }
}

const _addNote = (flowVersion: FlowVersion, request: AddNoteRequest): FlowVersion => {
    return {
        ...flowVersion,
        notes: [...flowVersion.notes, { ...request, createdAt: dayjs().toISOString(), updatedAt: dayjs().toISOString() }],
    }
}

export const notesOperations = {
    updateNote: _updateNote,
    deleteNote: _deleteNote,
    addNote: _addNote,
}