import { useEffect, useState, useCallback } from 'react';
import axios from 'axios';

const API = import.meta.env.VITE_API_USER_SERVICE_URL;

export const DEFAULT_PREFERENCES = {
  kds: { default_view: 'order' },
  table_management: { default_view: 'floor' },
};

const withDefaults = (p = {}) => ({
  kds: { ...DEFAULT_PREFERENCES.kds, ...(p?.kds || {}) },
  table_management: { ...DEFAULT_PREFERENCES.table_management, ...(p?.table_management || {}) },
});

const FALLBACK = withDefaults();

const cache = {};          // `${clientId}:${userId}` -> preferences
const inflight = {};       // `${clientId}:${userId}` -> true while a request is running
const listeners = new Set();
const publish = () => listeners.forEach((fn) => fn());

const keyOf = (clientId, userId) => `${clientId}:${userId}`;

// Reads the user id from the JWT, so callers that forget to pass userId still work
const userIdFromToken = (token) => {
  try {
    const payload = JSON.parse(
      atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))
    );
    return payload.sub || payload.user_id || payload.userId || null;
  } catch {
    return null;
  }
};

// Call on logout so nothing leaks to the next user
export const clearPreferencesCache = () => {
  Object.keys(cache).forEach((k) => delete cache[k]);
  Object.keys(inflight).forEach((k) => delete inflight[k]);
  publish();
};

export const useClientPreferences = (clientId, token, userId) => {
  const [, force] = useState(0);

  const uid = userId ?? userIdFromToken(token);
  const key = clientId && uid ? keyOf(clientId, uid) : null;

  useEffect(() => {
    const fn = () => force((n) => n + 1);
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, []);

  useEffect(() => {
    if (!key || !token || cache[key] || inflight[key]) return;
    inflight[key] = true;

    axios
      .get(`${API}/${clientId}/users/preferences`, {
        params: { client_id: clientId, user_id: uid },
        headers: { Authorization: `Bearer ${token}` },
      })
      .then((res) => { cache[key] = withDefaults(res.data?.data); })
      .catch((err) => {
        console.error('Failed to load preferences:', err);
        cache[key] = withDefaults();
      })
      .finally(() => {
        delete inflight[key];
        publish();
      });
  }, [key, clientId, uid, token]);

  const save = useCallback(async (next) => {
    const res = await axios.post(
      `${API}/${clientId}/users/preferences`,
      next,
      {
        params: { client_id: clientId, user_id: uid },
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    cache[key] = withDefaults(res.data?.data);
    publish();
    return cache[key];
  }, [clientId, uid, token, key]);

  return {
    preferences: (key && cache[key]) || FALLBACK,
    loaded: !!(key && cache[key]),
    save,
  };
};