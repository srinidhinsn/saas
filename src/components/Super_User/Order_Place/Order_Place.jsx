import React, { useEffect, useRef, useState } from 'react';
      import {
          ShoppingCart, ShoppingBag, Plus, Minus, X, Search, SlidersHorizontal,
          Users, Package, Trash2, ArrowLeft, FileText, Save, User, ChevronDown ,
      } from 'lucide-react';
import CategoryTree from '../../MainComponents/InventoryServices/CategoryTree';
import ImagePreview from '../../utils/ImagePreview';
import CustomerChat from '../../Constants/Chatbots/CustomerChat';
import { getDietaryFromSlug, getGroupedCartItems } from '../../utils/Menu-utils/menuUtils';
import { useOrderPlace } from './orderPlace.handlers';
import { TableReservation } from './OrderPlace.floor';
import { OrderModals } from './OrderPlace.modals';

// ─────────────────────────────────────────────────────────────────────────────
// ItemStatusBadge
// ─────────────────────────────────────────────────────────────────────────────

const ItemStatusBadge = ({ status }) => {
    const cfg = {
        pending: { dot: 'bg-status-pending', label: 'Pending' },
        preparing: { dot: 'bg-status-preparing', label: 'Preparing' },
        ready: { dot: 'bg-status-ready', label: 'Ready' },
        served: { dot: 'bg-status-served', label: 'Served' },
        cancelled: { dot: 'bg-ink-faint', label: 'Cancelled' },
    }[status] || { dot: 'bg-ink-faint', label: status || '—' };

    return (
        <span className="inline-flex items-center gap-1 text-micro font-bold px-2 py-0.5 rounded-badge bg-brand-light text-brand-dark border border-brand-line">
            <span className={`h-1.5 w-1.5 rounded-badge ${cfg.dot}`} />
            {cfg.label}
        </span>
    );
};

// ─────────────────────────────────────────────────────────────────────────────
// CustomerCapturePanel
// ─────────────────────────────────────────────────────────────────────────────

const CustomerCapturePanel = ({
    addresses, selectedAddressId, setSelectedAddressId
}) => {
    if (!addresses || addresses.length === 0) return null;

    return (
        <div className="px-3 py-2 rounded-panel border border-brand-line bg-brand-tint shadow-panel">
            <select
                value={selectedAddressId}
                onChange={e => setSelectedAddressId(e.target.value)}
                className="w-full text-ui px-2 py-1.5 rounded-button-sm border border-brand-line bg-surface text-ink focus:outline-none focus:border-brand-ring focus:shadow-focus-ring"
            >
                <option value="">Select Address</option>
                {addresses.map(addr => (
                    <option key={addr.id} value={addr.id}>
                        {[addr.name]
                            .filter(Boolean).join(', ') || 'Address'}
                    </option>
                ))}
            </select>
        </div>
    );
};

// ─────────────────────────────────────────────────────────────────────────────
// OldItemRow — previously placed items (read-only in cart)
// ─────────────────────────────────────────────────────────────────────────────

