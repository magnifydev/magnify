import { InfoView } from './components/InfoView';
import { links } from './data';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';

describe('InfoView contribute section', () => {
  test('links to the repository and the contributing guide', () => {
    render(
      <InfoView
        courseData={{}}
        schoolYear="2027-2028"
        pdfUrl="https://example.com/program.pdf"
        onBrowseCourses={jest.fn()}
        onOpenPlanner={jest.fn()}
        onOpenContact={jest.fn()}
      />
    );

    expect(
      screen.getByRole('heading', { name: 'Contribute to Magnify' })
    ).toBeInTheDocument();
    const repo = screen.getByRole('link', { name: 'View on GitHub' });
    const guide = screen.getByRole('link', { name: 'Read the guide' });

    expect(repo).toHaveAttribute('href', links.github);
    expect(guide).toHaveAttribute('href', links.contributingGuide);
    for (const link of [repo, guide]) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
  });
});

describe('InfoView task rows', () => {
  test.each([
    [/Browse courses/, 'onBrowseCourses'],
    [/Plan four years/, 'onOpenPlanner'],
    [/Report a mistake/, 'onOpenContact'],
  ] as const)('%s runs its action', (name, handler) => {
    const handlers = {
      onBrowseCourses: jest.fn(),
      onOpenPlanner: jest.fn(),
      onOpenContact: jest.fn(),
    };
    render(
      <InfoView
        courseData={{}}
        schoolYear="2027-2028"
        pdfUrl="https://example.com/program.pdf"
        {...handlers}
      />
    );
    fireEvent.click(screen.getByRole('button', { name }));
    expect(handlers[handler]).toHaveBeenCalledTimes(1);
  });
});
