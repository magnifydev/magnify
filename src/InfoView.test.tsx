import { InfoView } from './components/InfoView';
import { links } from './data';
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';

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
      screen.getByRole('heading', { name: 'Open source' })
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