const OldItemRow = ({ group, clientId, token, activeDineinOrderId, onRequestDelete }) => {
    const { main, addons } = group;
    return (
        <div className="space-y-1">
            <div className="flex items-start gap-2 p-3 rounded-panel border border-line bg-surface shadow-panel">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className="w-11 h-11 rounded-button-sm overflow-hidden border border-line bg-surface shrink-0">
                        {main.image_id && (
                            <ImagePreview
                                clientId={clientId}
                                imageId={main.image_id}
                                token={token}
                                alt={main.name}
                                baseUrl={import.meta.env.VITE_API_DOCUMENT_SERVICE_URL}
                                urlBuilder={({ baseUrl, clientId, imageId }) =>
                                    `${baseUrl}/${clientId}/document/download?doc_id=${imageId}`}
                                className="w-full h-full object-cover"
                            />
                        )}
                    </div>
                    <div className="min-w-0 flex-1">
                        <h4 className="text-ui font-bold truncate text-ink">{main.name}</h4>
                        <p className="text-ui-sm font-bold text-brand-dark">
                            ₹{(main.unit_price * (1 - (Number(main.discount) || 0) / 100)).toFixed(2)}
                        </p>
                        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                            {main.batch_label && main.batch_label !== activeDineinOrderId && (
                                <span className="text-micro text-ink-muted font-mono font-semibold">
                                    #{main.batch_label}
                                </span>
                            )}
                            {main.status && <ItemStatusBadge status={main.status} />}
                        </div>
                    </div>
                </div>
                <div className="flex items-center gap-2 self-center">
                    <span className="text-ui font-semibold text-ink-muted">×{main.quantity}</span>
                    <button
                        onClick={() => onRequestDelete && onRequestDelete(main)}
                        className="text-ink-muted hover:text-brand-dark transition-colors"
                        title="Remove item"
                    >
                        <Trash2 size={15} />
                    </button>
                </div>
            </div>

            {addons.map(addon => (
                <div
                    key={addon.frontend_unique_key || addon.id}
                    className="flex items-center gap-2 p-2 pl-8 rounded-button-sm border border-dashed border-brand-line bg-brand-tint"
                >
                    <span className="text-ui-sm text-brand">↳</span>
                    <span className="text-ui text-ink-soft truncate flex-1">{addon.name}</span>
                    <span className="text-ui-sm font-semibold text-brand-dark">
                        ₹{(addon.unit_price * (1 - (Number(addon.discount) || 0) / 100)).toFixed(2)}
                    </span>
                    <span className="text-ui-sm text-ink-muted w-6 text-center">×{addon.quantity}</span>
                </div>
            ))}
        </div>
    );
};

// ─────────────────────────────────────────────────────────────────────────────
// NewItemRow — newly added items (editable quantity / removable)
// ─────────────────────────────────────────────────────────────────────────────

const NewItemRow = ({ group, clientId, token, onUpdateQuantity, onRemove }) => {
    const { main, addons } = group;
    return (
        <div className="space-y-1">
            <div className="flex items-center gap-2 p-3 rounded-panel border border-brand-line bg-brand-tint shadow-panel">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className="w-11 h-11 rounded-button-sm overflow-hidden border border-line bg-surface shrink-0">
                        {main.image_id && (
                            <ImagePreview
                                clientId={clientId}
                                imageId={main.image_id}
                                token={token}
                                alt={main.name}
                                baseUrl={import.meta.env.VITE_API_DOCUMENT_SERVICE_URL}
                                urlBuilder={({ baseUrl, clientId, imageId }) =>
                                    `${baseUrl}/${clientId}/document/download?doc_id=${imageId}`}
                                className="w-full h-full object-cover"
                            />
                        )}
                    </div>
                    <div className="min-w-0 flex-1">
                        <h4 className="text-ui font-bold truncate text-ink">{main.name}</h4>
                        <p className="text-ui-sm font-bold text-brand-dark">
                            ₹{(main.unit_price * (1 - (Number(main.discount) || 0) / 100)).toFixed(2)}
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-1">
                    <button
                        onClick={() => onUpdateQuantity(main.id, -1, main.frontend_unique_key)}
                        className="grid place-items-center w-7 h-7 border border-brand-line rounded-button-sm bg-surface text-brand-dark hover:bg-brand-light transition-colors"
                    >
                        <Minus size={14} />
                    </button>
                    <span className="w-6 text-center text-ui font-semibold text-ink">{main.quantity}</span>
                    <button
                        onClick={() => onUpdateQuantity(main.id, 1, main.frontend_unique_key)}
                        className="grid place-items-center w-7 h-7 border border-brand-line rounded-button-sm bg-surface text-brand-dark hover:bg-brand-light transition-colors"
                    >
                        <Plus size={14} />
                    </button>
                </div>

                <button
                    onClick={() => onRemove(main.id, main.frontend_unique_key)}
                    className="text-ink-muted hover:text-brand-dark transition-colors"
                >
                    <X size={16} />
                </button>
            </div>

            {addons.map(addon => (
                <div
                    key={addon.frontend_unique_key}
                    className="flex items-center gap-2 p-2 pl-8 rounded-button-sm border border-dashed border-brand-line bg-brand-light"
                >
                    <span className="text-ui-sm text-brand">↳</span>
                    <span className="text-ui text-ink-soft truncate flex-1">{addon.name}</span>
                    <span className="text-ui-sm font-semibold text-brand-dark">
                        ₹{(addon.unit_price * (1 - (Number(addon.discount) || 0) / 100)).toFixed(2)}
                    </span>
                    <span className="text-ui-sm text-ink-muted w-6 text-center">×{addon.quantity}</span>
                </div>
            ))}
        </div>
    );
};

