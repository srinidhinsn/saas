import { useEffect, useRef, useState } from 'react';

export default function HRSelect({ label, value, options, onChange, disabled = false, className = '', align = 'left' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const chosen = options.find(o => o.value === value)?.label ?? (value === 'all' ? 'All' : value);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div ref={ref} className={`ui-filter ui-select ${className}`}>
      <small className="ui-filter-label">{label}</small>
      <button type="button" className="ui-filter-control ui-select-trigger" disabled={disabled} aria-expanded={open} onClick={() => setOpen(!open)}>
        {chosen}<span className="ui-select-arrow">▾</span>
      </button>
      {open && !disabled && (
        <div className={`ui-select-menu ${align === 'right' ? 'ui-select-menu-right' : ''}`} role="listbox">
          {options.map(o => (
            <button type="button" role="option" aria-selected={value === o.value} key={o.value}
              className={`ui-select-option ${value === o.value ? 'ui-select-option-active' : ''}`}
              onClick={() => { onChange(o.value); setOpen(false); }}>{o.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}