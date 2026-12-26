import { CloseIcon, LogInIcon, LogOutIcon, SearchIcon } from './Icons';
import { User } from 'firebase/auth';
import { FC, memo, useEffect, useRef } from 'react';

interface TopBarProps {
  user: User | null;
  schoolYear: string;
  searchQuery: string;
  onSearch: (query: string) => void;
  onSignIn: () => void;
  onLogoClick: () => void;
}

const TopBarComponent: FC<TopBarProps> = ({
  user,
  schoolYear,
  searchQuery,
  onSearch,
  onSignIn,
  onLogoClick,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }
      event.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <header className="topbar">
      <button
        type="button"
        className="topbar-brand"
        onClick={onLogoClick}
        aria-label="Linn-Mar Magnify"
      >
        <span className="topbar-wordmark">Linn-Mar Magnify</span>
        <span className="topbar-year">{schoolYear}</span>
      </button>

      <div className="search-field">
        <SearchIcon className="search-field-icon" />
        <input
          ref={inputRef}
          id="searchbar"
          name="search"
          type="search"
          className={`search-input ${searchQuery ? 'has-value' : ''}`}
          placeholder="Search courses..."
          aria-label="Search courses by name, ID, or department"
          autoComplete="off"
          value={searchQuery}
          onChange={(e) => onSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              if (searchQuery) onSearch('');
              else inputRef.current?.blur();
            }
          }}
        />
        {searchQuery ? (
          <button
            type="button"
            className="search-clear-btn"
            onClick={() => {
              onSearch('');
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
          >
            <CloseIcon />
          </button>
        ) : (
          <kbd className="search-kbd" aria-hidden="true">
            /
          </kbd>
        )}
      </div>

      <div className="topbar-auth">
        {user?.photoURL && (
          <img
            className="topbar-avatar"
            src={user.photoURL}
            alt={
              user.displayName ? `${user.displayName} avatar` : 'User avatar'
            }
            referrerPolicy="no-referrer"
          />
        )}
        <button
          type="button"
          className="auth-btn"
          onClick={onSignIn}
          aria-label={user ? 'Sign out' : 'Sign in'}
          title={user ? 'Sign out' : 'Sign in with Google'}
        >
          {user ? <LogOutIcon /> : <LogInIcon />}
          <span className="auth-btn-label">{user ? 'Sign Out' : 'Login'}</span>
        </button>
      </div>
    </header>
  );
};

export const TopBar = memo(TopBarComponent);
