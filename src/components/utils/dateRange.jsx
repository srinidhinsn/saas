import React, { useRef } from 'react';
import HRSelect from './styles/HRSelect';

export const getDateRangeFromPreset = (preset, customFrom, customTo) => {
  const now = new Date();
  const toStr = (d) => d.toISOString().split('T')[0];
  const today = toStr(now);
  const subtractDays = (n) => { const d = new Date(now); d.setDate(d.getDate() - n); return toStr(d); };
  const subtractMonths = (n) => { const d = new Date(now); d.setMonth(d.getMonth() - n); return toStr(d); };
  switch (preset) {
    case 'today': return { from: today, to: today };
    case '1w': return { from: subtractDays(7), to: today };
    case '15d': return { from: subtractDays(15), to: today };
    case '1m': return { from: subtractMonths(1), to: today };
    case '3m': return { from: subtractMonths(3), to: today };
    case '6m': return { from: subtractMonths(6), to: today };
    case 'custom': return { from: customFrom, to: customTo };
    default: return { from: today, to: today };
  }
};

export const parseISTTimestamp = (createdAt) => {
  if (!createdAt) return 0;
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  const raw = typeof createdAt === 'string'
    ? createdAt.replace(' ', 'T').split('.')[0]
    : String(createdAt);
  const hasZone = raw.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(raw);
  return hasZone
    ? new Date(raw).getTime()
    : new Date(raw + 'Z').getTime() - IST_OFFSET_MS;
};

const DATE_PRESET_OPTIONS = [
  { value: 'today', label: 'Today' },
  { value: '1w', label: 'Last 1 Week' },
  { value: '15d', label: 'Last 15 Days' },
  { value: '1m', label: 'Last 1 Month' },
  { value: '3m', label: 'Last 3 Months' },
  { value: '6m', label: 'Last 6 Months' },
  { value: 'custom', label: 'Custom Range' },
];

// From / To date inputs shared by both designs (only the wrapper class differs)
const CustomDateInputs = ({ wrapperClass, customFrom, setCustomFrom, customTo, setCustomTo, customFromRef, customToRef }) => {
  const todayDate = new Date().toISOString().split('T')[0];

  return (
    <>
      <div className={`${wrapperClass} min-w-[145px]`}>
        <label className="ui-filter-label">From Date</label>
        <input
          ref={customFromRef}
          type="date"
          value={customFrom}
          max={customTo}
          onChange={e => { setCustomFrom(e.target.value); setTimeout(() => customToRef.current?.showPicker?.(), 50); }}
          className="ui-filter-control"
        />
      </div>

      <div className={`${wrapperClass} min-w-[145px]`}>
        <label className="ui-filter-label">To Date</label>
        <input
          ref={customToRef}
          type="date"
          value={customTo}
          min={customFrom}
          max={todayDate}
          onChange={e => setCustomTo(e.target.value)}
          className="ui-filter-control"
        />
      </div>
    </>
  );
};

// Design 1: native <select> inside a ui-btn box
export const DateRangeFilterSelect = ({ datePreset, setDatePreset, customFrom, setCustomFrom, customTo, setCustomTo }) => {
  const customFromRef = useRef(null);
  const customToRef = useRef(null);

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="ui-btn min-w-[125px]">
        <select
          value={datePreset}
          onChange={e => {
            const val = e.target.value;
            setDatePreset(val);
            if (val === 'custom') setTimeout(() => customFromRef.current?.showPicker?.(), 50);
          }}
          className="ui-filter-control cursor-pointer appearance-none p-2">
          {DATE_PRESET_OPTIONS.map(opt => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      </div>

      {datePreset === 'custom' && (
        <CustomDateInputs
          wrapperClass="ui-btn"
          customFrom={customFrom}
          setCustomFrom={setCustomFrom}
          customTo={customTo}
          setCustomTo={setCustomTo}
          customFromRef={customFromRef}
          customToRef={customToRef}
        />
      )}
    </div>
  );
};

// Design 2: HRSelect with a "Date Range" label
export const DateRangeFilterHR = ({ datePreset, setDatePreset, customFrom, setCustomFrom, customTo, setCustomTo }) => {
  const customFromRef = useRef(null);
  const customToRef = useRef(null);

  return (
    <div className="flex flex-wrap items-end gap-2">
      <HRSelect
        label="Date Range"
        align="right"
        className="min-w-[125px]"
        value={datePreset}
        options={DATE_PRESET_OPTIONS}
        onChange={(val) => {
          setDatePreset(val);
          if (val === 'custom') setTimeout(() => customFromRef.current?.showPicker?.(), 50);
        }}
      />

      {datePreset === 'custom' && (
        <CustomDateInputs
          wrapperClass="ui-filter"
          customFrom={customFrom}
          setCustomFrom={setCustomFrom}
          customTo={customTo}
          setCustomTo={setCustomTo}
          customFromRef={customFromRef}
          customToRef={customToRef}
        />
      )}
    </div>
  );
};

// Pick a design per page with the `variant` prop: "select" (design 1) or "hr" (design 2)
export const DateRangeFilter = ({ variant = 'select', ...props }) =>
  variant === 'hr' ? <DateRangeFilterHR {...props} /> : <DateRangeFilterSelect {...props} />;