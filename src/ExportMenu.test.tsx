import { ExportMenu } from './components/ExportMenu';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';

const setup = () => {
  const handlers = {
    onExportPng: jest.fn(),
    onCopyPng: jest.fn(),
    onExportXlsx: jest.fn(),
    onExportCalendar: jest.fn(),
    onPrint: jest.fn(),
  };
  render(<ExportMenu {...handlers} />);
  const trigger = screen.getByRole('button', { name: 'Export' });
  fireEvent.click(trigger);
  return { handlers, trigger };
};

describe('ExportMenu', () => {
  test.each([
    ['Image (.png)', 'onExportPng'],
    ['Copy Image', 'onCopyPng'],
    ['Excel (.xlsx)', 'onExportXlsx'],
    ['Calendar (.ics)', 'onExportCalendar'],
    ['Print / PDF', 'onPrint'],
  ] as const)('%s runs its export and closes the menu', (name, handler) => {
    const { handlers } = setup();
    fireEvent.click(screen.getByRole('menuitem', { name }));
    expect(handlers[handler]).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test('supports arrow keys, and Escape returns focus to the button', () => {
    const { trigger } = setup();
    const items = screen.getAllByRole('menuitem');
    expect(items[0]).toHaveFocus();
    fireEvent.keyDown(items[0], { key: 'ArrowUp' });
    expect(items[items.length - 1]).toHaveFocus();
    fireEvent.keyDown(items[items.length - 1], { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  test('closes on an outside press', () => {
    setup();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
