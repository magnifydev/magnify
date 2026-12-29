import {
  CalendarIcon,
  DocumentIcon,
  InfoIcon,
  LayoutGridIcon,
  SlidersIcon,
} from './Icons';
import { InstallAppButton } from './InstallAppButton';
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
  onNotify: (message: string, isError?: boolean) => void;
}

/**
 * Single responsive navigation shell:
 * - Desktop (>= 768px): red sticky rail with a smooth sliding connected white tab
 * - Mobile (< 768px): floating bottom pill that collapses into the Magnify logo on scroll down
 */
const NavComponent: FC<NavProps> = ({
  activeView,
  authLevel,
  onSelectView,
  onNotify,
}) => {
  const coursesRef = useRef<HTMLButtonElement>(null);
  const plannerRef = useRef<HTMLButtonElement>(null);
  const pdfRef = useRef<HTMLButtonElement>(null);
  const manageRef = useRef<HTMLButtonElement>(null);
  const infoRef = useRef<HTMLButtonElement>(null);
  const hasPositionedRef = useRef(false);
  const lastScrollYRef = useRef(0);
  const lastWidthRef = useRef(
    typeof window !== 'undefined' ? window.innerWidth : 0
  );
  const resizeTimerRef = useRef<number | null>(null);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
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
    const handleResize = () => {
      // Ignore vertical-only resizes (e.g. iOS Safari's address bar collapsing on scroll)
      // so scroll-collapse transitions are not cancelled mid-flight.
      const nextWidth = window.innerWidth;
      if (nextWidth !== lastWidthRef.current) {
        lastWidthRef.current = nextWidth;
        setIsResizing(true);
        if (resizeTimerRef.current !== null) {
          window.clearTimeout(resizeTimerRef.current);
        }
        resizeTimerRef.current = window.setTimeout(() => {
          resizeTimerRef.current = null;
          setIsResizing(false);
        }, 150);
        if (nextWidth >= 540) {
          setIsCollapsed(false);
        }
      }
      syncIndicator();
    };
    window.addEventListener('resize', handleResize, { passive: true });
    return () => {
      window.removeEventListener('resize', handleResize);
      if (resizeTimerRef.current !== null) {
        window.clearTimeout(resizeTimerRef.current);
      }
    };
  }, [syncIndicator]);

  useEffect(() => {
    setIsCollapsed(false);
  }, [activeView]);

  useEffect(() => {
    let rafId: number | null = null;
    lastScrollYRef.current = window.scrollY;
    const update = () => {
      rafId = null;
      if (window.innerWidth >= 540) {
        setIsCollapsed(false);
        return;
      }
      const maxScroll = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );
      const y = Math.min(Math.max(0, window.scrollY), maxScroll);
      const delta = y - lastScrollYRef.current;
      if (y <= 40 || delta < -12) {
        setIsCollapsed(false);
      } else if (y > 80 && delta > 12) {
        setIsCollapsed(true);
      }
      lastScrollYRef.current = y;
    };
    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <nav
      className={`app-nav ${isCollapsed ? 'is-collapsed' : ''} ${
        isResizing ? 'is-resizing' : ''
      }`}
      aria-label="Primary navigation"
    >
      <button
        type="button"
        className="app-nav-brand"
        onClick={() => {
          if (isCollapsed) setIsCollapsed(false);
          else onSelectView('courses');
        }}
        aria-label={isCollapsed ? 'Expand navigation' : 'Linn-Mar Magnify home'}
        aria-expanded={isCollapsed ? false : undefined}
        title={isCollapsed ? 'Expand navigation' : 'Linn-Mar Magnify'}
      >
        <img
          src={`${process.env.PUBLIC_URL || ''}/favicon.svg`}
          alt=""
          className="app-nav-logo"
        />
      </button>

      <div className="app-nav-collapse">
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
            className={`app-nav-item ${
              activeView === 'pdf' ? 'is-active' : ''
            }`}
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
            className={`app-nav-item ${
              activeView === 'info' ? 'is-active' : ''
            }`}
            aria-current={activeView === 'info' ? 'page' : undefined}
            onClick={() => onSelectView('info')}
            title="Info"
          >
            <InfoIcon />
            <span className="app-nav-label">Info</span>
          </button>

          <InstallAppButton onNotify={onNotify} />
        </div>
      </div>
    </nav>
  );
};

export const Nav = memo(NavComponent);
