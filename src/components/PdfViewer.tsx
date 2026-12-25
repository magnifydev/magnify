import { ExternalLinkIcon } from './Icons';
import { FC, memo } from 'react';

interface PdfViewerProps {
  pdfUrl: string;
  schoolYear: string;
}

const PdfViewerComponent: FC<PdfViewerProps> = ({ pdfUrl, schoolYear }) => {
  return (
    <section className="pdf-page" aria-label="Program of Studies PDF">
      <header className="pdf-page-head">
        <div>
          <h1 className="pdf-page-title">
            {schoolYear} Program of Studies PDF
          </h1>
          <p className="field-hint">
            Official Linn-Mar High School course catalog document
          </p>
        </div>

        <a
          href={pdfUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn--secondary pdf-open-link"
        >
          <span>Open in new tab</span>
          <ExternalLinkIcon />
        </a>
      </header>

      <div className="pdf-frame-card">
        <iframe
          src={pdfUrl}
          title={`${schoolYear} Linn-Mar Program of Studies PDF`}
          className="pdf-viewer-frame"
        />
      </div>
    </section>
  );
};

export const PdfViewer = memo(PdfViewerComponent);
