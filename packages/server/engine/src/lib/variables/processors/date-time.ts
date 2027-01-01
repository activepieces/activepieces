import dayjs from 'dayjs'
import timezone from 'dayjs/plugin/timezone'
import utc from 'dayjs/plugin/utc'
import { ProcessorFn } from './types'

export const dateTimeProcessor: ProcessorFn = (_property, value) => {
    dayjs.extend(utc)
    dayjs.extend(timezone)
    const dateTimeString = value
    try {
        if (!dateTimeString) throw Error('Undefined input')
        return dayjs.tz(readUnixTime(dateTimeString), 'UTC').toISOString()
    }
    catch (error) {
        console.error(error)
        return undefined
    }
}

function readUnixTime<T>(value: T): T | string | number {
    if (typeof value !== 'string' && typeof value !== 'number') {
        return value
    }
    const text = String(value)
    if (UNIX_MILLISECONDS.test(text)) {
        return Number(text)
    }
    if (UNIX_SECONDS.test(text)) {
        return isCalendarHour(text) ? text : Math.round(Number(text) * 1000)
    }
    return value
}

function isCalendarHour(text: string): boolean {
    const match = CALENDAR_HOUR.exec(text)
    if (match === null) {
        return false
    }
    const [, year, month, day, hour] = match
    const iso = `${year}-${month}-${day}T${hour}:00:00.000Z`
    const date = new Date(iso)
    return !Number.isNaN(date.getTime()) && date.toISOString() === iso
}

const UNIX_MILLISECONDS = /^\d{13}$/
const UNIX_SECONDS = /^\d{10}(\.\d+)?$/
const CALENDAR_HOUR = /^((?:19|20)\d{2})(\d{2})(\d{2})(\d{2})$/
