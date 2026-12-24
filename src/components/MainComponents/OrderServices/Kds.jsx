import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import axios from 'axios';
import { useClientPreferences } from '../../utils/Preferences/useClientPreferences';
import { toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { FaCheckCircle, FaClock, FaHourglassHalf, FaConciergeBell } from 'react-icons/fa';
import { Filter, Clock, Users, User, Package, Truck, Trash2, BarChart2, X, ChevronRight, Calendar, RotateCcw, LayoutGrid, ListChecks, Store } from 'lucide-react';
import { menuCache } from '../../utils/Menu-utils/menuCache';
import { parseISTTimestamp, getDateRangeFromPreset, DateRangeFilter } from '../../utils/dateRange';
import { isPackagingMenuRecord } from '../../utils/Menu-utils/menuUtils';
import { returnRentalItems } from '../../utils/Menu-utils/rentalReturn';
import HRSelect from '../../utils/styles/HRSelect';
// ─── Constants ─────────────────────────────────────────────────────────────────


// ─── Dynamic Configuration ─────────────────────────────────────────────────────

const KDS_CONFIG = {
  FILTERS: {
    ALL: 'ALL',
    DINEIN: 'DINEIN',
    WALKIN: 'WALKIN',
    TAKEAWAY: 'TAKEAWAY',
    DELIVERY: 'DELIVERY',
  },

  STATUS: {
    PENDING: 'pending',
    PREPARING: 'preparing',
    SERVED: 'served',
    READY: 'ready',
    CANCELLED: 'cancelled',
  },

  POLL_INTERVAL_MS: 10000,

  DATE_FORMAT: 'en-CA',

  DEFAULT_TABLE_PREFIX: 'T-',

  DEFAULT_UNKNOWN_LABEL: 'Unknown',
  // The category_id value used in your menu data to identify combo items
  COMBO_CATEGORY_ID: 'Combos',
};

const ORDER_FILTER_OPTIONS = [
  { key: KDS_CONFIG.FILTERS.ALL, label: 'All Orders', Icon: Filter },
  { key: KDS_CONFIG.FILTERS.DINEIN, label: 'Dine-In', Icon: Users },
  { key: KDS_CONFIG.FILTERS.WALKIN, label: 'Walk-In', Icon: User },
  { key: KDS_CONFIG.FILTERS.TAKEAWAY, label: 'Takeaway', Icon: Package },
  { key: KDS_CONFIG.FILTERS.DELIVERY, label: 'Delivery', Icon: Truck },
];

const STATUS_FILTER_OPTIONS = [
  { key: 'ALL', label: 'All Status' },
  { key: KDS_CONFIG.STATUS.PENDING, label: 'Pending' },
  { key: KDS_CONFIG.STATUS.PREPARING, label: 'Preparing' },
  { key: KDS_CONFIG.STATUS.READY, label: 'Ready' },
  { key: KDS_CONFIG.STATUS.SERVED, label: 'Served' },
];

const VIEWS = { ORDER: 'order', ITEM: 'item', COUNTER: 'counter' };

const VIEW_TABS = [
  { key: VIEWS.ORDER, label: 'Order View', Icon: LayoutGrid },
  { key: VIEWS.ITEM, label: 'Item View', Icon: ListChecks },
  { key: VIEWS.COUNTER, label: 'Counter View', Icon: Store },
];

// Top-edge colour of an order card = order status (same tokens as the floor view)
const STATUS_BAR = {
  pending: 'border-t-status-pending',
  preparing: 'border-t-status-preparing',
  ready: 'border-t-status-ready',
  served: 'border-t-status-served',
};

const ORDER_STATUS_BAR = {
  pending: { bar: 'border-t-status-pending', dot: 'bg-status-pending' },
  preparing: { bar: 'border-t-status-preparing', dot: 'bg-status-preparing' },
  ready: { bar: 'border-t-status-ready', dot: 'bg-status-ready' },
  served: { bar: 'border-t-status-served', dot: 'bg-status-served' },
  cancelled: { bar: 'border-t-gray-300', dot: 'bg-gray-300' },
};

const INVENTORY_API = import.meta.env.VITE_API_INVENTORY_SERVICE_URL;
const COUNTER_ROOT = import.meta.env.VITE_MENU_COUNTER;
const CATEGORY_ROOT = import.meta.env.VITE_MENU_DEFAULT_ROOT;

// ─── Elapsed time helper ───────────────────────────────────────────────────────

const calculateElapsedTime = (createdAt) => {
  if (!createdAt) return null;

  const diffMs = Date.now() - parseISTTimestamp(createdAt);
  if (diffMs < 0) return '0m';

  const totalSeconds = Math.floor(diffMs / 1000);
  const totalMinutes = Math.floor(totalSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (totalSeconds < 60) return '< 1m';
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${totalMinutes}m`;
};
const formatRentedDate = (createdAt) => {
  if (!createdAt) return '—';
  const d = new Date(parseISTTimestamp(createdAt));
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const calculateAgingDays = (createdAt) => {
  if (!createdAt) return 0;
  const diffMs = Date.now() - parseISTTimestamp(createdAt);
  if (diffMs < 0) return 0;
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
};

const getRentalTier = (menuRecord) => {
  if (!menuRecord || !Array.isArray(menuRecord.recipe) || menuRecord.recipe.length === 0) return null;
  const tier = menuRecord.recipe[0];
  if (!tier) return null;
  const days = Number(tier.days) || 0;
  const hours = Number(tier.hours) || 0;
  const minutes = Number(tier.minutes) || 0;
  if (days === 0 && hours === 0 && minutes === 0) return null;
  return { days, hours, minutes, label: tier.label || '' };
};

const computeDueTimestamp = (createdAt, tier) => {
  if (!createdAt || !tier) return null;
  const start = parseISTTimestamp(createdAt);
  const durationMs = ((tier.days * 24 + tier.hours) * 60 + tier.minutes) * 60 * 1000;
  return start + durationMs;
};

const formatDurationDDMM = (totalMs) => {
  const totalMinutes = Math.max(0, Math.floor(totalMs / 60000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${days}d ${pad(hours)}:${pad(minutes)}`;
};
const deriveStatus = (items) => {
  const { PENDING, PREPARING, READY, SERVED } = KDS_CONFIG.STATUS;
  const activeItems = (items || []).filter((item) => {
    const status = String(item?.status || '').toLowerCase();
    return status !== KDS_CONFIG.STATUS.CANCELLED;
  });

  if (!activeItems.length) return PENDING;
  if (activeItems.every((i) => i.status === SERVED)) return SERVED;
  if (activeItems.some((i) => i.status === PENDING)) return PENDING;
  if (activeItems.some((i) => i.status === PREPARING)) return PREPARING;
  if (activeItems.every((i) => i.status === READY)) return READY;
  return READY;
};

const isCancelledStatus = (status) => {
  const normalized = String(status || '').toLowerCase();
  return normalized === KDS_CONFIG.STATUS.CANCELLED;
};
const isServedLikeStatus = (status) => {
  const normalized = String(status || '').trim().toLowerCase();
  return normalized === KDS_CONFIG.STATUS.SERVED || normalized.includes('return');
};

// Order mode of a card: the order's own `mode` when the backend sends it,
// otherwise inferred from the table name (Walk-in / Takeaway / Delivery tables).
const getOrderMode = (card, tablesMap) => {
  const { WALKIN, TAKEAWAY, DELIVERY, DINEIN } = KDS_CONFIG.FILTERS;
  const clean = (v) => String(v || '').toLowerCase().replace(/[^a-z]/g, '');
  const mode = clean(card.mode);
  if (mode.includes('walk')) return WALKIN;
  if (mode.includes('take')) return TAKEAWAY;
  if (mode.includes('deliver')) return DELIVERY;
  if (mode.includes('dine')) return DINEIN;
  const table = clean(tablesMap[card.table_id]);
  if (table.includes('walk')) return WALKIN;
  if (table.includes('takeaway')) return TAKEAWAY;
  if (table.includes('deliver')) return DELIVERY;
  return DINEIN;
};

// Status shown for a card: "ready" once every item is ready/served (same rule as the card's top bar)
const getCardStatus = (card) => {
  const { READY, SERVED } = KDS_CONFIG.STATUS;
  if (card.items?.length > 0 && card.items.every((i) => i.status === SERVED)) return SERVED;
  const allReady =
    card.items?.length > 0 &&
    card.items.every((i) => i.status === READY || i.status === SERVED) &&
    !card.items.every((i) => i.status === SERVED);
  return allReady ? READY : card.status;
};

// ─── Derive card-level status from its items ───────────────────────────────────
const minutesElapsed = (createdAt) => {
  if (!createdAt) return 0;
  return Math.floor((Date.now() - parseISTTimestamp(createdAt)) / 60000);
};

// ─── Helper: is this order item a combo? ──────────────────────────────────────
// Requires BOTH category_id === 'Combos' AND line_item_id present.
// Addons also carry line_item_id so checking only line items is not enough.

const isComboItem = (orderItem, menuRecord) => {
  if (!menuRecord) return false;

  // Check category_id contains 'combo' anywhere (case-insensitive)
  const categoryId = String(menuRecord.category_id || '').toLowerCase();
  const categoryName = String(menuRecord.category_name || '').toLowerCase();

  const isComboCategory = categoryId.includes('combo') || categoryName.includes('combo');

  const hasLineItems =
    Array.isArray(menuRecord.line_item_id) && menuRecord.line_item_id.length > 0;

  return isComboCategory && hasLineItems;
};

// ─── Shared aggregation logic ──────────────────────────────────────────────────
// Groups active (not served / cancelled) items by name. `predicate` lets the
// counter view reuse this for each counter.

const buildItemEntries = (cards, tablesMap, predicate = () => true) => {
  const aggregateMap = {};

  cards.forEach((card) => {
    const tableLabel =
      tablesMap[card.table_id] || `${KDS_CONFIG.DEFAULT_TABLE_PREFIX}${card.table_id}`;
    (card.items || []).forEach((item) => {
      if (item.status === KDS_CONFIG.STATUS.SERVED || isCancelledStatus(item.status)) return;
      if (!predicate(item)) return;
      const name = item.item_name || 'Unnamed';
      if (!aggregateMap[name]) aggregateMap[name] = { totalQty: 0, orders: [] };
      aggregateMap[name].totalQty += item.quantity || 1;
      aggregateMap[name].orders.push({
        tableLabel,
        dineinOrderId: card.dinein_order_id,
        qty: item.quantity || 1,
        createdAt: card.created_at,
        cardId: card.card_id,
        itemStatus: item.status,
      });
    });
  });

  const entries = Object.entries(aggregateMap).sort((a, b) => b[1].totalQty - a[1].totalQty);
  entries.forEach(([, data]) => {
    data.orders.sort(
      (a, b) => parseISTTimestamp(a.createdAt || 0) - parseISTTimestamp(b.createdAt || 0)
    );
  });
  return entries;
};

// ─── ItemCard — one card per item, same structure as KitchenCard ───────────────

const ItemCard = ({ itemName, data }) => {
  const orderCount = data.orders.length;

  return (
    <div className="flex flex-col overflow-hidden ui-card">

      {/* ── Card header ── */}
      <div className="flex items-center justify-between px-3 pt-2.5 pb-1">
        <div className="flex items-center justify-between w-full gap-3">
          <span className="text-body-sm font-bold text-brand-dark truncate" title={itemName}>
            {itemName}
          </span>
          <span className="text-kpi text-brand-dark flex-shrink-0">× {data.totalQty}</span>
        </div>
      </div>

      {/* ── Card body — order list ── */}
      <div className="px-3 py-2 space-y-2 flex-1">
        {data.orders.map((ord, idx) => (
          <div key={`${ord.cardId}-${idx}`} className="flex flex-col w-full rounded-button-sm">
            <div className="flex items-center justify-between w-full">
              <span className="font-semibold text-ui text-ink">
                <span className="mr-1">{ord.qty} x</span>
                <span>{ord.tableLabel}</span>
                <span className="text-ui-sm ml-2 text-ink-muted">#{ord.dineinOrderId}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-micro font-bold px-2 py-0.5 rounded-badge bg-brand-light text-brand-dark border border-brand-line">
                <span
                  className={`h-1.5 w-1.5 rounded-badge
                    ${ord.itemStatus === 'ready' ? 'bg-status-ready' :
                      ord.itemStatus === 'preparing' ? 'bg-status-preparing' :
                        'bg-status-pending'}`}
                />
                {ord.itemStatus}
              </span>
            </div>
            <div className="mt-0.5 flex items-center justify-between text-micro text-ink-muted">
              <span>{calculateElapsedTime(ord.createdAt)} ago</span>
              <span className="font-semibold text-ink-soft">{idx === 0 ? 'Serve first' : `#${idx + 1}`}</span>
            </div>
          </div>
        ))}
      </div>

      {/* ── Card footer ── */}
      <div className="px-3 py-2 border-t border-line-soft bg-canvas/40 flex items-center justify-between">
        <span className="text-micro font-bold tracking-wide uppercase text-ink-muted">
          {orderCount} {orderCount === 1 ? 'order' : 'orders'}
        </span>
      </div>
    </div>
  );
};

// ─── ItemView (formerly AggregatePanel) ────────────────────────────────────────

const ItemView = ({ cards, tablesMap }) => {
  const entries = buildItemEntries(cards, tablesMap);

  if (entries.length === 0) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-ui text-ink-muted">No active items</div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-tiles">
      {entries.map(([itemName, data]) => (
        <ItemCard key={itemName} itemName={itemName} data={data} />
      ))}
    </div>
  );
};

// ─── CounterView — items grouped by the counter they belong to ─────────────────
// Counter → assigned category ids (can be a level-one group or a child category,
// same as CounterManager). An item belongs to a counter if its category, or any
// ancestor of its category, is assigned to that counter.

const collectIds = (nodes = []) =>
  nodes.flatMap((n) => [n.id, ...collectIds(n.subCategories || [])]);

const buildParentMap = (nodes = [], parentId = null, map = {}) => {
  nodes.forEach((n) => {
    if (parentId) map[n.id] = parentId;
    buildParentMap(n.subCategories || [], n.id, map);
  });
  return map;
};

const CounterView = ({ cards, tablesMap, menuItemsMap, clientId, token }) => {
  const [counters, setCounters] = useState([]);
  const [parentMap, setParentMap] = useState({});
  const [loadingCounters, setLoadingCounters] = useState(true);

  useEffect(() => {
    if (!clientId || !token) return;
    let cancelled = false;
    const headers = { Authorization: `Bearer ${token}` };

    const load = async () => {
      try {
        const [counterRes, catRes] = await Promise.all([
          axios.get(`${INVENTORY_API}/${clientId}/inventory/read_category?category_id=${COUNTER_ROOT}`, {
            params: { client_id: clientId }, headers,
          }),
          axios.get(`${INVENTORY_API}/${clientId}/inventory/read_category?category_id=${CATEGORY_ROOT}`, {
            params: { client_id: clientId }, headers,
          }),
        ]);
        if (cancelled) return;
        setCounters(counterRes.data?.data?.[0]?.subCategories || []);
        setParentMap(buildParentMap(catRes.data?.data?.[0]?.subCategories || [], catRes.data?.data?.[0]?.id));
      } catch (err) {
        console.error('Error loading counters:', err);
        toast.error('Failed to load counters');
      } finally {
        if (!cancelled) setLoadingCounters(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [clientId, token]);

  // counterId -> Set of assigned category ids (including descendants)
  const counterCategorySets = useMemo(() => {
    const m = {};
    counters.forEach((c) => { m[c.id] = new Set(collectIds(c.subCategories || [])); });
    return m;
  }, [counters]);

  // Which counters does this order item belong to?
  const countersForItem = useCallback((item) => {
    const rec = menuItemsMap[String(item.item_id)];
    const catId = rec?.category_id;
    if (!catId) return [];
    const chain = [];
    let cur = catId;
    const seen = new Set();
    while (cur && !seen.has(cur)) {
      chain.push(cur);
      seen.add(cur);
      cur = parentMap[cur];
    }
    return counters
      .filter((c) => chain.some((id) => counterCategorySets[c.id]?.has(id)))
      .map((c) => c.id);
  }, [menuItemsMap, parentMap, counters, counterCategorySets]);

  const sections = useMemo(() => {
    const result = counters.map((c) => ({
      id: c.id,
      name: c.name,
      entries: buildItemEntries(cards, tablesMap, (item) => countersForItem(item).includes(c.id)),
    }));
    result.push({
      id: '__unassigned__',
      name: 'Unassigned',
      entries: buildItemEntries(cards, tablesMap, (item) => countersForItem(item).length === 0),
    });
    return result;
  }, [counters, cards, tablesMap, countersForItem]);

  if (loadingCounters) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-ui text-ink-muted">Loading counters...</div>
      </div>
    );
  }

  const shownSections = sections.filter((s) => s.id !== '__unassigned__' || s.entries.length > 0);
  const totalQty = (s) => s.entries.reduce((sum, [, d]) => sum + d.totalQty, 0);

  if (shownSections.length === 0) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-ui text-ink-muted">
          No counters configured. Create them from Counter Management.
        </div>
      </div>
    );
  }

  // Counters sit side by side so every counter is visible at once.
  // Each column stacks its item cards vertically; with many counters the
  // row scrolls horizontally instead of squeezing the cards.
  return (
    <div className="flex items-start gap-tiles overflow-x-auto pb-2">
      {shownSections.map((section) => (
        <section key={section.id} className="flex-1 min-w-[280px]">
          <div className="flex items-center justify-between px-3 py-2 mb-3 rounded-panel bg-brand-light border border-brand-line">
            <div className="flex items-center gap-2">
              <Store size={16} className="text-brand" />
              <h3 className="text-panel-title text-brand-dark">{section.name}</h3>
            </div>
            <span className="text-micro font-bold px-2 py-0.5 rounded-badge bg-surface text-brand-dark border border-brand-line">
              {section.entries.length} items · {totalQty(section)} qty
            </span>
          </div>

          {section.entries.length === 0 ? (
            <div className="flex items-center justify-center py-8">
              <div className="text-ui text-ink-muted">No active items</div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {section.entries.map(([itemName, data]) => (
                <ItemCard key={itemName} itemName={itemName} data={data} />
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  );
};

// ─── ComboComponentsList ───────────────────────────────────────────────────────
// Shows the included line items of a combo directly below the main item row.
// Industry standard KDS pattern: always-visible, indented, read-only sub-list.

// ─── Item status icon button ───────────────────────────────────────────────────
const ComboComponentsList = ({ menuRecord, menuItemsMap, parentQuantity = 1 }) => {
  const componentIds = menuRecord?.line_item_id;
  if (!componentIds || !Array.isArray(componentIds) || componentIds.length === 0) return null;

  const components = componentIds
    .map((id) => menuItemsMap[Number(id)] || menuItemsMap[String(id)])
    .filter(Boolean);

  return (
    <div className="mt-1.5 ml-1 space-y-0.5">
      {components.length > 0 ? (
        components.map((comp, idx) => (
          <div
            key={comp.id || idx}
            className="flex items-center gap-1.5 pl-3 border-l-2 border-brand-line py-0.5"
          >
            <ChevronRight size={10} className="text-brand flex-shrink-0" />
            <span className="text-ui-sm text-brand-dark font-semibold leading-tight">
              {parentQuantity > 1 && (
                <span className="font-bold mr-1">{parentQuantity}×</span>
              )}
              {comp.name || comp.item_name || `Item #${comp.id}`}
            </span>
          </div>
        ))
      ) : (
        <div className="pl-3 border-l-2 border-brand-line py-0.5">
          <span className="text-ui-sm text-ink-muted font-semibold">
            {parentQuantity > 1 ? `${parentQuantity}× ` : ''}
            {componentIds.length} included item{componentIds.length !== 1 ? 's' : ''}
          </span>
        </div>
      )}
    </div>
  );
};

// ─── KDS card ─────────────────────────────────────────────────────────────────

const groupItemsWithAddons = (items, menuItemsMap) => {
  const groups = [];
  const processed = new Set();

  (items || []).forEach(item => {
    if (processed.has(item.id)) return;

    const fkey = item.frontend_unique_key || '';
    const isChild = fkey.startsWith('addon_') || fkey.startsWith('cchild_');

    if (!isChild) {
      const addonPrefix = `addon_${fkey}_`;
      const allAddons = (items || []).filter(
        a => (a.frontend_unique_key || '').startsWith(addonPrefix)
      );
      // Packaging add-ons (containers etc.) are billed but need no kitchen
      // prep — hide them from the KDS card.
      const addons = allAddons.filter(
        a => !isPackagingMenuRecord(menuItemsMap[String(a.item_id)])
      );
      groups.push({ main: item, addons });
      processed.add(item.id);
      allAddons.forEach(a => processed.add(a.id));
    }
  });
  return groups;
};

const KitchenCard = ({
  card,
  tablesMap,
  menuItemsMap,
  onItemStatusChange, nowTick = Date.now(), isRental = false,
}) => {
  // Track which item buttons are currently being saved to prevent double-clicks
  const [pendingItemIds, setPendingItemIds] = useState(new Set());

  const elapsedTime = card.created_at ? calculateElapsedTime(card.created_at) : null;
  const rentedDateLabel = isRental ? formatRentedDate(card.created_at) : null;
  const agingDays = isRental ? calculateAgingDays(card.created_at) : null;
  const allReady =
    card.items?.length > 0 &&
    card.items.every((i) => i.status === KDS_CONFIG.STATUS.READY || i.status === KDS_CONFIG.STATUS.SERVED) &&
    !card.items.every((i) => i.status === KDS_CONFIG.STATUS.SERVED);

  const statusColorClass =
    allReady
      ? 'text-status-ready'
      : card.status === KDS_CONFIG.STATUS.SERVED
        ? 'text-status-served'
        : card.status === KDS_CONFIG.STATUS.PENDING
          ? 'text-status-pending'
          : card.status === KDS_CONFIG.STATUS.PREPARING
            ? 'text-status-preparing'
            : '';

  const cardBar = STATUS_BAR[allReady ? KDS_CONFIG.STATUS.READY : card.status] || 'border-t-line-strong';

  const handleStatusClick = async (cardId, itemId, newStatus) => {
    if (pendingItemIds.has(itemId)) return; // debounce rapid taps
    setPendingItemIds((prev) => new Set(prev).add(itemId));
    try {
      await onItemStatusChange(cardId, itemId, newStatus);
    } finally {
      setPendingItemIds((prev) => {
        const next = new Set(prev);
        next.delete(itemId);
        return next;
      });
    }
  };

  return (
    <div className={`flex flex-col overflow-hidden ui-card ${cardBar}`}>

      {/* ── Card header ── */}
      <div className="flex items-center justify-between px-3 pt-2.5 pb-1">
        <div className="flex items-center justify-between w-full">

          {/* Table name */}
          <span className="text-body-sm font-bold text-brand-dark">
            {tablesMap[card.table_id] || `${KDS_CONFIG.DEFAULT_TABLE_PREFIX}${card.table_id}`}
          </span>
          <div className="flex items-center gap-1 text-ui font-bold text-ink-muted">
            <Clock size={14} className="text-brand" />
            <span>{elapsedTime}</span>
          </div>
          <div className="flex flex-col items-end">
            <span className="text-body-sm font-bold text-brand-dark">
              #{card.dinein_order_id}
            </span>
          </div>
        </div>
      </div>

      {/* ── Card body — item list ── */}
      <div className="px-3 py-2 space-y-2 flex-1">
        {groupItemsWithAddons(card.items, menuItemsMap).map(({ main: item, addons }, idx) => {
          const menuRecord = menuItemsMap[String(item.item_id)];
          const combo = isComboItem(item, menuRecord);
          const isPending = pendingItemIds.has(item.id);
          const isCancelled = isCancelledStatus(item.status);
          const isReturned = isServedLikeStatus(item.status);
          return (
            <div key={item.id || idx} className="flex flex-col w-full rounded-button-sm">
              {/* Main item row — unchanged */}
              <div className="flex items-center w-full">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-semibold text-ui text-ink">
                      <span className="mr-1">{item.quantity} x</span>
                      <span>{item.item_name || 'Unnamed Item'}</span>
                    </span>
                    {combo && (
                      <span className="text-micro bg-brand-pill text-brand-dark border border-brand-line font-bold px-1.5 py-0.5 rounded-badge">
                        COMBO
                      </span>
                    )}
                  </div>
                  {isRental && !isReturned && (() => {
                    const tier = getRentalTier(menuRecord);
                    if (!tier) return null;
                    const due = computeDueTimestamp(card.created_at, tier);
                    if (due == null) return null;
                    const remainingMs = due - nowTick;
                    const overdue = remainingMs < 0;
                    const durationLabel = formatDurationDDMM(Math.abs(remainingMs));
                    return (
                      <div className="mt-1">
                        <span
                          className={`inline-flex items-center gap-1 text-micro font-bold px-2 py-0.5 rounded-badge
                            ${overdue ? 'bg-state-occupied-bg text-state-occupied' : 'bg-state-other-bg text-state-other'}`}
                          title={tier.label ? `Tier: ${tier.label}` : undefined}
                        >
                          {overdue ? `⚠ Overdue ${durationLabel}` : `⏳ ${durationLabel} left`}
                        </span>
                      </div>
                    );
                  })()}
                </div>
                <div className="flex items-center gap-1 ml-3">
                  {isRental ? (
                    isReturned ? (
                      <span
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-button-sm text-ui-sm font-semibold bg-brand-light text-ink-muted border border-brand-line"
                      >
                        <FaCheckCircle size={14} className="text-state-vacant" />
                        Returned
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isPending || isCancelled}
                        onClick={() => handleStatusClick(card.card_id, item.id, KDS_CONFIG.STATUS.CANCELLED)}
                        title="Mark as Returned"
                        className="ui-btn ui-btn-add !h-8"
                      >
                        <RotateCcw size={14} />
                        Mark as Returned
                      </button>)
                  ) : (<>   <button
                    type="button"
                    disabled={isPending || isCancelled}
                    onClick={() => handleStatusClick(card.card_id, item.id, KDS_CONFIG.STATUS.PENDING)}
                    title="Mark as Pending"
                    className={`p-2 rounded-button-sm hover:bg-brand-light transition-colors ${isPending || isCancelled ? 'opacity-40 cursor-not-allowed' : ''}`}
                  >
                    <FaClock
                      size={20}
                      className={item.status === 'pending' ? 'text-status-pending' : 'text-ink-faint'}
                    />
                  </button>
                    <button
                      type="button"
                      disabled={isPending || isCancelled}
                      onClick={() => handleStatusClick(card.card_id, item.id, KDS_CONFIG.STATUS.PREPARING)}
                      title="Mark as Preparing"
                      className={`p-2 rounded-button-sm hover:bg-brand-light transition-colors ${isPending || isCancelled ? 'opacity-40 cursor-not-allowed' : ''}`}
                    >
                      <FaHourglassHalf
                        size={20}
                        className={item.status === 'preparing' ? 'text-status-preparing' : 'text-ink-faint'}
                      />
                    </button>
                    <button
                      type="button"
                      disabled={isPending || isCancelled}
                      onClick={() => handleStatusClick(card.card_id, item.id, KDS_CONFIG.STATUS.READY)}
                      title="Mark as Ready"
                      className={`p-2 rounded-button-sm hover:bg-brand-light transition-colors ${isPending || isCancelled ? 'opacity-40 cursor-not-allowed' : ''}`}
                    >
                      <FaCheckCircle
                        size={20}
                        className={item.status === 'ready' ? 'text-status-ready' : 'text-ink-faint'}
                      />
                    </button>
                    <button
                      type="button"
                      disabled={isPending || isCancelled}
                      onClick={() => handleStatusClick(card.card_id, item.id, KDS_CONFIG.STATUS.SERVED)}
                      title="Mark as Served"
                      className={`p-2 rounded-button-sm hover:bg-brand-light transition-colors ${isPending || isCancelled ? 'opacity-40 cursor-not-allowed' : ''}`}
                    >
                      <FaConciergeBell
                        size={20}
                        className={item.status === 'served' ? 'text-status-served' : 'text-ink-faint'}
                      />
                    </button></>)}
                </div>
              </div>

              {/* Combo components list — unchanged */}
              {combo && <ComboComponentsList menuRecord={menuRecord} menuItemsMap={menuItemsMap} parentQuantity={item.quantity ?? 1} />}

              {/* Addon rows — identified by "addon_" prefix on frontend_unique_key */}
              {/* Addon rows */}
              {addons.length > 0 && (
                <div className="mt-1 ml-1 space-y-0.5">
                  {addons.map((addon, ai) => {
                    const isAddonPending = pendingItemIds.has(addon.id);
                    const isAddonCancelled = isCancelledStatus(addon.status);
                    return (
                      <div key={addon.id || ai}
                        className="flex items-center gap-1.5 pl-3 border-l-2 border-brand-line py-0.5">
                        <ChevronRight size={10} className="text-brand flex-shrink-0" />
                        <span className="text-ui-sm text-ink-soft font-semibold leading-tight flex-1">
                          {addon.quantity} × {addon.item_name || 'Addon'}
                        </span>
                        <div className="flex items-center gap-1">
                          <button type="button" disabled={isAddonPending || isAddonCancelled}
                            onClick={() => handleStatusClick(card.card_id, addon.id, KDS_CONFIG.STATUS.PENDING)}
                            className={`p-1 rounded-seg hover:bg-brand-light ${isAddonPending || isAddonCancelled ? 'opacity-40 cursor-not-allowed' : ''}`}>
                            <FaClock size={14} className={addon.status === 'pending' ? 'text-status-pending' : 'text-ink-faint'} />
                          </button>
                          <button type="button" disabled={isAddonPending || isAddonCancelled}
                            onClick={() => handleStatusClick(card.card_id, addon.id, KDS_CONFIG.STATUS.PREPARING)}
                            className={`p-1 rounded-seg hover:bg-brand-light ${isAddonPending || isAddonCancelled ? 'opacity-40 cursor-not-allowed' : ''}`}>
                            <FaHourglassHalf size={14} className={addon.status === 'preparing' ? 'text-status-preparing' : 'text-ink-faint'} />
                          </button>
                          <button type="button" disabled={isAddonPending || isAddonCancelled}
                            onClick={() => handleStatusClick(card.card_id, addon.id, KDS_CONFIG.STATUS.READY)}
                            className={`p-1 rounded-seg hover:bg-brand-light ${isAddonPending || isAddonCancelled ? 'opacity-40 cursor-not-allowed' : ''}`}>
                            <FaCheckCircle size={14} className={addon.status === 'ready' ? 'text-status-ready' : 'text-ink-faint'} />
                          </button>
                          <button type="button" disabled={isAddonPending || isAddonCancelled}
                            onClick={() => handleStatusClick(card.card_id, addon.id, KDS_CONFIG.STATUS.SERVED)}
                            title="Mark as Served"
                            className={`p-1 rounded-seg hover:bg-brand-light ${isAddonPending || isAddonCancelled ? 'opacity-40 cursor-not-allowed' : ''}`}>
                            <FaConciergeBell size={14} className={addon.status === 'served' ? 'text-status-served' : 'text-ink-faint'} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Card footer — status label ── */}
      {/* <div className="px-3 py-2 border-t border-line-soft bg-canvas/40 flex items-center justify-between">
        <span className={`text-micro font-bold tracking-wide uppercase ${statusColorClass}`}>
          {allReady ? 'ready' : card.status}
        </span>
      </div> */}
    </div>
  );
};


// ─── Main KitchenDisplay component ────────────────────────────────────────────

const KitchenDisplay = ({ clientId, token, realm }) => {
  const isRental = (realm || '').trim().toLowerCase() === 'rental';
  const [cards, setCards] = useState([]);
  const [tablesMap, setTablesMap] = useState({});
  const [menuItemsMap, setMenuItemsMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [orderFilter, setOrderFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [activeView, setActiveView] = useState(VIEWS.ORDER);
  const { preferences, loaded: prefsLoaded } = useClientPreferences(clientId, token);
  const defaultKdsView = preferences.kds.default_view;
  const viewTouchedRef = useRef(false);
  useEffect(() => {
      if (!prefsLoaded || viewTouchedRef.current) return;
      if (Object.values(VIEWS).includes(defaultKdsView)) setActiveView(defaultKdsView);
    }, [prefsLoaded, defaultKdsView]);
  const [nowTick, setNowTick] = useState(Date.now());
  // ── Date filter ──────────────────────────────────────────────────────────
  // Defaults to today (live view). Selecting an earlier date switches the
  // page into a "missed orders" lookup mode: same hide-served filtering,
  // but no polling, since past orders don't change on their own.
  const todayDate = new Date().toISOString().split('T')[0];
  const [datePreset, setDatePreset] = useState('today');
  const [customFrom, setCustomFrom] = useState(todayDate);
  const [customTo, setCustomTo] = useState(todayDate);
  const datePresetRef = useRef('today');
  const customFromValRef = useRef(todayDate);
  const customToValRef = useRef(todayDate);
  const [showOrderFilter, setShowOrderFilter] = useState(false);
  useEffect(() => { datePresetRef.current = datePreset; }, [datePreset]);
  useEffect(() => { customFromValRef.current = customFrom; }, [customFrom]);
  useEffect(() => { customToValRef.current = customTo; }, [customTo]);
  useEffect(() => {                                      // ← add
    if (!isRental) return;
    const t = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(t);
  }, [isRental]);
  // Stores the canonical item order (array of item ids) per card_id.
  // Persists across re-renders and poll ticks so item positions never shift.
  const itemOrderRef = useRef({});

  // ── FIX 1: track how many status updates are in-flight so polling never
  //    overwrites an optimistic update that hasn't reached the backend yet.
  const inflightUpdatesRef = useRef(0);

  // ── FIX 2: stable refs for clientId and token so fetchOrders never needs
  //    them in its useCallback dep array, preventing interval resets on re-render.
  const clientIdRef = useRef(clientId);
  const tokenRef = useRef(token);
  useEffect(() => { clientIdRef.current = clientId; }, [clientId]);
  useEffect(() => { tokenRef.current = token; }, [token]);

  const [showDeleteOrderModal, setShowDeleteOrderModal] = useState(false);
  const [cardToDelete, setCardToDelete] = useState(null);

  // Delete item modal state
  const [showDeleteItemModal, setShowDeleteItemModal] = useState(false);
  const [itemToDelete, setItemToDelete] = useState(null);  // { cardId, item }


  const hasFetchedStaticRef = useRef(false);

  useEffect(() => {
    if (!token || !clientId) return;
    if (hasFetchedStaticRef.current) return;
    hasFetchedStaticRef.current = true;

    const fetchStaticData = async () => {
      const { map: tablesMap } = await menuCache.fetchTables(clientId, token);
      setTablesMap(tablesMap);

      const { map: menuMap } = await menuCache.fetchMenuItems(clientId, token);
      setMenuItemsMap(menuMap);
    };

    fetchStaticData();
  }, [clientId, token]);

  // ─── Parse merged orders into per-sub-order cards ─────────────────────────

  const parseIntoCards = (mergedOrder) => {
    const subOrders = mergedOrder.sub_orders || [];

    // Group merged items by sub_order_id — preserve server-returned order
    const activeItems = (mergedOrder.items || []).filter((item) => !isCancelledStatus(item.status));

    const itemsBySubOrder = {};
    activeItems.forEach((item) => {
      const sid = item.sub_order_id;
      if (!itemsBySubOrder[sid]) itemsBySubOrder[sid] = [];
      itemsBySubOrder[sid].push(item);
    });

    // Fallback: no sub_orders metadata — treat entire group as one card
    if (subOrders.length === 0) {
      return [
        {
          card_id: mergedOrder.id,
          sub_order_id: mergedOrder.id,
          dinein_order_id: mergedOrder.dinein_order_id,
          root_dinein_order_id: mergedOrder.dinein_order_id,
          table_id: mergedOrder.table_id,
          status: mergedOrder.status || 'pending',
          mode: mergedOrder.mode,
          created_at: mergedOrder.created_at,
          items: activeItems,
          is_sub_order: false,
        },
      ];
    }

    // One card per sub-order: sort strictly by created_at ascending
    return subOrders
      .slice()
      .filter((subOrder) => !isCancelledStatus(subOrder.status))
      .sort((a, b) => parseISTTimestamp(a.created_at || 0) - parseISTTimestamp(b.created_at || 0))
      .map((subOrder) => ({
        card_id: subOrder.id,
        sub_order_id: subOrder.id,
        dinein_order_id: subOrder.dinein_order_id,
        root_dinein_order_id: mergedOrder.dinein_order_id,
        table_id: mergedOrder.table_id,
        status: subOrder.status || 'pending',
        mode: subOrder.mode ?? mergedOrder.mode,
        created_at: subOrder.created_at,
        items: itemsBySubOrder[subOrder.id] || [],
        is_sub_order: String(subOrder.dinein_order_id).includes('-'),
      }));
  };


  // ─── Fetch & poll orders ──────────────────────────────────────────────────────
  // ── FIX 2: empty dep array — fetchOrders is stable forever.
  //    clientId and token are read from refs so they're always current.

  const fetchOrders = useCallback(async () => {
    const clientId = clientIdRef.current;
    const token = tokenRef.current;
    const { from, to } = getDateRangeFromPreset(datePresetRef.current, customFromValRef.current, customToValRef.current);

    if (!token || !clientId) {
      setLoading(false);
      return;
    }

    // ── FIX 1: Skip poll entirely while any status update is still in-flight.
    //    This is the core fix for the flickering issue — we never let a stale
    //    server response overwrite a fresh optimistic UI update.
    if (inflightUpdatesRef.current > 0) {
      return;
    }

    try {
      const res = await axios.get(
        `${import.meta.env.VITE_API_ORDER_SERVICE_URL}/${clientId}/dinein/table`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      // Check again after the await — a user may have clicked in the meantime
      if (inflightUpdatesRef.current > 0) return;

      const allCards = [];

      (res.data?.data || []).forEach((mergedOrder) => {
        // Date filter using root created_at
        if (mergedOrder.status === 'draft') return;
        if (isCancelledStatus(mergedOrder.status)) return;
        const createdAt = mergedOrder.created_at;
        if (createdAt) {
          const orderDate = new Date(parseISTTimestamp(createdAt)).toLocaleDateString(KDS_CONFIG.DATE_FORMAT);
          if (orderDate < from || orderDate > to) return;
        } else {
          // No created_at at all — can't place it on the selected date, skip.
          return;
        }

        // Served groups are kept: the Order Status filter hides them unless "Served" is chosen

        parseIntoCards(mergedOrder).forEach((card) => {
          if (!card.items || card.items.length === 0) return;
          if (isCancelledStatus(card.status)) return;
          allCards.push(card);
        });
      });

      // Sort all cards by created_at ascending so newest orders appear last
      allCards.sort((a, b) => parseISTTimestamp(a.created_at || 0) - parseISTTimestamp(b.created_at || 0));

      // Stabilise item order using a ref so positions survive refresh + navigation.
      // On first sight of a card, record item ids in server-arrival order.
      // On subsequent polls, reorder items to match that recorded order.
      const stableCards = allCards.map((incoming) => {
        const cardId = incoming.card_id;
        const incomingItemIds = incoming.items.map((i) => i.id);

        if (!itemOrderRef.current[cardId]) {
          // First time we see this card — lock in the server order as canonical
          itemOrderRef.current[cardId] = incomingItemIds;
        } else {
          // Merge: keep known order, append any genuinely new items at the end
          const lockedIds = itemOrderRef.current[cardId];
          const lockedSet = new Set(lockedIds);
          const incomingSet = new Set(incomingItemIds);

          // Drop ids that no longer exist on the server (deleted items)
          const prunedLocked = lockedIds.filter((id) => incomingSet.has(id));

          // Append brand-new item ids not yet in our locked list
          incomingItemIds.forEach((id) => {
            if (!lockedSet.has(id)) prunedLocked.push(id);
          });

          itemOrderRef.current[cardId] = prunedLocked;
        }

        // Build a lookup map then re-order items by the locked id sequence
        const itemById = {};
        incoming.items.forEach((i) => { itemById[i.id] = i; });
        const orderedItems = itemOrderRef.current[cardId]
          .filter((id) => itemById[id]) // skip ids that vanished
          .map((id) => itemById[id]);

        return { ...incoming, items: orderedItems };
      });

      // Clean up ref entries for cards that are no longer active
      const activeIds = new Set(allCards.map((c) => c.card_id));
      Object.keys(itemOrderRef.current).forEach((id) => {
        if (!activeIds.has(Number(id)) && !activeIds.has(id)) {
          delete itemOrderRef.current[id];
        }
      });

      setCards(stableCards);
    } catch (err) {
      console.error('Error fetching orders:', err);
      toast.error('Failed to fetch orders');
    } finally {
      setLoading(false);
    }
  }, []); // ── FIX 2: empty deps — stable forever, reads clientId/token from refs

  const hasFetchedOrdersRef = useRef(false);

  useEffect(() => {
    if (!clientId || !token) return;
    if (hasFetchedOrdersRef.current) return;
    hasFetchedOrdersRef.current = true;

    fetchOrders();
    const interval = setInterval(fetchOrders, KDS_CONFIG.POLL_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [fetchOrders]);

  useEffect(() => {
    setLoading(true);
    fetchOrders();
  }, [datePreset, customFrom, customTo]);

  // ─── Item status change ───────────────────────────────────────────────────────

  const handleItemStatusChange = async (cardId, itemId, newStatus) => {
    const card = cards.find((c) => c.card_id === cardId);
    if (!card) return;

    const targetItem = (card.items || []).find((i) => String(i.id) === String(itemId));
    if (!targetItem) return;

    const fkey = targetItem.frontend_unique_key || '';
    const isParentItem = !fkey.startsWith('addon_') && !fkey.startsWith('cchild_');

    const packagingChildren = isParentItem
      ? (card.items || []).filter(i =>
        (i.frontend_unique_key || '').startsWith(`addon_${fkey}_`) &&
        isPackagingMenuRecord(menuItemsMap[String(i.item_id)]) &&
        !isCancelledStatus(i.status)
      )
      : [];

    const changedIds = new Set([String(itemId), ...packagingChildren.map(c => String(c.id))]);
    const previousStatusMap = {};
    (card.items || []).forEach(i => {
      if (changedIds.has(String(i.id))) previousStatusMap[i.id] = i.status;
    });

    const updatedItems = (card.items || []).map((i) =>
      changedIds.has(String(i.id)) && !isCancelledStatus(i.status)
        ? { ...i, status: newStatus }
        : i
    );
    const derivedStatus = deriveStatus(updatedItems);

    setCards((prev) =>
      prev.map((c) =>
        c.card_id !== cardId
          ? c
          : { ...c, items: updatedItems, status: derivedStatus }
      )
    );

    inflightUpdatesRef.current += 1;

    try {
      const buildPayload = (item) => ({
        id: item.id,
        item_id: item.item_id,
        item_name: item.item_name,
        quantity: item.quantity,
        status: newStatus,
        note: item.note || '',
        slug: item.slug || '',
        unit_price: item.unit_price || 0,
        line_total: (item.unit_price || 0) * (item.quantity || 1),
        client_id: clientIdRef.current,
        order_id: card.sub_order_id,
        frontend_unique_key: item.frontend_unique_key || null,
        is_addon: item.id !== targetItem.id,
        parent_item_key: item.id !== targetItem.id ? targetItem.frontend_unique_key : null,
      });

      if (isRental) {
        const nextMap = await returnRentalItems({
          items: [targetItem, ...packagingChildren],
          menuItemsMap,
          clientId: clientIdRef.current,
          token: tokenRef.current,
        });
        if (nextMap) setMenuItemsMap(nextMap);
      } else {
        const itemsPayload = [targetItem, ...packagingChildren].map(buildPayload);
        await axios.post(
          `${import.meta.env.VITE_API_ORDER_SERVICE_URL}/${clientIdRef.current}/order_items/update?order_id=${card.sub_order_id}`,
          itemsPayload,
          { headers: { Authorization: `Bearer ${tokenRef.current}` } }
        );
        await axios.post(
          `${import.meta.env.VITE_API_ORDER_SERVICE_URL}/${clientIdRef.current}/dinein/update`,
          { id: card.sub_order_id, status: derivedStatus },
          { headers: { Authorization: `Bearer ${tokenRef.current}` } }
        );
      }

      if (derivedStatus === KDS_CONFIG.STATUS.READY && card.status !== KDS_CONFIG.STATUS.READY) {
        window.dispatchEvent(
          new CustomEvent('orderCollect', {
            detail: {
              tableName: tablesMap[card.table_id] || KDS_CONFIG.DEFAULT_UNKNOWN_LABEL,
              orderId: card.sub_order_id,
            },
          })
        );
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to update item status');
      setCards((prev) =>
        prev.map((c) => {
          if (c.card_id !== cardId) return c;
          const rolledBackItems = c.items.map((i) =>
            changedIds.has(String(i.id)) ? { ...i, status: previousStatusMap[i.id] } : i
          );
          return { ...c, items: rolledBackItems, status: deriveStatus(rolledBackItems) };
        })
      );
    } finally {
      inflightUpdatesRef.current = Math.max(0, inflightUpdatesRef.current - 1);
    }
  };


  // ─── Filter cards (sort already applied at fetch time) ───────────────────────
  const filteredCards = cards
    .filter((card) => {
      if (statusFilter === 'ALL' && getCardStatus(card) === KDS_CONFIG.STATUS.SERVED) return false;
      if (statusFilter !== 'ALL' && getCardStatus(card) !== statusFilter) return false;
      if (orderFilter === KDS_CONFIG.FILTERS.ALL) return true;
      return getOrderMode(card, tablesMap) === orderFilter;
    });

  // ─── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="ui-page p-2">
      <div className="mx-auto">

        {/* ── Toolbar: view tabs on the left, filters on the right ── */}
        <div className="ui-panel grid grid-cols-2 gap-2 max-md:!p-2 md:flex md:flex-wrap md:items-center md:justify-between md:gap-3">

          {/* Views: dropdown on mobile */}
          <HRSelect
            label="View"
            className="md:hidden"
            value={activeView}
            options={VIEW_TABS.map(({ key, label }) => ({ value: key, label }))}
            onChange={(v) => { viewTouchedRef.current = true; setActiveView(v); }}
          />

          {/* Views: tabs on desktop */}
          <div className="ui-tabs hidden md:flex">
            {VIEW_TABS.map(({ key, label, Icon }) => (
              <button
                key={key}
                onClick={() => { viewTouchedRef.current = true; setActiveView(key); }}
                className={`ui-tab inline-flex items-center gap-2 ${activeView === key
                  ? 'ui-tab-active'
                  : ''
                  }`}
              >
                <Icon size={16} />
                {label}
              </button>
            ))}
          </div>

          {/* Legend: last row on mobile */}
          <div className="order-last col-span-2 flex items-center gap-x-3 gap-y-1 text-micro text-ink-muted md:order-none md:col-span-1">
            {Object.entries(ORDER_STATUS_BAR).map(([status, s]) => (
              <span key={status} className="inline-flex items-center gap-1 capitalize">
                <span className={`h-2 w-2 rounded-badge ${s.dot}`} />
                {status}
              </span>
            ))}
          </div>

          {/* Filters: grid cells on mobile, one row on desktop */}
          <div className="contents md:flex md:flex-wrap md:gap-2 md:items-center">
            <HRSelect
              label="Order Type"
              className="md:min-w-[160px]"
              value={orderFilter}
              options={ORDER_FILTER_OPTIONS.map(({ key, label }) => ({ value: key, label }))}
              onChange={setOrderFilter}
            />

            <HRSelect
              label="Order Status"
              align="right"
              className="md:min-w-[160px]"
              value={statusFilter}
              options={STATUS_FILTER_OPTIONS.map(({ key, label }) => ({ value: key, label }))}
              onChange={setStatusFilter}
            />

            <div className="min-w-0">
              <DateRangeFilter
              variant="hr"
                datePreset={datePreset}
                setDatePreset={setDatePreset}
                customFrom={customFrom}
                setCustomFrom={setCustomFrom}
                customTo={customTo}
                setCustomTo={setCustomTo}
              />
            </div>
          </div>
        </div>
        {/* ── Active view ── */}
        <div className="w-full">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="text-ui text-ink-muted">Loading orders...</div>
            </div>
          ) : activeView === VIEWS.ORDER ? (
            filteredCards.length === 0 ? (
              <div className="flex items-center justify-center py-12">
                <div className="text-ui text-ink-muted">No active orders</div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-tiles">
                {filteredCards.map((card) => (
                  <KitchenCard
                    key={card.card_id}
                    card={card}
                    tablesMap={tablesMap}
                    menuItemsMap={menuItemsMap}
                    onItemStatusChange={handleItemStatusChange}
                    nowTick={nowTick}
                    isRental={isRental}
                  />
                ))}
              </div>
            )
          ) : activeView === VIEWS.ITEM ? (
            <ItemView cards={filteredCards} tablesMap={tablesMap} />
          ) : (
            <CounterView
              cards={filteredCards}
              tablesMap={tablesMap}
              menuItemsMap={menuItemsMap}
              clientId={clientId}
              token={token}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default KitchenDisplay;