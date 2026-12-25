import { Course } from './components/Course';
import { CourseEditorDrawer } from './components/CourseEditorDrawer';
import { CourseEntry, CourseType } from './types';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const sampleCourse: CourseType = {
  coursename: 'Advanced Placement Biology 1 & 2',
  courseid: 'SCI511 & SCI512',
  credits: '10',
  length: '2 Semesters',
  format: 'Block',
  gradelevels: '11-12',
  prerequisites: 'Biology',
  fees: '$25',
  description: 'A rigorous college-level biology course.',
  tags: ['Science', 'Advanced Placement'],
};

const sampleKey = 'advanced-placement-biology-1-%26-2';
const sampleEntry: CourseEntry = { key: sampleKey, course: sampleCourse };
const idToEntry = new Map<string, CourseEntry>([['SCI511', sampleEntry]]);

describe('Course card', () => {
  test('triggers onEditCourse for admin users with the exact database entry', () => {
    const onEditCourse = jest.fn();

    render(
      <Course
        courseKey={sampleKey}
        course={sampleCourse}
        authLevel={5}
        jumpId="SCI511"
        idToEntry={idToEntry}
        onEditCourse={onEditCourse}
        onNotify={jest.fn()}
      />
    );

    fireEvent.click(
      screen.getByRole('button', {
        name: /Edit Advanced Placement Biology 1 & 2/i,
      })
    );

    expect(onEditCourse).toHaveBeenCalledWith(sampleEntry);
  });

  test('does not show edit button for non-admin users', () => {
    render(
      <Course
        courseKey={sampleKey}
        course={sampleCourse}
        authLevel={0}
        jumpId="SCI511"
        idToEntry={idToEntry}
        onEditCourse={jest.fn()}
        onNotify={jest.fn()}
      />
    );

    expect(
      screen.queryByRole('button', { name: /Edit /i })
    ).not.toBeInTheDocument();
  });

  test('toggles description accordion cleanly', () => {
    render(
      <Course
        courseKey={sampleKey}
        course={sampleCourse}
        authLevel={0}
        jumpId="SCI511"
        idToEntry={idToEntry}
        onEditCourse={jest.fn()}
        onNotify={jest.fn()}
      />
    );

    const toggle = screen.getByRole('button', { name: /See More/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveTextContent(/See Less/i);
  });

  test('hides optional detail rows whose value is "None" or "N/A"', () => {
    const courseWithNone: CourseType = {
      ...sampleCourse,
      prerequisites: 'None',
      considerations: 'None.',
      fees: 'N/A',
    };

    render(
      <Course
        courseKey={sampleKey}
        course={courseWithNone}
        authLevel={0}
        jumpId="SCI511"
        idToEntry={idToEntry}
        onEditCourse={jest.fn()}
        onNotify={jest.fn()}
      />
    );

    expect(screen.queryByText(/Prerequisites/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Considerations/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Fees/i)).not.toBeInTheDocument();
  });
});

describe('CourseEditorDrawer', () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function showModal(
      this: HTMLDialogElement
    ) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close(
      this: HTMLDialogElement
    ) {
      this.removeAttribute('open');
    };
  });

  test('saves exact database key, allows clearing optional fields, and tracks dirty state', async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    const onClose = jest.fn();
    const onNotify = jest.fn();

    render(
      <CourseEditorDrawer
        entry={sampleEntry}
        onClose={onClose}
        onSave={onSave}
        onNotify={onNotify}
      />
    );

    expect(screen.getByText(/All changes saved/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Fees/i), {
      target: { value: '' },
    });
    fireEvent.change(screen.getByLabelText(/Course description/i), {
      target: { value: 'Updated biology description.' },
    });

    expect(screen.getByText(/Unsaved changes/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(onNotify).toHaveBeenCalledWith(
        'Saved "Advanced Placement Biology 1 & 2"'
      );
    });

    expect(onSave).toHaveBeenCalledWith(
      sampleKey,
      expect.objectContaining({
        fees: '',
        description: 'Updated biology description.',
      })
    );
    expect(onClose).toHaveBeenCalled();
  });

  test('shows inline error if save fails and keeps drawer open', async () => {
    const onSave = jest.fn().mockRejectedValue(new Error('Permission denied'));
    const onClose = jest.fn();

    render(
      <CourseEditorDrawer
        entry={sampleEntry}
        onClose={onClose}
        onSave={onSave}
        onNotify={jest.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Could not save changes/i
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  test('warns before discarding unsaved edits', () => {
    const onClose = jest.fn();

    render(
      <CourseEditorDrawer
        entry={sampleEntry}
        onClose={onClose}
        onSave={jest.fn()}
        onNotify={jest.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText(/Fees/i), {
      target: { value: '$40' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      /You have unsaved changes/i
    );
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Discard/i }));
    expect(onClose).toHaveBeenCalled();
  });
});
