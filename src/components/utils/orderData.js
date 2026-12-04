import axios from 'axios';
import { jwtDecode } from 'jwt-decode';

// Shared by Summary and Billing so both pages show the same orders, dates and totals.

// Decoded token payload, or {} if the token is missing or invalid
export function getTokenPayload(token) {
    try {
        return jwtDecode(token);
    } catch {
        return {};
    }
}

export function getUserIdFromToken(token) {
    const p = getTokenPayload(token);
    return p.user_id || p.id || p.customer_id || p.sub || null;
}

export function getUserNameFromToken(token) {
    const p = getTokenPayload(token);
    return p.preferred_username || p.username || p.name || p.email || '';
}

// The logged-in user's orders, current and historical.
// Both order endpoints are read and merged, in case one of them leaves out older orders.
export async function fetchCustomerOrders(clientId, token) {
    const userId = getUserIdFromToken(token);
    const base = `${import.meta.env.VITE_API_ORDER_SERVICE_URL}/${clientId}/dinein`;
    const headers = { Authorization: `Bearer ${token}` };

    const [own, all] = await Promise.allSettled([
        axios.get(`${base}/customer-orders`, { params: { customer_id: userId }, headers }),
        axios.get(`${base}/table`, { headers }),
    ]);
    if (own.status === 'rejected' && all.status === 'rejected') throw own.reason;

    const rows = (r) => (r.status === 'fulfilled' ? r.value.data?.data || [] : []);
    const byId = new Map();
    rows(all)
        .filter(o => String(o.customer_id) === String(userId))
        .forEach(o => byId.set(o.id, o));
    rows(own).forEach(o => byId.set(o.id, o));

    return [...byId.values()].filter(o => !isDraft(o));
}

// Drafts, including discarded ones (saved as cancelled with only draft items)
function isDraft(order) {
    const status = order.status?.toLowerCase();
    if (status === 'draft') return true;
    return status === 'cancelled' && order.items?.length > 0
        && order.items.every(i => i.status?.toLowerCase() === 'draft');
}

// The server stores local time without a timezone suffix, so it is read as local time.
export function parseServerDate(value) {
    return new Date(typeof value === 'string' ? value.replace(' ', 'T') : value);
}

// YYYY-MM-DD in the viewer's local timezone
export function localDateKey(date = new Date()) {
    return date.toLocaleDateString('en-CA');
}

export function getOrderTotal(order) {
    return (order?.items || [])
        .filter(i => !i.parent_item_key)
        .reduce((sum, i) => sum + Number(i.unit_price ?? i.price ?? 0) * Number(i.quantity ?? 0), 0);
}

export const CLOSED_STATUSES = ['served', 'completed', 'cancelled'];
export const isClosedOrder = (order) => CLOSED_STATUSES.includes(order?.status?.toLowerCase());

// Orders of the logged-in user across several clients, each tagged with its client
export async function fetchOrdersForClients(clients, token) {
    const list = (clients || []).map(c => (typeof c === 'object' ? c : { id: c }));
    const results = await Promise.allSettled(list.map(c => fetchCustomerOrders(c.id, token)));
    if (list.length && results.every(r => r.status === 'rejected')) throw results[0].reason;

    return results.flatMap((r, i) =>
        r.status === 'fulfilled'
            ? r.value.map(o => ({
                ...o,
                client_id: o.client_id ?? list[i].id,
                client_name: o.client_name ?? list[i].name,
            }))
            : []
    );
}

// Replace the body with the same call your super user screen uses to load its client/tenant list.
// It must return an array of ids or { id, name } objects.
export async function fetchClientList(token) {
    return [];
}

// Clients this user has placed orders in (stored per user)
const placedKey = (token) => `placed_client_ids_${getUserIdFromToken(token)}`;

export function getPlacedClientIds(token) {
    try { return JSON.parse(localStorage.getItem(placedKey(token)) || '[]'); }
    catch { return []; }
}

// Call this right after an order is placed
export function rememberPlacedClient(clientId, token) {
    if (!clientId) return;
    const ids = getPlacedClientIds(token);
    if (!ids.includes(String(clientId))) {
        ids.push(String(clientId));
        localStorage.setItem(placedKey(token), JSON.stringify(ids));
    }
}

// Every order the user placed, in every client they placed one in
export async function fetchAllMyOrders(routeClientId, token) {
    let clients = [];
    try { clients = await fetchClientList(token); } catch { /* optional */ }

    const seen = new Set();
    const all = [...clients, ...getPlacedClientIds(token), routeClientId]
        .filter(Boolean)
        .map(c => (typeof c === 'object' ? c : { id: c }))
        .filter(c => c.id && !seen.has(String(c.id)) && seen.add(String(c.id)));

    return fetchOrdersForClients(all, token);
}