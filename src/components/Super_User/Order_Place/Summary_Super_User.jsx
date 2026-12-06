import React, { useEffect, useRef, useState } from "react";
import axios from 'axios';
import { toast } from "react-toastify";
import Modal from "react-modal";
import {
  Users, Package, Truck, Store,
  Eye, Trash2, Check, Receipt,
} from 'lucide-react';
import { useNavigate } from "react-router-dom";
import AgGridTable from '../../utils/AgGridTable';
import {
  CancelOrderConfirmModal,
  OldItemDeleteModal,
  OrderItemsViewModal,
} from '../../utils/BillingUtils';
import {
  fetchAllMyOrders,
  parseServerDate,
  localDateKey,
  getOrderTotal,
  isClosedOrder,rememberPlacedClient
} from '../../utils/orderData';
Modal.setAppElement("#root");

const DELIVERY_TABLE_ID = Number(import.meta.env.VITE_DELIVERY_TABLE_ID || 500);

const normaliseItem = (item) => {
  if (item.quantity == null) {
    console.warn(`Item ${item.item_id} has no quantity`);
  }
  return {
    ...item,
    quantity: item.quantity ?? 0,
    unit_price: item.unit_price ?? item.price ?? 0,
  };
};

// Order-status colours — same map as the KDS card edge and the Order floor legend
const ORDER_STATUS_BAR = {
  pending:   { dot: 'bg-status-pending' },
  preparing: { dot: 'bg-status-preparing' },
  ready:     { dot: 'bg-status-ready' },
  served:    { dot: 'bg-status-served' },
  cancelled: { dot: 'bg-ink-faint' },
  draft:     { dot: 'bg-line-strong' },
};

// Mode from the order's own fields first, then the delivery table, else dine-in
const resolveOrderMode = (order) => {
  const raw = String(order?.order_type || order?.service_type || order?.type || '')
    .toLowerCase().replace(/[^a-z]/g, '');
  if (raw.includes('walk')) return 'walkin';
  if (raw.includes('deliver')) return 'delivery';
  if (raw.includes('take') || raw.includes('pick')) return 'takeaway';
  if (raw.includes('dine')) return 'dinein';
  return Number(order?.table_id) === DELIVERY_TABLE_ID ? 'delivery' : 'dinein';
};

const processOrder = (order) => ({
  ...order,
  _fixedOrderMode: order._fixedOrderMode ?? resolveOrderMode(order),
  items: (order.items || []).map(normaliseItem),
});

// Order ids repeat across clients, so every row is keyed by client + id
const orderKey = (o) => `${o?.client_id ?? ''}_${o?.id ?? ''}`;
const authHeaders = (token) => ({ headers: { Authorization: `Bearer ${token}` } });

// Frees an order's table (uses that order's own client; a virtual delivery table is simply skipped)
const freeTableForOrder = async (order, token) => {
  if (!order?.table_id || !order?.client_id) return;
  try {
    const res = await axios.get(
      `${import.meta.env.VITE_API_TABLE_SERVICE_URL}/${order.client_id}/tables/read`,
      authHeaders(token)
    );
    const tableObj = (res.data?.data || []).find(t => t.id === order.table_id);
    if (!tableObj) return;
    await axios.post(
      `${import.meta.env.VITE_API_TABLE_SERVICE_URL}/${order.client_id}/tables/update`,
      {
        id: order.table_id,
        client_id: order.client_id,
        name: tableObj.name,
        table_type: tableObj.table_type,
        status: 'vacant',
        location_zone: tableObj.location_zone,
      },
      authHeaders(token)
    );
  } catch (e) { console.error('free table failed', e); }
};

// ─────────────────────────────────────────────────────────────────────────────
// Main component
//
// Shows every order the logged-in user has placed, across ALL clients/tenants
// (not limited to the selected tenant). Each order carries its own client_id.
// ─────────────────────────────────────────────────────────────────────────────