// ─────────────────────────────────────────────────────────────────────────────
// Shared cart pieces (markup identical for the desktop / mobile carts)
// ─────────────────────────────────────────────────────────────────────────────

const NewItemsDivider = () => (
    <div className="flex items-center gap-2 my-2">
        <div className="flex-1 h-px bg-gradient-to-r from-transparent via-brand-ring to-transparent" />
        <span className="text-micro font-bold text-brand px-2">NEW ITEMS</span>
        <div className="flex-1 h-px bg-gradient-to-r from-brand-ring via-transparent to-transparent" />
    </div>
);

// Table / takeaway select + transfer + order id + total
const CartTableBar = ({ o }) => {
    const [, setShowTransfer] = o.modals.transfer;
    return (
        <div className="flex items-center justify-between text-ui bg-brand-tint border border-brand-line px-3 py-2 rounded-panel">
            <div className="flex items-center gap-2">
                {o.orderMode === 'dinein' && o.selectedTable && (
                    <span className="font-bold text-body text-brand-dark">
                        {o.tables.find(t => t.id.toString() === o.selectedTable)?.table_number}
                    </span>
                )}

                {o.orderMode === 'takeaway' && (
                    <select
                        value={o.selectedTable}
                        onChange={(e) => {
                            o.setSelectedTable(e.target.value);
                            o.setTakeawayTableId(e.target.value);
                        }}
                        className="border-none outline-none rounded-button-sm px-2 py-1 text-ui font-semibold bg-surface text-ink"
                    >
                        <option value="">Select Table</option>
                        {o.takeawayTables.map(t => (
                            <option key={t.id} value={t.id}>
                                {t.table_number}
                            </option>
                        ))}
                    </select>
                )}
                {o.activeOrderId && (
                    <button
                        onClick={() => setShowTransfer(true)}
                        className="text-ui font-semibold text-brand hover:underline"
                    >
                        Transfer
                    </button>
                )}
                {o.activeDineinOrderId && (
                    <span className="text-ui-sm text-ink-muted font-mono">
                        #{o.activeDineinOrderId}
                    </span>
                )}
            </div>
            <span className="text-body font-bold text-brand-dark">₹{o.getTotalPrice()}</span>
        </div>
    );
};

const CartDraftBadge = ({ o, className = '' }) =>
    o.draftSavedAt ? (
        <div className={`flex items-center gap-1.5 text-ui-sm text-state-vacant bg-state-vacant-bg px-2 py-1 rounded-button-sm ${className}`}>
            <Save size={11} />
            <span>
                Draft saved ·{' '}
                {new Date(o.draftSavedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                })}
            </span>
        </div>
    ) : null;

// Dine In / Takeaway toggle (hidden for super user)
const CartModeToggle = ({ o, screenIds, className = '' }) => {
    if (screenIds?.includes('super_user_v1')) return null;
    return (
        <div className={`ui-toggle w-full ${className}`}>
            <button
                onClick={() => {
                    o.setOrderMode('dinein');
                    if (o.dineinTableId) o.setSelectedTable(o.dineinTableId);
                }}
                className={`ui-toggle-btn flex-1 flex items-center justify-center gap-2
        ${o.orderMode === 'dinein' ? 'ui-toggle-btn-active' : ''}`}
            >
                <Users size={16} /> Dine In
            </button>
            <button
                onClick={() => {
                    o.setOrderMode('takeaway');
                    o.setSelectedTable(o.takeawayTableId?.toString());
                }}
                className={`ui-toggle-btn flex-1 flex items-center justify-center gap-2
        ${o.orderMode === 'takeaway' ? 'ui-toggle-btn-active' : ''}`}
            >
                <Package size={16} /> Takeaway
            </button>
        </div>
    );
};

