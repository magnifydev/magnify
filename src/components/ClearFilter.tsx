import { FC, memo } from 'react';

interface ClearFilterProps {
  onClearFilters: () => void;
}

const ClearFilterComponent: FC<ClearFilterProps> = ({ onClearFilters }) => {
  return (
    <div className="empty-state">
      <h2>No matching courses</h2>
      <p>Try a different keyword or clear one of your active filters.</p>
      <button
        type="button"
        className="btn btn--primary"
        onClick={onClearFilters}
      >
        Clear filters
      </button>
    </div>
  );
};

export const ClearFilter = memo(ClearFilterComponent);
