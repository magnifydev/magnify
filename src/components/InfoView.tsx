import { links, TAGS } from '../data';
import { CourseDataType } from '../types';
import {
  AwardIcon,
  CalendarIcon,
  ChevronRightIcon,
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
      <div className="info-card info-lead">
        <header className="info-intro">
          <h1 id="info-heading" className="info-heading">
            Linn-Mar Magnify
          </h1>
          <p className="info-summary">
            A fast, searchable catalog for the{' '}
            <span className="info-nowrap">{schoolYear} Linn-Mar</span> High
            School Program of Studies.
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
        </header>
        <ul className="info-tasks" aria-label="What you can do">
          <li>
            <button
              type="button"
              onClick={onBrowseCourses}
              className="info-task"
            >
              <SearchIcon />
              <span className="info-task-text">
                <span className="info-task-title">Browse courses</span>
                <span className="info-task-desc">
                  Search and filter every class.
                </span>
              </span>
              <ChevronRightIcon className="info-task-end" />
            </button>
          </li>
          <li>
            <button type="button" onClick={onOpenPlanner} className="info-task">
              <CalendarIcon />
              <span className="info-task-text">
                <span className="info-task-title">Plan four years</span>
                <span className="info-task-desc">
                  Build a schedule for grades 9 to 12.
                </span>
              </span>
              <ChevronRightIcon className="info-task-end" />
            </button>
          </li>
          <li>
            <a
              href={pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="info-task"
            >
              <DocumentIcon />
              <span className="info-task-text">
                <span className="info-task-title">Read the official PDF</span>
                <span className="info-task-desc">
                  Verify prerequisites, credits, and availability here or with
                  your school counselor.
                </span>
              </span>
              <ExternalLinkIcon className="info-task-end" />
            </a>
          </li>
          <li>
            <button type="button" onClick={onOpenContact} className="info-task">
              <MailIcon />
              <span className="info-task-text">
                <span className="info-task-title">Report a mistake</span>
                <span className="info-task-desc">
                  Send a quick note about an error or outdated description.
                </span>
              </span>
              <ChevronRightIcon className="info-task-end" />
            </button>
          </li>
        </ul>
      </div>
      <article className="info-card info-contribute">
        <div className="info-text">
          <h2 className="info-card-title">Contribute to Magnify</h2>
          <p className="info-copy">
            Magnify is built with React, TypeScript, and Firebase. Fix course
            data, report a bug, or build a feature. A maintainer reviews every
            pull request.
          </p>
        </div>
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
      </article>
      <article className="info-card">
        <h2 className="info-card-title">Using the catalog</h2>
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
        <ul className="info-list">
          <li>
            <strong>Search:</strong> Match course titles, IDs (such as{' '}
            <code>SCI210</code>), or department names.
          </li>
          <li>
            <strong>Filter &amp; sort:</strong> Combine multiple department tags
            and sort alphabetically or by course ID.
          </li>
          <li>
            <strong>Direct links:</strong> Copy a shareable link from any course
            card header to jump straight to that class.
          </li>
          <li>
            <strong>Venture strands:</strong> Highlighted red-tinted cards
            bundle their included courses right inside.
          </li>
        </ul>
      </article>
      <div className="info-columns">
        <article className="info-card">
          <h2 className="info-card-title">Keyboard shortcuts</h2>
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
        </article>
        <article className="info-card">
          <h2 className="info-card-title">Created by</h2>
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
        </article>
      </div>
    </section>
  );
};
export const InfoView = memo(InfoViewComponent);