// Old rows + "NEW ITEMS" dividers + new rows (container div supplied by caller)
const CartItemRows = ({ o, clientId, token }) => (
    <>
        {getGroupedCartItems(o.oldItems).map((group, idx) => (
            <OldItemRow
                key={`old-${idx}`}
                group={group}
                clientId={clientId}
                token={token}
                activeDineinOrderId={o.activeDineinOrderId}
                onRequestDelete={o.handleOldItemRequestDelete}
            />
        ))}

        {o.activeOrderId && o.oldItems.length > 0 && o.newItems.length > 0 && <NewItemsDivider />}

        {o.batchTimestamps.map((ts, bi) => (
            <React.Fragment key={ts}>
                {bi > 0 && <NewItemsDivider />}
                {getGroupedCartItems(o.groupedNewItems[ts]).map((group, idx) => (
                    <NewItemRow
                        key={`new-${ts}-${idx}`}
                        group={group}
                        clientId={clientId}
                        token={token}
                        onUpdateQuantity={o.updateQuantity}
                        onRemove={o.removeFromCart}
                    />
                ))}
            </React.Fragment>
        ))}
    </>
);

// Place Order / Bill / Save / Clear
const CartActionButtons = ({ o, className = '', withSaveTitle = false ,onPlaceOrder}) => (
    <div className={`grid grid-cols-2 gap-2 mt-3 ${className}`}>
        <button
            onClick={onPlaceOrder || o.handlePlaceOrder}
            disabled={!o.canPlaceOrder || o.isPlacingOrder}
            className={`ui-btn ui-btn-add
        ${o.canPlaceOrder && !o.isPlacingOrder ? 'shadow-button' : 'cursor-not-allowed'}`}
        >
            {o.isPlacingOrder ? 'Placing...' : 'Place Order'}
        </button>

        <button
            onClick={o.handleBillFromCart}
            className="ui-btn gap-1"
        >
            <FileText size={16} /> Bill
        </button>

        <button
            onClick={o.handleSaveDraft}
            disabled={o.cart.length === 0}
            title={withSaveTitle ? 'Save draft — items will be here even after a page refresh' : undefined}
            className={`ui-btn gap-1 transition-colors
        ${o.cart.length > 0 ? 'border-state-reserved/30' : 'opacity-40 cursor-not-allowed'}`}
        >
            <Save size={15} /> Save
        </button>

        <button
            onClick={o.handleClearCart}
            className="ui-btn"
        >
            Clear
        </button>
    </div>
);

const useContainerWidth = (initial = 1200) => {
    const ref = useRef(null);
    const [width, setWidth] = useState(initial);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    return [ref, width];
};

// ─────────────────────────────────────────────────────────────────────────────
// DesktopCart — side panel (shown when the POS area is >= 760px)
// ─────────────────────────────────────────────────────────────────────────────

const DesktopCart = ({ o, clientId, token, screenIds, onPlaceOrder, widthClass = 'w-[22rem]' }) => (
    <div
        className={`shrink-0 h-full overflow-hidden transition-all duration-300 ease-in-out
      ${o.showCart ? `${widthClass} opacity-100` : 'w-0 opacity-0 pointer-events-none'}`}
    >
        <div className="h-full border border-line border-t-panel border-t-line-panel rounded-panel bg-surface shadow-panel flex flex-col">
            <div className="flex flex-col h-full min-h-0 p-4">

                {/* Cart header */}
                <div className="pb-3 border-b border-line-divider space-y-2 shrink-0">
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="text-panel-title text-brand-dark">Your Order</h2>
                        {o.customerDetails.customer_name && (
                            <span className="text-ui-sm text-ink-muted flex items-center gap-1 truncate">
                                <User size={11} /> {o.customerDetails.customer_name}
                            </span>
                        )}
                    </div>
                    <CustomerCapturePanel
                        addresses={o.customerAddresses}
                        selectedAddressId={o.selectedAddressId}
                        setSelectedAddressId={o.setSelectedAddressId}
                    />
                    <CartTableBar o={o} />
                    <CartDraftBadge o={o} />
                </div>

                {/* Dine-in / Takeaway toggle */}
                {!screenIds?.includes('super_user_v1') && (
                    <div className="mt-3 shrink-0">
                        <CartModeToggle o={o} screenIds={screenIds} />
                    </div>
                )}

                {/* Cart body */}
                {o.cart.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center text-ui text-ink-muted">
                        No items added
                    </div>
                ) : (
                    <>
                        <div className="flex-1 min-h-0 overflow-y-auto mt-4 space-y-2">
                            <CartItemRows o={o} clientId={clientId} token={token} />
                        </div>
                        <div className="shrink-0">
                            <CartActionButtons o={o} withSaveTitle onPlaceOrder={onPlaceOrder} />
                        </div>
                    </>
                )}
            </div>
        </div>
    </div>
);

