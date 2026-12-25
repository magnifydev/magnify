import { links, TAGS } from '../data';
import { CourseDataType } from '../types';
import {
  AwardIcon,
  DocumentIcon,
  ExternalLinkIcon,
  LinkedInIcon,
  MailIcon,
  SearchIcon,
} from './Icons';
import { FC, memo, useMemo } from 'react';

interface InfoViewProps {
  courseData: CourseDataType;
  schoolYear: string;
  pdfUrl: string;
  tagCount?: number;
  onBrowseCourses: () => void;
  onOpenContact: () => void;
}

const CREATORS = [
  {
    name: 'Varun Pradeep',
    highSchool: 'Linn-Mar Class of 2025',
    college: "University of California, Irvine '29",
    linkedin: links.varunLinkedin,
  },
  {
    name: 'Erich Nguyen',
    highSchool: 'Linn-Mar Class of 2026',
    college: "Johns Hopkins University '30",
    linkedin: links.erichLinkedin,
  },
] as const;

const InfoViewComponent: FC<InfoViewProps> = ({
  courseData,
  schoolYear,
  pdfUrl,
  tagCount,
  onBrowseCourses,
  onOpenContact,
}) => {
  const stats = useMemo(() => {
    const courses = Object.values(courseData);
    return {
      total: courses.length,
      tags: tagCount ?? TAGS.length,
      ap: courses.filter((c) => c.tags?.includes('Advanced Placement')).length,
      venture: courses.filter((c) => c.tags?.includes('Venture')).length,
    };
  }, [courseData, tagCount]);

  return (
    <section className="info-page" aria-labelledby="info-heading">
      <header className="info-lead">
        <a
          href={links.congressionalAppChallenge}
          target="_blank"
          rel="noopener noreferrer"
          className="cac-link"
        >
          <AwardIcon />
          <span>2023 Congressional App Challenge Winner · IA-02</span>
          <ExternalLinkIcon className="ext-sm" />
        </a>

        <h1 id="info-heading" className="info-heading">
          Linn-Mar Magnify
        </h1>
        <p className="info-summary">
          A fast, searchable catalog for the {schoolYear} Linn-Mar High School
          Program of Studies.
        </p>

        <div className="info-cta-row">
          <button
            type="button"
            className="btn btn--primary"
            onClick={onBrowseCourses}
          >
            <SearchIcon />
            <span>Browse Courses</span>
          </button>
          <a
            href={pdfUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn--secondary"
          >
            <DocumentIcon />
            <span>Official PDF</span>
            <ExternalLinkIcon className="ext-sm" />
          </a>
        </div>
      </header>

      <dl className="info-stats" aria-label="Catalog overview">
        <div className="info-stat">
          <dd>{stats.total}</dd>
          <dt>Courses</dt>
        </div>
        <div className="info-stat">
          <dd>{stats.tags}</dd>
          <dt>Departments</dt>
        </div>
        <div className="info-stat">
          <dd>{stats.ap}</dd>
          <dt>AP Courses</dt>
        </div>
        <div className="info-stat">
          <dd>{stats.venture}</dd>
          <dt>Venture Strands</dt>
        </div>
      </dl>

      <div className="info-panels">
        <article className="info-panel">
          <h2 className="info-panel-title">Using the catalog</h2>
          <div className="info-panel-body">
            <ul className="info-bullets">
              <li>
                <strong>Search:</strong> Match course titles, IDs (such as{' '}
                <code>SCI210</code>), or department names.
              </li>
              <li>
                <strong>Filter &amp; sort:</strong> Combine multiple department
                tags and sort alphabetically or by course ID.
              </li>
              <li>
                <strong>Direct links:</strong> Copy a shareable link from any
                course card header to jump straight to that class.
              </li>
              <li>
                <strong>Venture strands:</strong> Highlighted red-tinted cards
                bundle their included courses right inside.
              </li>
            </ul>
          </div>
          <div className="info-panel-foot">
            <button
              type="button"
              className="text-action"
              onClick={onBrowseCourses}
            >
              Go to course catalog →
            </button>
          </div>
        </article>

        <article className="info-panel">
          <h2 className="info-panel-title">Keyboard shortcuts</h2>
          <div className="info-panel-body">
            <ul className="info-kbd-list">
              <li>
                <kbd>/</kbd>
                <span>Focus search from anywhere</span>
              </li>
              <li>
                <kbd>Esc</kbd>
                <span>Clear search or close a dialog</span>
              </li>
              <li>
                <kbd>⌘ / Ctrl + ↵</kbd>
                <span>Save edits in the course editor</span>
              </li>
              <li>
                <kbd>Wheel</kbd>
                <span>Scroll horizontally across tags</span>
              </li>
            </ul>
          </div>
          <div className="info-panel-foot">
            <span className="info-foot-note">
              Print view expands descriptions automatically.
            </span>
          </div>
        </article>

        <article className="info-panel">
          <h2 className="info-panel-title">Created by</h2>
          <div className="info-panel-body">
            <ul className="creator-list">
              {CREATORS.map((creator) => (
                <li key={creator.name} className="creator-row">
                  <div className="creator-info">
                    <span className="creator-name">{creator.name}</span>
                    <span className="creator-meta">
                      {creator.highSchool} · {creator.college}
                    </span>
                  </div>
                  <a
                    href={creator.linkedin}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="creator-linkedin"
                    aria-label={`${creator.name} on LinkedIn`}
                    title="LinkedIn"
                  >
                    <LinkedInIcon />
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div className="info-panel-foot">
            <a
              href={links.congressionalAppChallenge}
              target="_blank"
              rel="noopener noreferrer"
              className="text-action"
            >
              Congressional App Challenge page →
            </a>
          </div>
        </article>

        <article className="info-panel">
          <h2 className="info-panel-title">Data accuracy</h2>
          <div className="info-panel-body">
            <p className="info-copy">
              Course information reflects the {schoolYear} Linn-Mar High School
              Program of Studies. Always verify prerequisites, credits, and
              availability with the official PDF or your school counselor.
            </p>
            <p className="info-copy info-copy--muted">
              Notice a mistake or outdated description? Send a quick note via
              the contact form.
            </p>
          </div>
          <div className="info-panel-foot">
            <button
              type="button"
              className="text-action"
              onClick={onOpenContact}
            >
              <MailIcon />
              <span>Send feedback</span>
            </button>
          </div>
        </article>
      </div>
    </section>
  );
};

export const InfoView = memo(InfoViewComponent);
