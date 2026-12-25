import { BellSchedule, SchoolCalendar } from '../types';

/**
 * Test data only. The app reads schedules from Firebase. These match the
 * district PDFs, so tests catch date mistakes against real calendars:
 * - https://www.linnmar.k12.ia.us/wp-content/uploads/2023/12/2026-27-School-Calendar-Updated-Approved-Jan-2026_01.pdf
 * - https://www.linnmar.k12.ia.us/wp-content/uploads/2026/01/2027-28-Final-Approved-1-12-26.pdf
 * - https://www.linnmar.k12.ia.us/wp-content/uploads/2025/09/LMHS-Daily-Class-Schedule-2025-26.pdf
 */
export const calendar2026: SchoolCalendar = {
  schoolYear: '2026-2027',
  firstDay: { freshman: '2026-08-24', upperclass: '2026-08-25' },
  quarterEnds: ['2026-10-22', '2027-01-08', '2027-03-25', '2027-06-02'],
  noSchool: [
    '2026-09-07',
    '2026-09-28',
    '2026-10-23',
    '2026-11-02',
    '2026-11-03',
    '2026-11-25',
    '2026-11-26',
    '2026-11-27',
    '2026-12-21',
    '2026-12-22',
    '2026-12-23',
    '2026-12-24',
    '2026-12-25',
    '2026-12-28',
    '2026-12-29',
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-11',
    '2027-01-18',
    '2027-02-26',
    '2027-03-15',
    '2027-03-16',
    '2027-03-17',
    '2027-03-18',
    '2027-03-19',
    '2027-03-26',
    '2027-04-23',
    '2027-05-31',
  ],
  earlyDismissals: [
    '2026-10-20',
    '2026-10-22',
    '2026-12-18',
    '2027-02-23',
    '2027-02-25',
    '2027-06-02',
  ],
  studentDays: 174,
};

export const calendar2027: SchoolCalendar = {
  schoolYear: '2027-2028',
  firstDay: { freshman: '2027-08-23', upperclass: '2027-08-24' },
  quarterEnds: ['2027-10-21', '2028-01-07', '2028-03-23', '2028-05-25'],
  noSchool: [
    '2027-09-06',
    '2027-09-27',
    '2027-10-22',
    '2027-11-01',
    '2027-11-02',
    '2027-11-24',
    '2027-11-25',
    '2027-11-26',
    '2027-12-23',
    '2027-12-24',
    '2027-12-27',
    '2027-12-28',
    '2027-12-29',
    '2027-12-30',
    '2027-12-31',
    '2028-01-10',
    '2028-01-17',
    '2028-02-25',
    '2028-03-13',
    '2028-03-14',
    '2028-03-15',
    '2028-03-16',
    '2028-03-17',
    '2028-03-24',
    '2028-04-14',
  ],
  earlyDismissals: [
    '2027-10-19',
    '2027-10-21',
    '2027-12-22',
    '2028-02-22',
    '2028-02-24',
    '2028-05-25',
  ],
  studentDays: 174,
};

export const bellSchedule: BellSchedule = {
  schoolYear: '2025-2026',
  times: [
    { period: 0, start: '07:50', end: '08:30' },
    { period: 9, start: '08:15', end: '08:45' },
    { period: 1, start: '09:00', end: '09:45' },
    { period: 2, start: '09:50', end: '10:30' },
    { period: 3, start: '10:35', end: '11:15' },
    { period: 4, start: '11:20', end: '12:00' },
    { period: 5, start: '12:05', end: '12:45' },
    { period: 6, start: '13:15', end: '13:55' },
    { period: 7, start: '14:00', end: '14:40' },
    { period: 8, start: '14:45', end: '15:25' },
    { period: 10, start: '15:30', end: '16:00' },
  ],
};