// ─────────────────────────────────────────────────────────────────────────────
// MobileCartSheet — bottom sheet (shown when the POS area is < 760px)
// ─────────────────────────────────────────────────────────────────────────────

const MobileCartSheet = ({ o, clientId, token, screenIds, onPlaceOrder }) => (
    <div className="fixed inset-0 z-50">
        <div className="absolute inset-0 bg-backdrop" onClick={() => o.setShowCart(false)} />
        <div className="absolute bottom-0 left-0 right-0 bg-surface rounded-t-modal-lg shadow-modal-lg flex flex-col max-h-[90dvh]">
            <div className="flex items-center justify-between px-4 pt-4 pb-2 border-b border-line-divider flex-shrink-0">
                <h2 className="text-panel-title text-brand-dark">Your Order</h2>
                <button
                    onClick={() => o.setShowCart(false)}
                    className="p-1 rounded-button-sm hover:bg-brand-light text-ink-muted"
                >
                    ✕
                </button>
            </div>

            <div className="flex flex-col flex-1 min-h-0 overflow-hidden p-4">
                {/* address is required by handlePlaceOrder, so it is always shown */}
                <div className="mb-3 flex-shrink-0">
                    <CustomerCapturePanel
                        addresses={o.customerAddresses}
                        selectedAddressId={o.selectedAddressId}
                        setSelectedAddressId={o.setSelectedAddressId}
                    />
                </div>

                <div className="mb-3 flex-shrink-0">
                    <CartTableBar o={o} />
                </div>

                <CartDraftBadge o={o} className="mb-3 flex-shrink-0" />
                <CartModeToggle o={o} screenIds={screenIds} className="mb-3 flex-shrink-0" />

                <div className="flex-1 min-h-0 overflow-y-auto space-y-2">
                    <CartItemRows o={o} clientId={clientId} token={token} />
                </div>

                <CartActionButtons o={o} className="flex-shrink-0" onPlaceOrder={onPlaceOrder} />
            </div>
        </div>
    </div>
);

// ─────────────────────────────────────────────────────────────────────────────
// MenuPanel — dietary pills, search, item grid (original card design)
// ─────────────────────────────────────────────────────────────────────────────

const pillClass = (active) =>
    `px-3 py-1.5 rounded-badge text-ui font-semibold whitespace-nowrap flex-shrink-0 transition-all border
${active
        ? 'bg-brand-soft text-brand-darker border-brand-ring shadow-seg-active'
        : 'bg-brand-light text-ink-toggle border-brand-line hover:border-brand-ring'}`;

