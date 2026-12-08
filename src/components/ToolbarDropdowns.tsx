import React, { useEffect, useRef, useState } from 'react';
import { Filter, FileSpreadsheet, Printer } from 'lucide-react';

interface FilterToggleButtonProps {
  isOpen: boolean;
  activeCount: number;
  onToggle: () => void;
  onReset?: () => void;
  label?: string;
}

export const FilterToggleButton: React.FC<FilterToggleButtonProps> = ({
  isOpen,
  activeCount,
  onToggle,
  onReset,
  label = 'Bộ lọc',
}) => {
  const isHighlighted = isOpen || activeCount > 0;
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
      <button
        type="button"
        onClick={onToggle}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          height: '36px',
          padding: '0 13px',
          borderRadius: '9px',
          border: isHighlighted ? '1.5px solid #2563eb' : '1.5px solid #cbd5e1',
          backgroundColor: isHighlighted ? '#eff6ff' : '#ffffff',
          color: isHighlighted ? '#1d4ed8' : '#334155',
          fontWeight: 700,
          fontSize: '0.83rem',
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        <Filter size={15} />
        <span>
          {label}
          {activeCount > 0 ? ` (${activeCount})` : ''}
        </span>
        <span style={{ fontSize: '0.68rem', marginLeft: '2px' }}>{isOpen ? '▲' : '▼'}</span>
      </button>

      {activeCount > 0 && onReset && (
        <button
          type="button"
          onClick={onReset}
          style={{
            height: '36px',
            padding: '0 10px',
            borderRadius: '9px',
            border: '1px solid #fecaca',
            backgroundColor: '#fef2f2',
            color: '#dc2626',
            fontWeight: 600,
            fontSize: '0.78rem',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          ✕ Xóa lọc
        </button>
      )}
    </div>
  );
};

interface FilterDropdownPanelProps {
  children: React.ReactNode;
}

export const FilterDropdownPanel: React.FC<FilterDropdownPanelProps> = ({ children }) => (
  <div
    style={{
      width: '100%',
      padding: '12px 14px',
      borderRadius: '12px',
      backgroundColor: '#f8fafc',
      border: '1px solid #cbd5e1',
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
      gap: '10px',
      boxSizing: 'border-box',
    }}
  >
    {children}
  </div>
);

export interface ExportMenuItem {
  label: string;
  onClick: () => void;
  icon?: 'print' | 'excel';
  color?: string;
}

interface ExportDropdownButtonProps {
  items: ExportMenuItem[];
  label?: string;
}

export const ExportDropdownButton: React.FC<ExportDropdownButtonProps> = ({
  items,
  label = 'In / Xuất',
}) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  if (!items || items.length === 0) return null;

  return (
    <div ref={wrapRef} style={{ position: 'relative', flexShrink: 0 }}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          height: '36px',
          padding: '0 13px',
          borderRadius: '9px',
          border: '1.5px solid #bbf7d0',
          backgroundColor: '#f0fdf4',
          color: '#15803d',
          fontWeight: 700,
          fontSize: '0.83rem',
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        <FileSpreadsheet size={15} />
        <span>{label}</span>
        <span style={{ fontSize: '0.68rem' }}>{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            right: 0,
            minWidth: '190px',
            backgroundColor: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '10px',
            boxShadow: '0 10px 25px rgba(15, 23, 42, 0.14)',
            padding: '6px',
            zIndex: 90,
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
          }}
        >
          {items.map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                width: '100%',
                padding: '8px 10px',
                borderRadius: '7px',
                border: 'none',
                backgroundColor: 'transparent',
                color: item.color || (item.icon === 'excel' ? '#15803d' : '#334155'),
                fontWeight: 600,
                fontSize: '0.84rem',
                cursor: 'pointer',
                textAlign: 'left',
                whiteSpace: 'nowrap',
              }}
            >
              {item.icon === 'print' && <Printer size={15} style={{ color: '#2563eb' }} />}
              {item.icon === 'excel' && <FileSpreadsheet size={15} style={{ color: '#16a34a' }} />}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
