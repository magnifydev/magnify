import { CalendarSettings } from './components/CalendarSettings';
import { calendar2027 } from './fixtures/schoolCalendars';
import { parseCalendarPdf } from './services/calendarPdfParser';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

jest.mock('./services/calendarPdfParser');

const importPdf = () => {
  const onSave = jest.fn().mockResolvedValue(undefined);
  const onNotify = jest.fn();
  render(
    <CalendarSettings calendars={[]} onSave={onSave} onNotify={onNotify} />
  );
  const pdf = new File(['%PDF'], 'calendar.pdf', { type: 'application/pdf' });
  fireEvent.change(screen.getByLabelText('Import school calendar PDF'), {
    target: { files: [pdf] },
  });
  return { onSave, onNotify };
};

describe('CalendarSettings', () => {
  test('saves a calendar whose day count matches the PDF', async () => {
    jest.mocked(parseCalendarPdf).mockResolvedValue(calendar2027);
    const { onSave } = importPdf();
    expect(
      await screen.findByText(/174 student days, the same/)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(calendar2027));
  });

  test('warns when a day off is missing, and lets an admin fix it', async () => {
    const noSchool = calendar2027.noSchool.filter((d) => d !== '2027-11-24');
    jest
      .mocked(parseCalendarPdf)
      .mockResolvedValue({ ...calendar2027, noSchool });
    importPdf();
    expect(await screen.findByText(/The PDF says 174/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Days off'), {
      target: { value: [...noSchool, '2027-11-24'].join('\n') },
    });
    expect(screen.getByText(/174 student days, the same/)).toBeInTheDocument();
  });

  test('blocks saving dates that cannot be right', async () => {
    jest.mocked(parseCalendarPdf).mockResolvedValue({
      ...calendar2027,
      quarterEnds: ['2028-01-07', '2027-10-21', '2028-03-23', '2028-05-25'],
    });
    importPdf();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Save')).toBeDisabled();
  });

  test('reports a PDF that cannot be read', async () => {
    jest.mocked(parseCalendarPdf).mockRejectedValue(new Error('Bad PDF'));
    const { onNotify } = importPdf();
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('Bad PDF', true));
  });
});