const MenuPanel = ({ o, clientId, token, screenIds }) => (
    <div className="border border-line border-t-panel border-t-line-panel bg-surface shadow-panel p-2 sm:p-3 rounded-panel w-full min-w-0 flex-1 min-h-0 overflow-x-hidden overflow-y-auto">

        {/* Top controls */}
        <div className="space-y-2 mb-2">
            <div className="flex flex-wrap items-center gap-2 w-full min-w-0">
                {!screenIds?.includes('super_user_v1') && (
                    <button onClick={o.handleBackToTables} className="ui-btn w-9 px-0 flex-shrink-0">
                        <ArrowLeft size={20} />
                    </button>
                )}

                {/* Dietary type pills */}
                <div className="flex gap-1.5 overflow-x-auto scrollbar-hide flex-1 min-w-[12rem] whitespace-nowrap py-1">
                    <button onClick={() => o.setSelectedDietary(null)} className={pillClass(!o.selectedDietary)}>
                        All
                    </button>
                    {o.dietaryOptions.map(type => {
                        const key = type.toLowerCase().replace(/[-_\s]/g, '');
                        return (
                            <button
                                key={key}
                                onClick={() => o.setSelectedDietary(o.selectedDietary === key ? null : key)}
                                className={`${pillClass(o.selectedDietary === key)} flex items-center gap-1.5`}
                            >
                                {o.dietaryColorMap[key] && (
                                    <span className={`w-2 h-2 rounded-full flex-shrink-0 ${o.dietaryColorMap[key]}`} />
                                )}
                                {type}
                            </button>
                        );
                    })}
                </div>

                {/* Search */}
                <div className="relative flex-1 min-w-[10rem] sm:max-w-xs">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
                    <input
                        ref={o.searchInputRef}
                        value={o.searchQuery}
                        onChange={e => o.setSearchQuery(e.target.value)}
                        placeholder="Search items..."
                        className="ui-input"
                    />
                </div>
            </div>
        </div>

        {/* Item grid */}
        <div className="grid grid-cols-tiles gap-tiles w-full min-w-0">
            {o.filteredItems.map(item => {
                const dp = item.discount && Number(item.discount) > 0
                    ? Number(item.discount).toFixed(0) : null;
                const ac = item.line_item_id?.length || 0;
                const dietary = getDietaryFromSlug(item, o.dietaryOptions);
                const dietaryColor = dietary ? (o.dietaryColorMap[dietary] || '') : '';
                return (
                    <div
                        key={`${item.id}_${item.zone_config_id ?? 0}`}
                        onClick={() => o.handleItemClick(item)}
                        className="ui-card flex gap-2 items-center p-2 min-w-0 w-full overflow-hidden cursor-pointer"
                    >
                        <div className={`w-[4px] self-stretch rounded-l-panel flex-shrink-0 ${dietaryColor}`} />
                        <div className="w-14 h-16 rounded-button-sm overflow-hidden shrink-0 bg-brand-light">
                            {item.image_id && (
                                <ImagePreview
                                    clientId={clientId}
                                    imageId={item.image_id}
                                    token={token}
                                    alt={item.name}
                                    baseUrl={import.meta.env.VITE_API_DOCUMENT_SERVICE_URL}
                                    urlBuilder={({ baseUrl, clientId, imageId }) =>
                                        `${baseUrl}/${clientId}/document/download?doc_id=${imageId}`}
                                    className="w-full h-full object-cover"
                                />
                            )}
                        </div>
                        <div className="flex-1 min-w-0">
                            <h3 className="text-body-sm font-bold text-ink line-clamp-2">{item.name}</h3>
                            <div className="flex items-center gap-2 mt-1">
                                {dp ? (
                                    <>
                                        <span className="text-body-sm font-bold text-brand-dark">
                                            ₹{(item.unit_price * (1 - Number(item.discount) / 100)).toFixed(0)}
                                        </span>
                                        <span className="text-ui line-through text-ink-muted">₹{item.unit_price}</span>
                                        <span className="text-ui text-state-vacant font-semibold">{dp}% OFF</span>
                                    </>
                                ) : (
                                    <span className="text-body-sm font-bold text-brand-dark">₹{item.unit_price}</span>
                                )}
                            </div>
                            {item.availability != null && (
                                <p className={`text-micro font-semibold mt-0.5
${Number(item.availability) <= 5 ? 'text-state-occupied' : 'text-ink-muted'}`}>
                                    Qty: {Number(item.availability)}
                                </p>
                            )}
                            {ac > 0 && (
                                <span className={`text-micro px-2 py-0.5 rounded-badge font-bold
                  ${o.isComboCategoryId(item.category_id)
                                        ? 'bg-brand-soft text-brand-darker'
                                        : 'bg-brand-pill text-brand-dark'}`}>
                                    {o.isComboCategoryId(item.category_id) ? `${ac} items` : `+${ac} addon${ac > 1 ? 's' : ''}`}
                                </span>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    </div>
);

// ─────────────────────────────────────────────────────────────────────────────
// Order_Place — main component
// ─────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// PaymentModal — super user only: payment step BEFORE the order is placed
// ─────────────────────────────────────────────────────────────────────────────

const PAY_METHODS = [
    { id: 'cash', label: 'Cash', Icon: Banknote },
    { id: 'upi', label: 'UPI', Icon: Smartphone },
    { id: 'card', label: 'Card', Icon: CreditCard },
];

const PaymentModal = ({ o, onClose }) => {
    const [method, setMethod] = useState('cash');
    const [received, setReceived] = useState('');
    const total = Number(o.getTotalPrice()) || 0;
    const change = method === 'cash' && received !== '' ? Number(received) - total : null;
    const short = change !== null && change < 0;
    const busy = o.isPlacingOrder;

    const confirm = async () => {
        await o.handlePlaceOrder();   // the existing place-order logic, unchanged
        onClose();
    };

    return (
        <div className="fixed inset-0 z-[70] grid place-items-end sm:place-items-center">
            <div className="absolute inset-0 bg-backdrop" onClick={() => !busy && onClose()} />
            <div className="relative w-full sm:max-w-md bg-surface rounded-t-modal-lg sm:rounded-modal-lg shadow-modal-lg p-5 max-h-[92dvh] overflow-y-auto">
                <div className="flex items-center justify-between mb-4">
                    <h2 className="text-panel-title text-brand-dark">Payment</h2>
                    <button onClick={onClose} disabled={busy} aria-label="Close"
                        className="p-1 rounded-button-sm hover:bg-brand-light text-ink-muted">
                        <X size={18} />
                    </button>
                </div>

                <div className="rounded-panel border border-brand-line bg-brand-tint px-4 py-3 mb-4 flex items-center justify-between">
                    <div>
                        <p className="text-ui-sm text-ink-muted">Amount to pay</p>
                        <p className="text-2xl font-extrabold text-brand-dark">₹{o.getTotalPrice()}</p>
                    </div>
                    <span className="text-ui-sm text-ink-muted">{o.cart.length} item{o.cart.length !== 1 ? 's' : ''}</span>
                </div>

                <p className="text-ui font-bold text-ink mb-2">Payment method</p>
                <div className="grid grid-cols-3 gap-2 mb-4">
                    {PAY_METHODS.map(({ id, label, Icon: Ic }) => (
                        <button key={id} type="button" onClick={() => setMethod(id)}
                            className={`flex flex-col items-center gap-1 py-3 rounded-panel border text-ui font-bold transition-colors
                                ${method === id
                                    ? 'bg-brand-soft text-brand-darker border-brand-ring shadow-seg-active'
                                    : 'bg-surface text-ink-soft border-line hover:border-brand-ring'}`}>
                            <Ic size={20} /> {label}
                        </button>
                    ))}
                </div>

                {method === 'cash' && (
                    <div className="mb-4">
                        <label className="text-ui font-bold text-ink block mb-1">Cash received</label>
                        <input type="number" min="0" inputMode="decimal" value={received}
                            onChange={e => setReceived(e.target.value)} placeholder={`₹${total}`}
                            className="ui-input" />
                        {change !== null && (
                            <p className={`text-ui mt-1 font-semibold ${short ? 'text-state-occupied' : 'text-state-vacant'}`}>
                                {short ? `₹${Math.abs(change).toFixed(2)} short` : `Return ₹${change.toFixed(2)}`}
                            </p>
                        )}
                    </div>
                )}
                {method === 'upi' && (
                    <p className="text-ui text-ink-muted mb-4">Ask the customer to complete the UPI payment, then confirm.</p>
                )}
                {method === 'card' && (
                    <p className="text-ui text-ink-muted mb-4">Complete the card payment on the machine, then confirm.</p>
                )}

                <div className="grid grid-cols-2 gap-2">
                    <button type="button" className="ui-btn" onClick={onClose} disabled={busy}>Cancel</button>
                    <button type="button" className="ui-btn ui-btn-add shadow-button"
                        onClick={confirm} disabled={busy || short || !o.canPlaceOrder}>
                        {busy ? 'Placing...' : 'Confirm & Place Order'}
                    </button>
                </div>
            </div>
        </div>
    );
};

const Order_Place = (props) => {
    const { clientId, token, screenIds, embedded = false } = props;
    const o = useOrderPlace(props);
    const [rootRef, width] = useContainerWidth();
    const [showCats, setShowCats] = useState(false);
    const [payOpen, setPayOpen] = useState(false);
    const isSuper = screenIds?.includes('super_user_v1');
    // super user: Place Order opens the payment step first
    const onPlaceOrder = isSuper ? () => setPayOpen(true) : undefined;

    const wide = width >= 1100;
    const narrow = width < 760;

    const categoryTree = (
        <CategoryTree
            categories={o.sidebarCategories}
            selectedCategoryId={o.selectedCategoryId}
            onSelectCategory={(id) => { o.setSelectedCategoryId(id); if (!wide) setShowCats(false); }}
            defaultOpenAll
            zoneConfigId={o.zoneConfigId}
            dietaryColorMap={o.dietaryColorMap}
            selectedDietary={o.selectedDietary}
            onSelectDietary={o.setSelectedDietary}
        />
    );

    return (
        <div
            ref={rootRef}
            className={`bg-canvas p-0 overflow-y-auto ${embedded ? 'h-full' : 'h-[calc(100dvh-var(--header-h,4rem))]'}`}
        >
            {/* ══════════════ FLOOR VIEW ══════════════ */}
            {o.currentView === 'floor' && (
                <TableReservation
                    tables={o.tables.filter(t => !o.takeawayTables.some(tw => tw.id === t.id))}
                    orderMode={o.orderMode}
                    tableOrders={o.tableOrders}
                    draftTableIds={o.draftTableIds}
                    onSelectTable={o.handleTableSelect}
                    onSelectTakeaway={o.handleTakeawaySelect}
                    onSelectDineIn={() => o.setOrderMode('dinein')}
                    onViewOrder={o.handleViewOrder}
                    onPrintBill={o.handlePrintBill}
                    onCancelOrder={(orderId, tableId) =>
                        o.modals.cancelOrder[1]({ isOpen: true, orderId, tableId })
                    }
                    screenIds={screenIds}
                    onMarkAsServed={o.handleMarkAsServed}
                    onConfirmPayment={(orderId, tableId) =>
                        o.modals.payConfirm[1]({ isOpen: true, orderId, tableId })
                    }
                />
            )}

            {/* ══════════════ ORDER VIEW ══════════════ */}
            {o.currentView === 'order' && (
                <div className="h-full flex gap-2 p-2 overflow-hidden">

                    {/* ── Category sidebar (wide) ── */}
                    {wide && (
                        <aside className="w-60 shrink-0 h-full overflow-y-auto pr-1">
                            {categoryTree}
                        </aside>
                    )}

                    {/* ── Menu column ── */}
                    <div className="flex-1 min-w-0 h-full flex flex-col gap-2">
                        {!wide && (
                            <div className="shrink-0">
                                <button
                                    type="button"
                                    onClick={() => setShowCats(v => !v)}
                                    className="ui-btn w-full justify-between px-3"
                                >
                                    Categories
                                    <ChevronDown size={16} className={`transition-transform ${showCats ? 'rotate-180' : ''}`} />
                                </button>
                                {showCats && (
                                    <div className="mt-2 max-h-60 overflow-y-auto">{categoryTree}</div>
                                )}
                            </div>
                        )}
                        <MenuPanel o={o} clientId={clientId} token={token} screenIds={screenIds} />
                    </div>

                    {/* ── Cart (side panel) ── */}
                    {!narrow && (
                        <DesktopCart
                            o={o} clientId={clientId} token={token} screenIds={screenIds}
                            onPlaceOrder={onPlaceOrder}
                            widthClass={wide ? 'w-[22rem]' : 'w-[19rem]'}
                        />
                    )}
                </div>
            )}

            {/* ── Floating cart button (narrow) ── */}
            {o.currentView === 'order' && narrow && o.cart.length > 0 && (
                <button
                    onClick={() => o.setShowCart(true)}
                    className="fixed bottom-24 right-6 bg-brand text-white p-4 rounded-full shadow-soft z-40 flex items-center gap-2"
                >
                    <ShoppingCart size={24} />
                    <span className="text-body-sm font-bold">{o.cart.length}</span>
                </button>
            )}

            {/* ── Cart bottom sheet (narrow) ── */}
            {o.currentView === 'order' && narrow && o.showCart && (
                <MobileCartSheet o={o} clientId={clientId} token={token} screenIds={screenIds} onPlaceOrder={onPlaceOrder} />
            )}

            {payOpen && <PaymentModal o={o} onClose={() => setPayOpen(false)} />}

            {/* ── All modals ── */}
            <OrderModals o={o} clientId={clientId} token={token} />

            {/* Hidden while the cart sheet is open, so it cannot cover the cart buttons */}
            <div className={o.currentView === 'order' && narrow && o.showCart ? 'hidden' : 'contents'}>
                <CustomerChat clientId={clientId} token={token} />
            </div>
        </div>
    );
};

export default Order_Place;
