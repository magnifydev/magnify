import { FC } from 'react';
import { BarLoader } from 'react-spinners';

interface LoaderProps {
  label?: string;
}

export const Loader: FC<LoaderProps> = ({ label = 'Loading…' }) => {
  return (
    <div className="catalog-loader" role="status" aria-live="polite">
      <BarLoader color="#cb2036" width={140} aria-label={label} />
      <span className="catalog-loader-text">{label}</span>
    </div>
  );
};
