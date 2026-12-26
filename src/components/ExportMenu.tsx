import {
  CalendarIcon,
  ChevronDownIcon,
  CopyIcon,
  DownloadIcon,
  ImageIcon,
  PrinterIcon,
} from './Icons';
import {
  FC,
  FocusEvent,
  KeyboardEvent,
  memo,
  useEffect,
  useRef,
  useState,
} from 'react';

interface ExportMenuProps {
  onExportPng?: () => void;
  onCopyPng?: () => void;
  onExportXlsx: () => void;
  onExportCalendar: () => void;
  onPrint: () => void;
}

const ExportMenuComponent: FC<ExportMenuProps> = ({
  onExportPng,
  onCopyPng,
  onExportXlsx,
  onExportCalendar,
  onPrint,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const options = [
    ...(onExportPng
      ? [{ label: 'Image (.png)', Icon: ImageIcon, onSelect: onExportPng }]
      : []),
    ...(onCopyPng
      ? [{ label: 'Copy Image', Icon: CopyIcon, onSelect: onCopyPng }]
      : []),
    { label: 'Excel (.xlsx)', Icon: DownloadIcon, onSelect: onExportXlsx },
    {
      label: 'Calendar (.ics)',
      Icon: CalendarIcon,
      onSelect: onExportCalendar,
    },
    { label: 'Print / PDF', Icon: PrinterIcon, onSelect: onPrint },
  ];

  const getItems = () =>
    Array.from(
      rootRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]'
      ) ?? []
    );

  useEffect(() => {
    if (!isOpen) return;
    getItems()[0]?.focus();
    const handlePointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setIsOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen]);

  const close = () => {
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const handleMenuKeyDown = (e: KeyboardEvent) => {
    const items = getItems();
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const targets: Record<string, number> = {
      ArrowDown: (current + 1) % items.length,
      ArrowUp: current <= 0 ? items.length - 1 : current - 1,
      Home: 0,
      End: items.length - 1,
    };
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key in targets) {
      e.preventDefault();
      items[targets[e.key]]?.focus();
    }
  };

  const handleBlur = (e: FocusEvent) => {
    if (e.relatedTarget && !rootRef.current?.contains(e.relatedTarget)) {
      setIsOpen(false);
    }
  };

  return (
    <div ref={rootRef} className="planner-export" onBlur={handleBlur}>
      <button
        ref={triggerRef}
        type="button"
        className="btn-ghost-sm planner-export-btn"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <DownloadIcon />
        <span>Export</span>
        <ChevronDownIcon />
      </button>

      {isOpen && (
        <div
          className="planner-export-menu"
          role="menu"
          aria-label="Export plan"
          tabIndex={-1}
          onKeyDown={handleMenuKeyDown}
        >
          {options.map(({ label, Icon, onSelect }) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className="planner-export-option"
              onClick={() => {
                close();
                onSelect();
              }}
            >
              <Icon />
              <span>{label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export const ExportMenu = memo(ExportMenuComponent);
