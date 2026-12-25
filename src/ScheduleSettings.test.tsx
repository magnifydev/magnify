import { ScheduleSettings } from './components/ScheduleSettings';
import { bellSchedule, calendar2027 } from './fixtures/schoolSchedule';
import {
  parseBellSchedulePdf,
  parseCalendarPdf,
} from './services/schedulePdfParser';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

jest.mock('./services/schedulePdfParser');

const pdf = new File(['%PDF'], 'calendar.pdf', { type: 'application/pdf' });

const importPdf = async (name: RegExp) => {
  const onSave = jest.fn().mockResolvedValue(undefined);
  const onNotify = jest.fn();
  render(
    <ScheduleSettings
      calendars={[]}
      bellSchedule={null}
      onSave={onSave}
      onNotify={onNotify}
    />
  );
  fireEvent.change(screen.getByLabelText(name), { target: { files: [pdf] } });
  return { onSave, onNotify };
};

describe('ScheduleSettings', () => {
  test('saves a calendar whose day count matches the PDF', async () => {
    jest.mocked(parseCalendarPdf).mockResolvedValue(calendar2027);
    const { onSave } = await importPdf(/import school calendars/i);
    expect(
      await screen.findByText(/174 student days, the same/)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        kind: 'calendar',
        value: calendar2027,
      })
    );
  });

  test('warns when a day off is missing, and lets an admin fix it', async () => {
    const noSchool = calendar2027.noSchool.filter((d) => d !== '2027-11-24');
    jest
      .mocked(parseCalendarPdf)
      .mockResolvedValue({ ...calendar2027, noSchool });
    await importPdf(/import school calendars/i);
    expect(await screen.findByText(/The PDF says 174/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Days off'), {
      target: { value: [...noSchool, '2027-11-24'].join('\n') },
    });
    expect(screen.getByText(/174 student days, the same/)).toBeInTheDocument();
  });

  test('blocks saving a bell schedule with a missing time', async () => {
    jest.mocked(parseBellSchedulePdf).mockResolvedValue({
      ...bellSchedule,
      times: bellSchedule.times.map((t) =>
        t.period === 4 ? { ...t, end: '' } : t
      ),
    });
    await importPdf(/import bell schedule/i);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Save')).toBeDisabled();
  });

  test('reports a PDF that cannot be read', async () => {
    jest.mocked(parseCalendarPdf).mockRejectedValue(new Error('Bad PDF'));
    const { onNotify } = await importPdf(/import school calendars/i);
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('Bad PDF', true));
  });
});