const Summary_Super_User = ({ clientId: routeClientId, token }) => {
  const navigate = useNavigate();

  // ── Data ──────────────────────────────────────────────────────────────────
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  // ── Filters ───────────────────────────────────────────────────────────────
  const [selectedDate, setSelectedDate] = useState('');   // '' = all dates
  const [orderView, setOrderView] = useState('all');      // all | current | history

  // ── Fit-to-viewport: page never scrolls, only the table does ──────────────
  const rootRef = useRef(null);
  const [availHeight, setAvailHeight] = useState(null);

  useEffect(() => {
    const measure = () => {
      if (!rootRef.current) return;
      const top = rootRef.current.getBoundingClientRect().top + window.scrollY;
      setAvailHeight(Math.max(window.innerHeight - top, 420));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [loading]);

  // ── Modals ────────────────────────────────────────────────────────────────
  const [viewKey, setViewKey] = useState(null);
  const [cancelOrderModal, setCancelOrderModal] = useState({ isOpen: false, order: null });
  const [itemDeleteModal, setItemDeleteModal] = useState({ isOpen: false, item: null, order: null });

  // Derived from the live list so the open modal refreshes with polling
  const viewOrder = viewKey ? orders.find(o => orderKey(o) === viewKey) || null : null;

  // ─────────────────────────────────────────────────────────────────────────
  // Fetch ALL of this user's orders (no client id), with polling
  // ─────────────────────────────────────────────────────────────────────────

  const loadOrders = async () => {
    const all = await fetchAllMyOrders(routeClientId, token);
    setOrders(all.map(processOrder));
  };

  useEffect(() => {
    if (!token || !routeClientId) { setLoading(false); return; }
    let stale = false;

    const run = async () => {
      try {
        const all = await fetchAllMyOrders(routeClientId, token);
        if (!stale) setOrders(all.map(processOrder));
      } catch (err) {
        toast.error('Failed to fetch orders');
        console.error(err);
      } finally {
        if (!stale) setLoading(false);
      }
    };

    run();
    const interval = setInterval(run, 10000);
    return () => { stale = true; clearInterval(interval); };
  }, [token, routeClientId]);

  // ─────────────────────────────────────────────────────────────────────────
  // Actions — each call uses the order's own client_id
  // ─────────────────────────────────────────────────────────────────────────

  const handleCancelOrder = async (order, reason) => {
    if (!order) return;
    try {
      await axios.post(
        `${import.meta.env.VITE_API_ORDER_SERVICE_URL}/${order.client_id}/dinein/cancel`,
        {},
        { params: { order_id: order.id, reason: reason || '' }, ...authHeaders(token) }
      );
      await freeTableForOrder(order, token);
      setOrders(prev => prev.filter(o => orderKey(o) !== orderKey(order)));
      toast.success('Order cancelled and table freed.');
    } catch { toast.error('Failed to cancel order'); }
  };

  const handleStatusChange = async (order, newStatus) => {
    if (!order || order.status === 'served') return;
    try {
      await axios.post(
        `${import.meta.env.VITE_API_ORDER_SERVICE_URL}/${order.client_id}/dinein/update`,
        { id: order.id, client_id: order.client_id, status: newStatus },
        authHeaders(token)
      );
      await freeTableForOrder(order, token);
      toast.success('Order status updated');
      setOrders(prev => prev.map(o => orderKey(o) === orderKey(order) ? { ...o, status: newStatus } : o));
    } catch { toast.error('Failed to update order status.'); }
  };

  const handleGenerateBill = (order) => {
    navigate(`/saas/${routeClientId}/billing`, {
      state: { orderId: order.id, tableId: order.table_id, clientId: order.client_id },
    });
  };

  // Item delete — reason + qty + transaction type (matches TakeOrder)
  const deleteOrderItem = async (transactionType, reason, removeQty) => {
    const { item, order } = itemDeleteModal;
    setItemDeleteModal({ isOpen: false, item: null, order: null });
    if (!item?.id) { toast.error('Cannot update — item has no DB reference.'); return; }
    try {
      await axios.delete(
        `${import.meta.env.VITE_API_ORDER_SERVICE_URL}/${order.client_id}/order_item/delete`,
        {
          params: {
            client_id: order.client_id,
            order_item_id: item.id,
            quantity: removeQty,                 // undefined when removing everything
            transaction_type: transactionType,
            reason: reason || undefined,
          },
          ...authHeaders(token),
        }
      );
      if (removeQty != null) {
        const newQty = item.quantity - removeQty;
        toast.success(newQty > 0 ? `Quantity reduced to ${newQty}.` : 'Item removed.');
      } else {
        toast.success('Item removed.');
      }
      await loadOrders();
    } catch { toast.error('Failed to update item.'); }
  };

  const handleItemRemoveOne = (transactionType, reason, removeQty) =>
    deleteOrderItem(transactionType, reason, removeQty);
  const handleItemRemoveAll = (transactionType, reason) =>
    deleteOrderItem(transactionType, reason, undefined);

  // ─────────────────────────────────────────────────────────────────────────
  // Derived helpers
  // ─────────────────────────────────────────────────────────────────────────

  const getOrderModeIcon = (mode) => {
    if (mode === 'takeaway') return <Package size={12} />;
    if (mode === 'delivery') return <Truck size={12} />;
    if (mode === 'walkin') return <Store size={12} />;
    return <Users size={12} />;
  };
  const getOrderModeLabel = (mode) => {
    if (mode === 'takeaway') return 'Takeaway';
    if (mode === 'delivery') return 'Delivery';
    if (mode === 'walkin') return 'Walk-in';
    return 'Dine In';
  };

  const getDisplayOrderId = (order) => order?.dinein_order_id ?? order?.id ?? '';
  const getClientLabel = (order) => order?.client_name || order?.client_id || '—';
  const getTableOrCustomer = (order) =>
    order._fixedOrderMode === 'dinein'
      ? order.table_name || order.table || String(order.table_id ?? '—')
      : order.customer_name || getOrderModeLabel(order._fixedOrderMode);

  // ─────────────────────────────────────────────────────────────────────────
  // Filters (date + current/history; mode & status use the grid's column filters)
  // ─────────────────────────────────────────────────────────────────────────

  let filteredOrders = orders;
  if (selectedDate) {
    filteredOrders = filteredOrders.filter(
      o => localDateKey(parseServerDate(o.created_at)) === selectedDate
    );
  }
  if (orderView !== 'all') {
    filteredOrders = filteredOrders.filter(o => isClosedOrder(o) === (orderView === 'history'));
  }

  const currentCount = orders.filter(o => !isClosedOrder(o)).length;
  const historyCount = orders.length - currentCount;

  // ─────────────────────────────────────────────────────────────────────────
  // Cell renderers
  // ─────────────────────────────────────────────────────────────────────────

  const renderModePill = (mode) => (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-brand-light text-brand-dark border border-brand-200 whitespace-nowrap">
      {getOrderModeIcon(mode)}{getOrderModeLabel(mode)}
    </span>
  );

  const renderStatusPill = (status) => {
    const cfg = ORDER_STATUS_BAR[String(status || '').toLowerCase()];
    return (
      <span className={`inline-flex items-center px-2.5 py-1 rounded-badge text-micro font-bold uppercase tracking-wide ${cfg?.dot || 'bg-line-strong'} text-white border border-transparent whitespace-nowrap`}>
        {status || '—'}
      </span>
    );
  };

  // Icons on top; "Mark As Served" (ready) or "Generate Bill" (served) stacked underneath
  const renderActionButtons = (order) => {
    if (!order) return null;
    const status = order.status?.toLowerCase();
    const canCancel = !['completed', 'cancelled'].includes(status);
    const pillClass = `w-full inline-flex items-center justify-center gap-1.5 px-2 rounded-lg text-[11px] font-semibold whitespace-nowrap
                       bg-success-soft text-success border border-success-line
                       hover:bg-success hover:text-text-white hover:border-success
                       active:scale-[0.98] transition-all`;
    return (
      <div className="inline-flex flex-col items-stretch gap-1.5 w-[132px] leading-none">
        <div className="flex items-center justify-between">
          <button
            onClick={() => setViewKey(orderKey(order))}
            title="View items"
            className="p-1.5 rounded-lg bg-brand-light text-brand-dark hover:bg-brand-dark hover:text-text-white transition-colors"
          >
            <Eye size={15} />
          </button>
          {canCancel && (
            <button
              onClick={() => setCancelOrderModal({ isOpen: true, order })}
              title="Cancel order"
              className="p-1.5 rounded-lg bg-state-occupied-bg text-state-occupied hover:bg-state-occupied hover:text-text-white transition-colors"
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
        {status === 'ready' && (
          <button
            onClick={() => handleStatusChange(order, 'served')}
            style={{ height: 28, lineHeight: 1 }}
            className={pillClass}
          >
            <Check size={13} strokeWidth={3} className="shrink-0" />
            <span style={{ lineHeight: 1 }}>Mark As Served</span>
          </button>
        )}
        {status === 'served' && (
          <button
            onClick={() => handleGenerateBill(order)}
            style={{ height: 28, lineHeight: 1 }}
            className={pillClass}
          >
            <Receipt size={13} className="shrink-0" />
            <span style={{ lineHeight: 1 }}>Generate Bill</span>
          </button>
        )}
      </div>
    );
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Grid columns (AG Grid → per-column filters, sorting, Columns menu, Export)
  // ─────────────────────────────────────────────────────────────────────────

  const orderColumnDefs = [
    {
      headerName: 'Order #',
      colId: 'dinein_order_id',
      minWidth: 140,
      comparator: (a, b) => String(a ?? '').localeCompare(String(b ?? ''), undefined, { numeric: true }),
      valueGetter: (params) => (params.data ? getDisplayOrderId(params.data) : ''),
      cellRenderer: (params) => (
        <span className="font-bold text-brand-dark">#{params.value}</span>
      ),
    },
    {
      headerName: 'Client',
      colId: 'client',
      minWidth: 150,
      valueGetter: (params) => (params.data ? getClientLabel(params.data) : ''),
    },
    {
      headerName: 'Table / Customer',
      colId: 'table_customer',
      minWidth: 160,
      valueGetter: (params) => (params.data ? getTableOrCustomer(params.data) : ''),
    },
    {
      headerName: 'Mode',
      field: '_fixedOrderMode',
      minWidth: 140,
      valueGetter: (params) => getOrderModeLabel(params.data?._fixedOrderMode),
      cellRenderer: (params) => renderModePill(params.data?._fixedOrderMode),
    },
    {
      headerName: 'Items',
      field: 'items',
      minWidth: 100,
      valueGetter: (params) => params.data?.items?.length || 0,
    },
    {
      headerName: 'Total Price',
      field: 'total_price',
      minWidth: 140,
      valueGetter: (params) => getOrderTotal(params.data || {}),
      valueFormatter: (params) => `₹${(params.value || 0).toFixed(2)}`,
    },
    {
      headerName: 'Status',
      field: 'status',
      minWidth: 130,
      cellRenderer: (params) => renderStatusPill(params.value),
    },
    {
      headerName: 'Created',
      colId: 'created_at',
      minWidth: 170,
      sortingOrder: ['desc', 'asc', null],
      initialSort: 'desc',                                   // newest first
      valueGetter: (params) => {
        const d = params.data?.created_at ? parseServerDate(params.data.created_at) : null;
        return d ? d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '';
      },
      comparator: (a, b, nodeA, nodeB) =>
        parseServerDate(nodeA?.data?.created_at || 0) - parseServerDate(nodeB?.data?.created_at || 0),
    },
    {
      headerName: 'Actions',
      colId: 'actions',
      minWidth: 180,
      sortable: false,
      filter: false,
      floatingFilter: false,
      cellRenderer: (params) => renderActionButtons(params.data),
    },
  ];

  // ─────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────

  const viewTabs = [
    { value: 'all', label: 'All', count: orders.length },
    { value: 'current', label: 'Current', count: currentCount },
    { value: 'history', label: 'History', count: historyCount },
  ];

  return (
    <div
      ref={rootRef}
      className="bg-canvas overflow-hidden flex flex-col"
      style={{ height: availHeight ? `${availHeight}px` : '100vh' }}
    >
      <div className="mx-auto w-full max-w-[1600px] flex-1 min-h-0 px-3 sm:px-5 py-3 sm:py-4">

        {loading ? (
          <div className="flex items-center justify-center py-24">
            <div className="w-8 h-8 border-2 border-brand border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          <div className="orders-purple-grid h-full min-h-0 flex flex-col bg-surface rounded-xl border border-line shadow-panel p-3 sm:p-4">

            {/* Grid — only this area scrolls (rows scroll, header stays) */}
            <div className="flex-1 min-h-0 rounded-xl overflow-hidden border border-line">
              <AgGridTable
                columnDefs={orderColumnDefs}
                rowData={filteredOrders}
                domLayout="normal"
                height="100%"
                rowHeight={72}
                exportFileName="orders"
                gridOptions={{ getRowId: (params) => orderKey(params.data) }}
                toolbarLeft={
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-micro text-ink-muted">
                    {/* All / Current / History */}
                    <div className="inline-flex rounded-lg border border-line overflow-hidden">
                      {viewTabs.map(({ value, label, count }) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={orderView === value}
                          onClick={() => setOrderView(value)}
                          className={`px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors
                            ${orderView === value
                              ? 'bg-brand-dark text-text-white'
                              : 'bg-surface text-ink-muted hover:bg-brand-light'}`}
                        >
                          {label} ({count})
                        </button>
                      ))}
                    </div>

                    {/* Date */}
                    <div className="inline-flex items-center gap-1.5">
                      <input
                        type="date"
                        value={selectedDate}
                        onChange={(e) => setSelectedDate(e.target.value)}
                        className="px-2 py-1 rounded-lg border border-line bg-surface text-xs text-ink-soft"
                      />
                      {selectedDate && (
                        <button
                          onClick={() => setSelectedDate('')}
                          className="px-2 py-1 rounded-lg border border-line text-xs font-semibold hover:bg-brand-light"
                        >
                          All dates
                        </button>
                      )}
                    </div>

                    {/* Status legend */}
                    <div className="flex items-center gap-x-3 gap-y-1">
                      {Object.entries(ORDER_STATUS_BAR).map(([status, s]) => (
                        <span key={status} className="inline-flex items-center gap-1 capitalize">
                          <span className={`h-2 w-2 rounded-badge ${s.dot}`} />
                          {status}
                        </span>
                      ))}
                    </div>
                  </div>
                }
                overlayNoRowsTemplate={`<div class="p-6 text-sm font-medium text-ink-muted">No orders found</div>`}
              />
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      <OrderItemsViewModal
        isOpen={!!viewOrder}
        onClose={() => setViewKey(null)}
        order={viewOrder}
        onRequestDeleteItem={(item) => setItemDeleteModal({ isOpen: true, item, order: viewOrder })}
        getOrderTotal={getOrderTotal}
        invoiceGenerated={false}
      />

      <CancelOrderConfirmModal
        isOpen={cancelOrderModal.isOpen}
        onClose={() => setCancelOrderModal({ isOpen: false, order: null })}
        onConfirm={(reason) => { if (cancelOrderModal.order) handleCancelOrder(cancelOrderModal.order, reason); }}
      />

      <OldItemDeleteModal
        isOpen={itemDeleteModal.isOpen}
        item={itemDeleteModal.item}
        onClose={() => setItemDeleteModal({ isOpen: false, item: null, order: null })}
        onRemoveOne={handleItemRemoveOne}
        onRemoveAll={handleItemRemoveAll}
      />

      <style>{`
        /* Fill the available height: toolbar stays put, grid rows scroll inside */
        .orders-purple-grid .ag-modern-wrapper {
          height: 100%;
          display: flex;
          flex-direction: column;
          min-height: 0;
        }
        .orders-purple-grid .ag-modern-wrapper > .ag-modern-grid {
          flex: 1 1 0;
          min-height: 0;
          height: auto !important;
        }
      `}</style>
    </div>
  );
};

export default Summary_Super_User;