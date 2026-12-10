import { createAction, createPiece, PieceAuth, PieceAuthProperty, pieceTranslation, Property } from '@activepieces/pieces-framework'
import { MAX_KEY_LENGTH_FOR_CORWDIN } from '@activepieces/shared'
import { describe, expect, it } from 'vitest'
import { generateTranslationFileFromPiece } from './generate-translation-file-for-piece'

const databaseTokenAuth = () =>
    PieceAuth.CustomAuth({
        displayName: 'Database Token (recommended)',
        description: 'Scoped, per-table access that works with 2FA.',
        required: true,
        props: {
            apiUrl: Property.ShortText({
                displayName: 'API URL',
                description: 'Your Baserow instance URL.',
                required: true,
            }),
            region: Property.StaticDropdown({
                displayName: 'Region',
                required: true,
                options: {
                    disabled: false,
                    options: [{ label: 'Europe (EU)', value: 'eu' }],
                },
            }),
        },
    })

const emailPasswordAuth = () =>
    PieceAuth.BasicAuth({
        displayName: 'Email & Password (JWT)',
        description: 'Needed to register webhooks automatically.',
        required: true,
        username: { displayName: 'Email', description: 'Your Baserow account email.' },
        password: { displayName: 'Password' },
    })

const listRows = () =>
    createAction({
        name: 'list_rows',
        displayName: 'List Rows',
        description: 'List the rows of a table.',
        props: {},
        run: async () => [],
    })

const baserowPiece = (auth: PieceAuthProperty | PieceAuthProperty[]) =>
    createPiece({
        displayName: 'Baserow',
        description: 'Read and write rows in Baserow.',
        logoUrl: 'https://example.com/logo.png',
        authors: [],
        auth,
        actions: [listRows()],
        triggers: [],
    })

const extract = (auth: PieceAuthProperty | PieceAuthProperty[]) =>
    Object.keys(generateTranslationFileFromPiece(baserowPiece(auth).metadata())).sort()

const crmPiece = () => {
    const createContact = createAction({
        name: 'create_contact',
        displayName: 'Create Contact',
        props: {
            email: Property.ShortText({ displayName: 'Email', placeholder: 'jane@example.com', required: true }),
            phones: Property.Array({
                displayName: 'Phones',
                required: false,
                properties: {
                    number: Property.ShortText({ displayName: 'Number', placeholder: '+1 555 0100', required: true }),
                    kind: Property.StaticDropdown({
                        displayName: 'Kind',
                        required: false,
                        options: { placeholder: 'Pick a kind', options: [{ label: 'Mobile', value: 'mobile', description: 'A cell phone' }] },
                    }),
                },
            }),
        },
        outputSchema: {
            itemLabel: '{name}',
            fields: [
                { key: 'id', label: 'Contact ID' },
                {
                    key: 'owner',
                    label: 'Owner',
                    description: 'Who owns the contact',
                    children: [{ key: 'name', label: 'Owner Name', children: [{ key: 'first', label: 'First Name' }] }],
                },
                { key: 'tags', listItems: [{ key: 'title', value: 'title', label: 'Tag Title' }] },
            ],
        },
        run: async () => ({}),
    })
    return createPiece({
        displayName: 'CRM',
        description: 'Manage contacts',
        logoUrl: 'https://example.com/logo.png',
        authors: [],
        auth: PieceAuth.SecretText({ displayName: 'API Key', required: true }),
        actions: [createContact],
        triggers: [],
    })
}

describe('generateTranslationFileFromPiece', () => {
    it('extracts the strings of every auth method of a multi-auth piece', () => {
        expect(extract([databaseTokenAuth(), emailPasswordAuth()])).toStrictEqual([
            'API URL',
            'Database Token (recommended)',
            'Email',
            'Email & Password (JWT)',
            'Europe (EU)',
            'List Rows',
            'List the rows of a table.',
            'Needed to register webhooks automatically.',
            'Password',
            'Read and write rows in Baserow.',
            'Region',
            'Scoped, per-table access that works with 2FA.',
            'Your Baserow account email.',
            'Your Baserow instance URL.',
        ])
    })

    it('keeps extracting the strings of a single-auth piece', () => {
        expect(extract(databaseTokenAuth())).toStrictEqual([
            'API URL',
            'Database Token (recommended)',
            'Europe (EU)',
            'List Rows',
            'List the rows of a table.',
            'Read and write rows in Baserow.',
            'Region',
            'Scoped, per-table access that works with 2FA.',
            'Your Baserow instance URL.',
        ])
    })

    it('keeps extracting when an auth prop is named after a path segment', () => {
        const auth = PieceAuth.CustomAuth({
            displayName: 'Database Token (recommended)',
            description: 'Scoped, per-table access that works with 2FA.',
            required: true,
            props: {
                description: Property.ShortText({
                    displayName: 'API URL',
                    description: 'Your Baserow instance URL.',
                    required: true,
                }),
            },
        })
        expect(extract(auth)).toStrictEqual([
            'API URL',
            'Database Token (recommended)',
            'List Rows',
            'List the rows of a table.',
            'Read and write rows in Baserow.',
            'Scoped, per-table access that works with 2FA.',
            'Your Baserow instance URL.',
        ])
    })

    it('extracts repeatable rows, hint text, option descriptions and output labels at every depth', () => {
        expect(Object.keys(generateTranslationFileFromPiece(crmPiece().metadata())).sort()).toStrictEqual([
            '+1 555 0100',
            'A cell phone',
            'API Key',
            'Contact ID',
            'Create Contact',
            'Email',
            'First Name',
            'Kind',
            'Manage contacts',
            'Mobile',
            'Number',
            'Owner',
            'Owner Name',
            'Phones',
            'Pick a kind',
            'Tag Title',
            'Who owns the contact',
            'jane@example.com',
        ])
    })

    it.each([
        { name: 'a multi-auth piece', build: () => baserowPiece([databaseTokenAuth(), emailPasswordAuth()]) },
        { name: 'a piece with repeatable rows, hint text and nested outputs', build: crmPiece },
    ])('extracts the same strings the runtime translates for $name', ({ build }) => {
        const metadata = build().metadata()
        const runtimeText = Object.values(pieceTranslation.translatableTextByJsonPath({ piece: metadata })).map((text) => text.slice(0, MAX_KEY_LENGTH_FOR_CORWDIN))
        expect(Object.keys(generateTranslationFileFromPiece(metadata)).sort()).toStrictEqual([...new Set(runtimeText)].sort())
    })
})
