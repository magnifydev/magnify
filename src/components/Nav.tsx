import { links } from '../data';
import {
  CalendarIcon,
  DocumentIcon,
  GitHubIcon,
  InfoIcon,
  LayoutGridIcon,
  MailIcon,
  SlidersIcon,
} from './Icons';
import {
  FC,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

export type ActiveView = 'courses' | 'planner' | 'pdf' | 'manage' | 'info';

interface NavProps {
  activeView: ActiveView;
  authLevel: number;
  onSelectView: (view: ActiveView) => void;
  onOpenContact: () => void;
}

/**
 * Single responsive navigation shell:
 * - Desktop (>= 768px): red sticky rail with a smooth sliding connected white tab
 * - Mobile (< 768px): clean bottom navigation bar with safe-area padding
 */
const NavComponent: FC<NavProps> = ({
  activeView,
  authLevel,
  onSelectView,
  onOpenContact,
}) => {
  const coursesRef = useRef<HTMLButtonElement>(null);
  const plannerRef = useRef<HTMLButtonElement>(null);
  const pdfRef = useRef<HTMLButtonElement>(null);
  const manageRef = useRef<HTMLButtonElement>(null);
  const infoRef = useRef<HTMLButtonElement>(null);
  const hasPositionedRef = useRef(false);
  const [indicator, setIndicator] = useState<{
    top: number;
    height: number;
    ready: boolean;
  }>({ top: 0, height: 56, ready: false });

  const syncIndicator = useCallback(() => {
    const activeEl =
      activeView === 'courses'
        ? coursesRef.current
        : activeView === 'planner'
        ? plannerRef.current
        : activeView === 'pdf'
        ? pdfRef.current
        : activeView === 'manage'
        ? manageRef.current
        : infoRef.current;
    if (!activeEl) return;
    const nextTop = activeEl.offsetTop;
    const nextHeight = activeEl.offsetHeight;

    if (!hasPositionedRef.current) {
      hasPositionedRef.current = true;
      setIndicator({ top: nextTop, height: nextHeight, ready: false });
      window.requestAnimationFrame(() => {
        setIndicator((prev) => (prev.ready ? prev : { ...prev, ready: true }));
      });
      return;
    }

    setIndicator((prev) =>
      prev.top === nextTop && prev.height === nextHeight && prev.ready
        ? prev
        : { top: nextTop, height: nextHeight, ready: true }
    );
  }, [activeView]);

  useLayoutEffect(() => {
    syncIndicator();
  }, [authLevel, syncIndicator]);

  useEffect(() => {
    window.addEventListener('resize', syncIndicator, { passive: true });
    return () => window.removeEventListener('resize', syncIndicator);
  }, [syncIndicator]);

  return (
    <nav className="app-nav" aria-label="Primary navigation">
      <button
        type="button"
        className="app-nav-brand"
        onClick={() => onSelectView('courses')}
        aria-label="Linn-Mar Magnify home"
        title="Linn-Mar Magnify"
      >
        <img
          src={`${process.env.PUBLIC_URL || ''}/favicon.svg`}
          alt=""
          className="app-nav-logo"
        />
      </button>

      <div className="app-nav-group">
        <span
          className={`app-nav-indicator ${indicator.ready ? 'is-ready' : ''}`}
          aria-hidden="true"
          style={{
            height: `${indicator.height}px`,
            transform: `translateY(${indicator.top}px)`,
          }}
        />

        <button
          ref={coursesRef}
          type="button"
          className={`app-nav-item ${
            activeView === 'courses' ? 'is-active' : ''
          }`}
          aria-current={activeView === 'courses' ? 'page' : undefined}
          onClick={() => onSelectView('courses')}
          title="Courses"
        >
          <LayoutGridIcon />
          <span className="app-nav-label">Courses</span>
        </button>

        <button
          ref={plannerRef}
          type="button"
          className={`app-nav-item ${
            activeView === 'planner' ? 'is-active' : ''
          }`}
          aria-current={activeView === 'planner' ? 'page' : undefined}
          onClick={() => onSelectView('planner')}
          title="4-Year Planner"
        >
          <CalendarIcon />
          <span className="app-nav-label">Planner</span>
        </button>

        <button
          ref={pdfRef}
          type="button"
          className={`app-nav-item ${activeView === 'pdf' ? 'is-active' : ''}`}
          aria-current={activeView === 'pdf' ? 'page' : undefined}
          onClick={() => onSelectView('pdf')}
          title="Official Program of Studies PDF"
        >
          <DocumentIcon />
          <span className="app-nav-label">PDF</span>
        </button>

        {authLevel === 5 && (
          <button
            ref={manageRef}
            type="button"
            className={`app-nav-item ${
              activeView === 'manage' ? 'is-active' : ''
            }`}
            aria-current={activeView === 'manage' ? 'page' : undefined}
            onClick={() => onSelectView('manage')}
            title="Catalog Studio: manage courses & updates"
          >
            <SlidersIcon />
            <span className="app-nav-label">Manage</span>
          </button>
        )}

        <button
          ref={infoRef}
          type="button"
          className={`app-nav-item ${activeView === 'info' ? 'is-active' : ''}`}
          aria-current={activeView === 'info' ? 'page' : undefined}
          onClick={() => onSelectView('info')}
          title="Info"
        >
          <InfoIcon />
          <span className="app-nav-label">Info</span>
        </button>

        <button
          type="button"
          className="app-nav-item"
          onClick={onOpenContact}
          title="Contact"
        >
          <MailIcon />
          <span className="app-nav-label">Contact</span>
        </button>

        <a
          href={links.github}
          target="_blank"
          rel="noopener noreferrer"
          className="app-nav-item app-nav-item--secondary"
          title="GitHub"
        >
          <GitHubIcon />
          <span className="app-nav-label">GitHub</span>
        </a>
      </div>
    </nav>
  );
};

export const Nav = memo(NavComponent);
