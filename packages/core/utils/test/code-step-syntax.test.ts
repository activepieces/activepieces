import { describe, expect, it } from 'vitest'
import { codeStepSyntax } from '../src/lib/code-step-syntax'

describe('codeStepSyntax.needsTranspile', () => {
    it.each([
        ['exports.code = async () => 1', true],
        ['module.exports = { code: async () => 1 }', true],
        ['exports["code"] = async () => 1', true],
        ['const fs = require("node:fs");\nexport const code = async () => 1', true],
        ['export const code = async () => __dirname', true],
        ['export const code = async () => __filename', true],
        ['import axios from "axios";\nexport const code = async () => axios.get("x")', true],
        ['import * as XLSX from "xlsx";\nexport const code = async () => XLSX.version', true],
        ['import { load } from "cheerio";\nexport const code = async () => load("")', true],
        ['import{load}from"cheerio";\nexport const code = async () => load("")', true],
        ['  import "dotenv/config";\nexport const code = async () => 1', true],
        ['import crypto from "node:crypto";\nexport const code = async () => crypto.randomUUID()', true],
        ['export const code = async () => (await import("p-limit")).default', true],
        ['const helper = () => { return 1 };import fetch from "node-fetch";\nexport const code = async () => fetch', true],
        ['function helper() {}import { load } from "cheerio";\nexport const code = async () => load', true],
        ['export const code = async (inputs) => inputs.a + 1', false],
        ['// import Twilio from "twilio"\nexport const code = async () => 1', false],
        ['export const code = async () => fetch("https://example.com/api/profile-import")', false],
        ['export const code = async () => import.meta.url', false],
        ['export const code = async (inputs) => inputs.exports', false],
        ['export const code = async (inputs) => inputs.important + inputs.imports', false],
        ['export const code = async () => ({ required: true, modules: [] })', false],
    ])('%j -> %s', (source, expected) => {
        expect(codeStepSyntax.needsTranspile(source)).toBe(expected)
    })
})
