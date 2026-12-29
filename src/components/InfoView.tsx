import { links, TAGS } from '../data';
import { CourseDataType } from '../types';
import {
  AwardIcon,
  CalendarIcon,
  DocumentIcon,
  ExternalLinkIcon,
  GitHubIcon,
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
  onOpenPlanner: () => void;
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
  onOpenPlanner,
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
      <header className="info-intro">
        <h1 id="info-heading" className="info-heading">
          Linn-Mar Magnify
        </h1>
        <p className="info-summary">
          A fast, searchable course catalog and four-year planner for the{' '}
          <span className="info-nowrap">{schoolYear} Linn-Mar</span> High School
          Program of Studies.
        </p>
        <a
          href={links.congressionalAppChallenge}
          target="_blank"
          rel="noopener noreferrer"
          className="cac-link"
        >
          <AwardIcon />
          <span>2023 Congressional App Challenge Winner · IA-02</span>
        </a>
        <dl className="info-stats" aria-label="Catalog overview">
          <div className="info-stat">
            <dt>Courses</dt>
            <dd>{stats.total}</dd>
          </div>
          <div className="info-stat">
            <dt>Departments</dt>
            <dd>{stats.tags}</dd>
          </div>
          <div className="info-stat">
            <dt>AP Courses</dt>
            <dd>{stats.ap}</dd>
          </div>
          <div className="info-stat">
            <dt>Venture Strands</dt>
            <dd>{stats.venture}</dd>
          </div>
        </dl>
        <div className="info-actions">
          <button
            type="button"
            className="btn btn--primary"
            onClick={onBrowseCourses}
          >
            <SearchIcon />
            <span>Browse Courses</span>
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={onOpenPlanner}
          >
            <CalendarIcon />
            <span>Open Planner</span>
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
      <section className="info-section">
        <h2 className="info-section-title">Features</h2>
        <div className="info-section-body">
          <ul className="info-list">
            <li>
              <strong>Search:</strong> Match course titles, IDs (such as{' '}
              <code>SCI210</code>), or department names.
            </li>
            <li>
              <strong>Filter &amp; sort:</strong> Combine multiple department
              tags and sort alphabetically or by course ID.
            </li>
            <li>
              <strong>Rich course cards:</strong> View credits, length, grade
              eligibility, format, prerequisites, subsequent courses, and key
              considerations. Click to expand full descriptions in place.
            </li>
            <li>
              <strong>Direct links:</strong> Copy a shareable link from any
              course card header to jump straight to that class.
            </li>
            <li>
              <strong>Venture strands:</strong> Highlighted red-tinted cards
              bundle their included courses right inside.
            </li>
            <li>
              <strong>Four-year planner:</strong> Map out your high school
              schedule and track progress toward graduation requirements with
              live credit totals.
            </li>
            <li>
              <strong>Official PDF access:</strong> Jump directly to the
              official district Program of Studies PDF from the sidebar anytime.
            </li>
            <li>
              <strong>Built-in management:</strong> Authorized contributors can
              sign in to edit course details, keep data current, and manage the
              catalog right inside the app.
            </li>
          </ul>
        </div>
      </section>
      <section className="info-section">
        <h2 className="info-section-title">Keyboard shortcuts</h2>
        <div className="info-section-body">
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
            <li>
              <kbd>⌘ / Ctrl + P</kbd>
              <span>Print with full descriptions</span>
            </li>
          </ul>
        </div>
      </section>
      <section className="info-section">
        <h2 className="info-section-title">Data accuracy</h2>
        <div className="info-section-body">
          <div className="info-split">
            <div className="info-text">
              <p className="info-copy">
                Always verify prerequisites, credits, graduation requirements,
                and availability with the official PDF or your school counselor.
                Notice a mistake or outdated description? Send a quick note.
              </p>
            </div>
            <div className="info-actions">
              <button
                type="button"
                className="btn btn--secondary"
                onClick={onOpenContact}
              >
                <MailIcon />
                <span>Send feedback</span>
              </button>
            </div>
          </div>
        </div>
      </section>
      <section className="info-section">
        <h2 className="info-section-title">Open source</h2>
        <div className="info-section-body">
          <div className="info-split">
            <p className="info-copy">
              Magnify is open source on GitHub and built with React, TypeScript,
              and Firebase. Anyone can inspect the code, fix course data, report
              a bug, or contribute a feature.
            </p>
            <div className="info-actions">
              <a
                href={links.github}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn--primary"
              >
                <GitHubIcon />
                <span>View on GitHub</span>
              </a>
              <a
                href={links.contributingGuide}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn--secondary"
              >
                <span>Read the guide</span>
                <ExternalLinkIcon className="ext-sm" />
              </a>
            </div>
          </div>
        </div>
      </section>
      <section className="info-section">
        <h2 className="info-section-title">Created by</h2>
        <div className="info-section-body">
          <ul className="creator-list">
            {CREATORS.map((creator) => (
              <li key={creator.name} className="creator-row">
                <div className="creator-info">
                  <span className="creator-name">{creator.name}</span>
                  <span className="creator-meta">{creator.highSchool}</span>
                  <span className="creator-meta">{creator.college}</span>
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
      </section>
    </section>
  );
};
export const InfoView = memo(InfoViewComponent);
