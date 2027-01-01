const mongoose = require('mongoose')
const config = require('../../../infrastructure/config')
const AssistantSchedule = require('../models/AssistantSchedule')
const scheduleService = require('../schedule/schedule.service')
const {
  DEFAULT_TIMEZONE,
  parseLocalDateTimeToUtc,
  formatUtcToLocal,
  getLocalDayRangeUtc,
} = require('../utils/timezone')

const { connectDBWithRetry } = require('../../../infrastructure/database/db')

jest.setTimeout(60000)

describe('Schedule Database Architecture & Scheduling Engine (Real MongoDB)', () => {
  const AUTHORIZED_ID = '987654321'
  const OTHER_ID = '111222333'
  const origAllowedId = config.telegramAssistantAllowedUserId

  beforeAll(async () => {
    const uri = process.env.TEST_MONGO_URI || config.mongoUri || 'mongodb://127.0.0.1:27017/portfolio_assistant_test'
    await connectDBWithRetry({
      mongoUri: uri,
      dbName: 'portfolio_assistant_test',
      maxAttempts: 3,
      initialDelayMs: 1000,
    })
    await AssistantSchedule.syncIndexes()
  })

  afterAll(async () => {
    await AssistantSchedule.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } })
    config.telegramAssistantAllowedUserId = origAllowedId
    await mongoose.disconnect()
  })

  beforeEach(async () => {
    config.telegramAssistantAllowedUserId = AUTHORIZED_ID
    await AssistantSchedule.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } })
  })

  it('converts Africa/Addis_Ababa local times to UTC for storage and back to local time for display', () => {
    const parsed = parseLocalDateTimeToUtc('2026-12-30 01:30', DEFAULT_TIMEZONE)
    expect(parsed.valid).toBe(true)
    // 01:30 EAT (UTC+3) is 22:30 UTC on the previous day (2026-12-29)
    expect(parsed.utcDate.toISOString()).toBe('2026-12-29T22:30:00.000Z')
    expect(formatUtcToLocal(parsed.utcDate, DEFAULT_TIMEZONE)).toBe('2026-12-30 01:30')

    const dayRange = getLocalDayRangeUtc('2026-12-30', DEFAULT_TIMEZONE)
    expect(dayRange.valid).toBe(true)
    expect(dayRange.startUtc.toISOString()).toBe('2026-12-29T21:00:00.000Z')
    expect(dayRange.endUtc.toISOString()).toBe('2026-12-30T20:59:59.999Z')
  })

  it('creates, retrieves, updates, and deletes a real schedule document in MongoDB', async () => {
    const created = await scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Architecture Review',
      description: 'Review Phase 2 specs',
      location: 'Addis Ababa',
      startTime: '2026-12-30 10:00',
      endTime: '2026-12-30 11:30',
    })

    expect(created.hasConflict).toBe(false)
    expect(created.schedule.title).toBe('Architecture Review')
    expect(created.schedule.timezone).toBe('Africa/Addis_Ababa')
    expect(created.schedule.localStart).toBe('2026-12-30 10:00')
    expect(created.schedule.localEnd).toBe('2026-12-30 11:30')

    // Duplicate prevention against real MongoDB
    await expect(scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Architecture Review',
      startTime: '2026-12-30 10:00',
      endTime: '2026-12-30 11:30',
    })).rejects.toMatchObject({ code: 'DUPLICATE_SCHEDULE', status: 409 })

    // Retrieve by ID
    const fetched = await scheduleService.getScheduleById(AUTHORIZED_ID, created.schedule.id)
    expect(fetched.title).toBe('Architecture Review')

    // List all schedules
    const listed = await scheduleService.listSchedules(AUTHORIZED_ID)
    expect(listed).toHaveLength(1)

    // Update schedule
    const updated = await scheduleService.updateSchedule(AUTHORIZED_ID, created.schedule.id, {
      title: 'Updated Architecture Review',
      endTime: '2026-12-30 12:00',
    })
    expect(updated.schedule.title).toBe('Updated Architecture Review')
    expect(updated.schedule.localEnd).toBe('2026-12-30 12:00')
    expect(updated.hasConflict).toBe(false)

    // Delete schedule
    const deleted = await scheduleService.deleteSchedule(AUTHORIZED_ID, created.schedule.id)
    expect(deleted.id).toBe(created.schedule.id)
    await expect(scheduleService.getScheduleById(AUTHORIZED_ID, created.schedule.id))
      .rejects.toMatchObject({ code: 'SCHEDULE_NOT_FOUND', status: 404 })
  })

  it('rejects unauthorized users and prevents cross-user access by schedule ID', async () => {
    const created = await scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Private Meeting',
      startTime: '2026-12-30 14:00',
      endTime: '2026-12-30 15:00',
    })

    await expect(scheduleService.getScheduleById(OTHER_ID, created.schedule.id))
      .rejects.toMatchObject({ code: 'UNAUTHORIZED_ASSISTANT_DB_ACCESS' })
    await expect(scheduleService.updateSchedule(OTHER_ID, created.schedule.id, { title: 'Hacked' }))
      .rejects.toMatchObject({ code: 'UNAUTHORIZED_ASSISTANT_DB_ACCESS' })
    await expect(scheduleService.deleteSchedule(OTHER_ID, created.schedule.id))
      .rejects.toMatchObject({ code: 'UNAUTHORIZED_ASSISTANT_DB_ACCESS' })
    await expect(scheduleService.listSchedules(OTHER_ID))
      .rejects.toMatchObject({ code: 'UNAUTHORIZED_ASSISTANT_DB_ACCESS' })
  })

  it('validates titles, dates, time ranges, timezones, and recurrence rules', async () => {
    await expect(scheduleService.createSchedule(AUTHORIZED_ID, {
      title: '   ',
      startTime: '2026-12-30 09:00',
      endTime: '2026-12-30 10:00',
    })).rejects.toMatchObject({ code: 'SCHEDULE_VALIDATION_ERROR' })

    // Invalid calendar date (Feb 30)
    await expect(scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Invalid Date',
      startTime: '2026-02-30 09:00',
      endTime: '2026-02-30 10:00',
    })).rejects.toMatchObject({ code: 'SCHEDULE_VALIDATION_ERROR' })

    // End time earlier than start time
    await expect(scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Backwards Time',
      startTime: '2026-12-30 11:00',
      endTime: '2026-12-30 10:00',
    })).rejects.toMatchObject({ code: 'SCHEDULE_VALIDATION_ERROR' })

    // Invalid timezone
    await expect(scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Bad TZ',
      timezone: 'Mars/Olympus',
      startTime: '2026-12-30 09:00',
      endTime: '2026-12-30 10:00',
    })).rejects.toMatchObject({ code: 'SCHEDULE_VALIDATION_ERROR' })

    // Invalid weekday (8)
    await expect(scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Bad Weekday',
      startTime: '2026-12-30 09:00',
      endTime: '2026-12-30 10:00',
      recurrence: { type: 'weekly', weekdays: [1, 8] },
    })).rejects.toMatchObject({ code: 'SCHEDULE_VALIDATION_ERROR' })

    // Weekdays on daily recurrence rejected
    await expect(scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Weekdays on Daily',
      startTime: '2026-12-30 09:00',
      endTime: '2026-12-30 10:00',
      recurrence: { type: 'daily', weekdays: [1] },
    })).rejects.toMatchObject({ code: 'SCHEDULE_VALIDATION_ERROR' })
  })

  it('expands daily, weekly, and monthly recurring schedules accurately from MongoDB including month-end clamping and exclusions', async () => {
    // 1. Daily standup with exclusion
    const daily = await scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Daily Standup',
      startTime: '2026-12-28 09:00',
      endTime: '2026-12-28 09:30',
      recurrence: { type: 'daily', interval: 1, endDate: '2027-01-02' },
    })
    await scheduleService.excludeOccurrence(AUTHORIZED_ID, daily.schedule.id, '2026-12-30')

    const weekView = await scheduleService.getThisWeekSchedules(AUTHORIZED_ID, '2026-12-30', DEFAULT_TIMEZONE)
    const dailyDates = weekView.occurrences.map((o) => o.localDate)
    expect(dailyDates).toEqual(['2026-12-28', '2026-12-29', '2026-12-31', '2027-01-01', '2027-01-02'])

    // 2. Weekly recurrence (Mon=1, Wed=3, Fri=5)
    await scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Gym Session',
      startTime: '2026-12-28 18:00',
      endTime: '2026-12-28 19:00',
      recurrence: { type: 'weekly', weekdays: [1, 3, 5] },
    })
    const wednesday = await scheduleService.getSchedulesForDate(AUTHORIZED_ID, '2026-12-30', DEFAULT_TIMEZONE)
    expect(wednesday.occurrences.map((o) => o.title)).toEqual(['Gym Session'])
    const thursday = await scheduleService.getSchedulesForDate(AUTHORIZED_ID, '2026-12-31', DEFAULT_TIMEZONE)
    expect(thursday.occurrences.map((o) => o.title)).toEqual(['Daily Standup'])

    // 3. Monthly recurrence on the 31st -> clamps safely to Feb 28 in non-leap year 2027
    await scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Monthly Billing',
      startTime: '2027-01-31 12:00',
      endTime: '2027-01-31 12:30',
      recurrence: { type: 'monthly', dayOfMonth: 31, endDate: '2027-04-30' },
    })
    const feb28 = await scheduleService.getSchedulesForDate(AUTHORIZED_ID, '2027-02-28', DEFAULT_TIMEZONE)
    expect(feb28.occurrences.some((o) => o.title === 'Monthly Billing' && o.localStart === '2027-02-28 12:00')).toBe(true)
    const apr30 = await scheduleService.getSchedulesForDate(AUTHORIZED_ID, '2027-04-30', DEFAULT_TIMEZONE)
    expect(apr30.occurrences.some((o) => o.title === 'Monthly Billing' && o.localStart === '2027-04-30 12:00')).toBe(true)
  })

  it('detects overlapping schedule conflicts in MongoDB and warns without silently rejecting', async () => {
    await scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Client Call',
      startTime: '2026-12-30 15:00',
      endTime: '2026-12-30 16:00',
    })

    const overlapping = await scheduleService.createSchedule(AUTHORIZED_ID, {
      title: 'Code Review',
      startTime: '2026-12-30 15:30',
      endTime: '2026-12-30 16:30',
    })

    expect(overlapping.hasConflict).toBe(true)
    expect(overlapping.conflicts).toHaveLength(1)
    expect(overlapping.conflicts[0].title).toBe('Client Call')
  })
})
