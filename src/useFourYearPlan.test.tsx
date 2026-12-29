import { ENABLE_PLAN_SYNC } from './config';
import { useFourYearPlan } from './hooks/useFourYearPlan';
import { CourseType, PlannedCourse } from './types';
import { findFirstOpenSlot } from './utils/planUtils';
import '@testing-library/jest-dom';
import { act, renderHook } from '@testing-library/react';

const mockGet = jest.fn((..._args: unknown[]) => Promise.resolve(null));
const mockSet = jest.fn((..._args: unknown[]) => Promise.resolve());

jest.mock('firebase/database', () => ({
  get: (...args: unknown[]) => mockGet(...args),
  ref: (_db: unknown, path: string) => ({ path }),
  set: (...args: unknown[]) => mockSet(...args),
}));

jest.mock('./config/firebase', () => ({
  db: {},
}));

describe('useFourYearPlan (Private local-only mode & scheduling)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockGet.mockReset();
    mockSet.mockReset();
  });

  test('stays in local mode and never reads or writes Firebase RTDB when ENABLE_PLAN_SYNC is false', () => {
    expect(ENABLE_PLAN_SYNC).toBe(false);
    const { result } = renderHook(() => useFourYearPlan('student-uid-123'));

    expect(result.current.syncStatus).toBe('local');
    expect(mockGet).not.toHaveBeenCalled();

    const course: CourseType = {
      courseid: 'MAT100',
      coursename: 'Algebra 1',
      credits: '10',
      description: '',
      format: 'Skinny',
      gradelevels: '9',
      length: '2 Semesters',
    };

    act(() => {
      const res = result.current.addCourseToPlan('algebra-1', course, 9);
      expect(res.ok).toBe(true);
    });

    expect(result.current.syncStatus).toBe('local');
    expect(result.current.plan.items).toHaveLength(1);
    expect(mockSet).not.toHaveBeenCalled();
  });

  test('places AP Calculus BC when S1 is only open in P3-P4 and S2 is only open in P1-P2', () => {
    const { result } = renderHook(() => useFourYearPlan(null));

    const filler1: CourseType = {
      courseid: 'ENG100',
      coursename: 'English 9',
      credits: '5',
      description: '',
      format: 'Block',
      gradelevels: '9',
      length: '1 Semester',
    };
    const filler2: CourseType = {
      courseid: 'SCI100',
      coursename: 'Science',
      credits: '5',
      description: '',
      format: 'Block',
      gradelevels: '9',
      length: '1 Semester',
    };
    const filler3: CourseType = {
      courseid: 'SOC100',
      coursename: 'History',
      credits: '5',
      description: '',
      format: 'Block',
      gradelevels: '9',
      length: '1 Semester',
    };
    const filler4: CourseType = {
      courseid: 'ART100',
      coursename: 'Art',
      credits: '5',
      description: '',
      format: 'Block',
      gradelevels: '9',
      length: '1 Semester',
    };

    // Fill P1-P2 in Q1-Q2, P3-P4 in Q3-Q4, and P5-P8 across Q1-Q4 so only
    // P3-P4 is open in S1 (Q1-Q2) and P1-P2 is open in S2 (Q3-Q4).
    act(() => {
      result.current.addCourseToPlan('f1', filler1, 11, {
        startQuarter: 1,
        startPeriod: 1,
      });
      result.current.addCourseToPlan('f2', filler2, 11, {
        startQuarter: 3,
        startPeriod: 3,
      });
      result.current.addCourseToPlan('f3', filler3, 11, {
        startQuarter: 1,
        startPeriod: 5,
      });
      result.current.addCourseToPlan('f4', filler4, 11, {
        startQuarter: 3,
        startPeriod: 5,
      });
      result.current.addCourseToPlan('f5', filler3, 11, {
        startQuarter: 1,
        startPeriod: 7,
      });
      result.current.addCourseToPlan('f6', filler4, 11, {
        startQuarter: 3,
        startPeriod: 7,
      });
    });

    const calcBc: CourseType = {
      courseid: 'MAT511 & MAT512',
      coursename: 'AP Calculus BC',
      credits: '15',
      description: '',
      format: 'Skinny, 1st semester Block, 2nd semester',
      gradelevels: '11-12',
      length: '2 Semesters',
    };

    act(() => {
      const res = result.current.addCourseToPlan('ap-calc-bc', calcBc, 11);
      expect(res.ok).toBe(true);
    });

    const calcParts = result.current.plan.items.filter(
      (i) => i.courseKey === 'ap-calc-bc'
    );
    expect(calcParts).toHaveLength(2);
    expect(calcParts[0].startQuarter).toBe(1);
    expect(calcParts[1].startQuarter).toBe(3);
  });

  test('findFirstOpenSlot respects allowedQuarters when S2 is open in an earlier period', () => {
    const blockedQ1P1: PlannedCourse = {
      id: 'b1',
      courseKey: 'b1',
      courseid: 'ENG1',
      coursename: 'Block 1',
      credits: 5,
      grade: 10,
      startQuarter: 1,
      spanQuarters: 2,
      startPeriod: 1,
      spanPeriods: 1,
    };

    const slot = findFirstOpenSlot([blockedQ1P1], 10, 2, 1, undefined, [1]);
    expect(slot).toEqual({ startQuarter: 1, startPeriod: 2 });
  });
});
