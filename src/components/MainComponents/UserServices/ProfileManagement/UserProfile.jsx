import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  User, Mail, Phone, Calendar, Lock, Send,
  MapPin, Shield, Eye, EyeOff, CheckCircle,
  Home, Key, Fingerprint, Building2, Hash
} from "lucide-react";
import { toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import axios from "axios";
import { jwtDecode } from "jwt-decode";

/* ─────────────────────────── shared bits ─────────────────────────── */

const inp =
  "w-full h-control px-item rounded-button-sm text-ui border border-brand-line bg-surface text-ink outline-none transition-colors focus:border-brand-ring focus:shadow-focus-ring placeholder:text-ink-faint disabled:opacity-50 disabled:cursor-not-allowed";

function Field({ id, label, icon, className = "", children }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <label
        htmlFor={id}
        className="flex items-center gap-1.5 text-ui-sm font-semibold text-ink-muted mb-1"
      >
        {icon}
        {label}
      </label>
      {children}
    </div>
  );
}

function PwField({ id, value, onChange, placeholder, show, onToggle }) {
  return (
    <div className="relative">
      <input
        id={id}
        className={`${inp} pr-10`}
        type={show ? "text" : "password"}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        autoComplete="off"
      />
      <button
        type="button"
        onClick={onToggle}
        aria-label={show ? "Hide password" : "Show password"}
        className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-faint hover:text-brand-dark transition-colors"
      >
        {show ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
  );
}

function Spin() {
  return (
    <span className="inline-block w-4 h-4 rounded-badge border-2 border-white/30 border-t-white animate-spin-slow" />
  );
}

function Panel({ title, subtitle, icon, footer, saved, children }) {
  return (
    <section className="ui-panel !mb-0">
      <div className="flex items-center gap-3 pb-3 mb-4 border-b border-line-divider">
        <div className="w-9 h-9 rounded-button-sm bg-brand-light border border-brand-line flex items-center justify-center shrink-0 text-brand-dark">
          {icon}
        </div>
        <div className="min-w-0">
          <h3 className="text-panel-title text-brand-dark">{title}</h3>
          <p className="text-ui-sm text-ink-muted">{subtitle}</p>
        </div>
        {saved && (
          <span className="ml-auto inline-flex items-center gap-1 text-ui-sm font-semibold text-state-vacant shrink-0">
            <CheckCircle size={13} /> Saved
          </span>
        )}
      </div>

      {children}

      {footer && (
        <div className="flex justify-end mt-5 pt-4 border-t border-line-divider">
          {footer}
        </div>
      )}
    </section>
  );
}

/* ─────────────────────────── page ─────────────────────────── */

export default function UserProfile({ clientId, token, realm, screenIds }) {
  const navigate = useNavigate();

  const [profileForm, setProfileForm] = useState({ first_name: "", last_name: "", email: "", phone: "", dob: "" });
  const [addressForm, setAddressForm] = useState({ address_line1: "", address_line2: "", name: "", city: "", state: "", country: "", pincode: "", contact_name: "", contact_number: "" });
  const [profileLoading, setProfileLoading] = useState(false);
  const [addressLoading, setAddressLoading] = useState(false);
  const [fetchingProfile, setFetchingProfile] = useState(true);
  const [passwordForm, setPasswordForm] = useState({ username: "", otp: "", old_password: "", new_password: "", confirm_password: "" });
  const [otpSent, setOtpSent] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [resetMethod, setResetMethod] = useState("otp");
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showOld, setShowOld] = useState(false);
  const [savedSections, setSavedSections] = useState({ personal: false, address: false, security: false });
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [userRole, setUserRole] = useState("");

  /* ── data / handlers (unchanged behaviour) ── */

  useEffect(() => {
    try {
      const decoded = jwtDecode(token);
      setUserRole(decoded?.roles || decoded?.role || "");
    } catch {
      console.warn("JWT decode failed");
    }
  }, [token]);

  useEffect(() => {
    const fetchProfile = async () => {
      if (!clientId || !token) { setFetchingProfile(false); return; }
      try {
        const pRes = await axios.get(
          `${import.meta.env.VITE_API_USER_SERVICE_URL}/${clientId}/users/person-details`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const p = pRes.data?.data?.person;
        if (p) setProfileForm({ first_name: p.first_name || "", last_name: p.last_name || "", email: p.email || "", phone: p.phone || "", dob: p.dob || "" });

        const aRes = await axios.get(
          `${import.meta.env.VITE_API_USER_SERVICE_URL}/${clientId}/users/address`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const addresses = aRes.data?.data?.addresses || [];

        setSavedAddresses(addresses);
        if (addresses.length > 0) {
          setAddressForm(addresses[0]);
        }
      } catch (err) {
        const s = err?.response?.status;
        if (s === 403) toast.error("Access denied. Please re-login.");
        else if (s === 401) toast.error("Session expired.");
        else toast.error("Failed to fetch profile");
      } finally { setFetchingProfile(false); }
    };
    fetchProfile();
  }, [clientId, token]);

  const handleProfileSave = async () => {
    if (!clientId || !token) { toast.error("Missing authentication"); return; }
    setProfileLoading(true);
    try {
      await axios.post(
        `${import.meta.env.VITE_API_USER_SERVICE_URL}/${clientId}/users/person-details`,
        profileForm, { headers: { Authorization: `Bearer ${token}` } }
      );
      setSavedSections(s => ({ ...s, personal: true }));
      window.dispatchEvent(new Event("user-profile-updated"));
    } catch (e) { console.log(e?.response?.data?.detail || "Failed to save"); }
    finally { setProfileLoading(false); }
  };

  const fetchAddresses = async () => {
    const aRes = await axios.get(
      `${import.meta.env.VITE_API_USER_SERVICE_URL}/${clientId}/users/address`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const addresses = aRes.data?.data?.addresses || [];
    setSavedAddresses(addresses);
    if (addresses.length > 0 && !addressForm.id) {
      setAddressForm(addresses[addresses.length - 1]);
    }
  };

  const handleAddressSave = async () => {
    if (!clientId || !token) { toast.error("Missing authentication"); return; }
    setAddressLoading(true);
    try {
      const headers = { Authorization: `Bearer ${token}` };
      if (addressForm.id) {
        await axios.put(`${import.meta.env.VITE_API_USER_SERVICE_URL}/${clientId}/users/address/${addressForm.id}`, addressForm, { headers });
      } else {
        const res = await axios.post(`${import.meta.env.VITE_API_USER_SERVICE_URL}/${clientId}/users/address`, addressForm, { headers });
        if (res.data?.data?.address_id) setAddressForm(prev => ({ ...prev, id: res.data.data.address_id }));
      }
      setSavedSections(s => ({ ...s, address: true })); await fetchAddresses();
    } catch (e) { console.log(e?.response?.data?.detail || "Failed to save"); }
    finally { setAddressLoading(false); }
  };

  const handleSendOtp = async () => {
    if (!passwordForm.username) { toast.error("Enter username first"); return; }
    if (!clientId || !token) { toast.error("Missing authentication"); return; }
    setPasswordLoading(true);
    try {
      const res = await axios.post(
        `${import.meta.env.VITE_API_USER_SERVICE_URL}/${clientId}/users/reset-password`,
        { username: passwordForm.username },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      console.log(res.data.message || "OTP sent!");
      setOtpSent(true);
    } catch (e) { console.log(e?.response?.data?.detail || "Failed to send OTP"); }
    finally { setPasswordLoading(false); }
  };

  const handleResetPassword = async () => {
    if (!passwordForm.new_password || !passwordForm.confirm_password) { toast.error("Fill all password fields"); return; }
    if (passwordForm.new_password !== passwordForm.confirm_password) { toast.error("Passwords don't match"); return; }
    if (resetMethod === "otp" && !passwordForm.otp) { toast.error("Enter OTP"); return; }
    if (resetMethod === "old_password" && !passwordForm.old_password) { toast.error("Enter old password"); return; }
    if (!clientId || !token) { toast.error("Missing authentication"); return; }
    setPasswordLoading(true);
    try {
      const res = await axios.post(
        `${import.meta.env.VITE_API_USER_SERVICE_URL}/${clientId}/users/reset-password`,
        { username: passwordForm.username, new_password: passwordForm.new_password, confirm_password: passwordForm.confirm_password, otp: resetMethod === "otp" ? passwordForm.otp : "", old_password: resetMethod === "old_password" ? passwordForm.old_password : "" },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      toast.success(res.data.message || "Password reset!");
      setPasswordForm({ username: "", otp: "", old_password: "", new_password: "", confirm_password: "" });
      setOtpSent(false);
      setSavedSections(s => ({ ...s, security: true }));
    } catch (e) { toast.error(e?.response?.data?.detail || "Failed to reset"); }
    finally { setPasswordLoading(false); }
  };

  const handleSetPrimary = async (addressId) => {
    try {
      await axios.post(
        `${import.meta.env.VITE_API_USER_SERVICE_URL}/${clientId}/users/address/${addressId}/set-primary`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setSavedAddresses(prev => {
        const reordered = [...prev];
        const idx = reordered.findIndex(a => a.id === addressId);
        const [selected] = reordered.splice(idx, 1);
        reordered.unshift(selected);
        return reordered;
      });
      toast.success("Primary address updated!");
    } catch (e) {
      toast.error("Failed to set primary address");
    }
  };

  /* ── derived ── */

  const initials = `${profileForm.first_name?.charAt(0) || ""}${profileForm.last_name?.charAt(0) || ""}`.toUpperCase();
  const fullName = `${profileForm.first_name} ${profileForm.last_name}`.trim();
  const pwMatch = passwordForm.new_password && passwordForm.confirm_password && passwordForm.new_password === passwordForm.confirm_password;
  const pwMismatch = passwordForm.new_password && passwordForm.confirm_password && passwordForm.new_password !== passwordForm.confirm_password;

  const facts = [
    { icon: <Phone size={13} />, label: "Phone", val: profileForm.phone || "—" },
    { icon: <Calendar size={13} />, label: "Date of birth", val: profileForm.dob || "—" },
    { icon: <Hash size={13} />, label: "Client ID", val: clientId || "—", mono: true },
    { icon: <MapPin size={13} />, label: "Saved addresses", val: savedAddresses.length },
  ];

  /* ── guard screens ── */

  if (fetchingProfile) return (
    <div className="min-h-screen bg-canvas font-sans grid place-items-center text-brand-dark">
      <div className="text-center">
        <div className="h-11 w-11 mx-auto mb-3 rounded-full border-4 border-brand-soft border-t-brand animate-spin-slow" />
        <p className="text-ui-sm font-semibold">Loading profile…</p>
      </div>
    </div>
  );

  if (!token) return (
    <div className="min-h-screen bg-canvas font-sans flex items-center justify-center px-4">
      <div className="ui-panel !mb-0 !p-8 max-w-sm w-full text-center">
        <div className="w-14 h-14 bg-brand-light border border-brand-line rounded-panel flex items-center justify-center mx-auto mb-5">
          <Lock size={22} className="text-brand" />
        </div>
        <h2 className="text-page-title text-brand-dark mb-2">Authentication required</h2>
        <p className="text-ui text-ink-muted mb-6">Please login to access your profile.</p>
        <button onClick={() => navigate("/login")} className="ui-btn ui-btn-add w-full">
          Go to login
        </button>
      </div>
    </div>
  );

  /* ── page ── */

  return (
    <div className="ui-page">
      <div className="flex flex-col gap-3">

        {/* Header: identity + quick facts */}
        <section className="ui-panel !mb-0">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-14 h-14 rounded-full bg-brand flex items-center justify-center text-text-white font-bold text-body shrink-0">
                {initials || <User size={22} />}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-page-title text-brand-dark leading-tight truncate max-w-full">
                    {fullName || "Your profile"}
                  </h1>
                  {userRole && (
                    <span className="ui-pill border border-brand-line uppercase tracking-wide">
                      {userRole}
                    </span>
                  )}
                </div>
                <p className="text-ui text-ink-muted break-all">
                  {profileForm.email || "Add your email in personal info"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {facts.map(f => (
                <div
                  key={f.label}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-button-sm border border-brand-line bg-brand-light min-w-0"
                >
                  <span className="text-brand-dark shrink-0">{f.icon}</span>
                  <span className="text-ui-sm text-ink-muted whitespace-nowrap">{f.label}</span>
                  <span
                    className={`text-ui font-bold text-brand-dark truncate max-w-[10rem] ${f.mono ? "font-mono" : ""}`}
                    title={String(f.val)}
                  >
                    {f.val}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Personal + Address side by side on wide screens */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">

          {/* ── Personal ── */}
          <div className="xl:col-span-5 min-w-0">
            <Panel
              title="Personal information"
              subtitle="Your identity and contact details"
              icon={<User size={16} />}
              saved={savedSections.personal}
              footer={
                <button onClick={handleProfileSave} disabled={profileLoading} className="ui-btn ui-btn-add w-full sm:w-auto">
                  {profileLoading ? <Spin /> : <><CheckCircle size={14} /><span>Save personal info</span></>}
                </button>
              }
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field id="first_name" label="First name" icon={<User size={12} />}>
                  <input id="first_name" className={inp} value={profileForm.first_name}
                    onChange={e => setProfileForm({ ...profileForm, first_name: e.target.value })} placeholder="John" />
                </Field>
                <Field id="last_name" label="Last name" icon={<User size={12} />}>
                  <input id="last_name" className={inp} value={profileForm.last_name}
                    onChange={e => setProfileForm({ ...profileForm, last_name: e.target.value })} placeholder="Doe" />
                </Field>
                <Field id="email" label="Email address" icon={<Mail size={12} />}>
                  <input id="email" className={inp} type="email" value={profileForm.email}
                    onChange={e => setProfileForm({ ...profileForm, email: e.target.value })} placeholder="john@example.com" />
                </Field>
                <Field id="phone" label="Phone number" icon={<Phone size={12} />}>
                  <input id="phone" className={inp} type="tel" value={profileForm.phone}
                    onChange={e => setProfileForm({ ...profileForm, phone: e.target.value })} placeholder="+91 98765 43210" />
                </Field>
                <Field id="dob" label="Date of birth" icon={<Calendar size={12} />} className="sm:col-span-2">
                  <input id="dob" className={inp} type="date" value={profileForm.dob}
                    onChange={e => setProfileForm({ ...profileForm, dob: e.target.value })} />
                </Field>
              </div>
            </Panel>
          </div>

          {/* ── Address ── */}
          <div className="xl:col-span-7 min-w-0">
            <Panel
              title="Address information"
              subtitle="Shipping and billing addresses"
              icon={<MapPin size={16} />}
              saved={savedSections.address}
              footer={
                <button onClick={handleAddressSave} disabled={addressLoading} className="ui-btn ui-btn-add w-full sm:w-auto">
                  {addressLoading ? <Spin /> : <><CheckCircle size={14} /><span>Save address</span></>}
                </button>
              }
            >
              {/* saved address chips */}
              <div className="flex gap-2 overflow-x-auto pb-2 mb-3 -mx-1 px-1">
                {savedAddresses.map((addr, index) => (
                  <div key={addr.id} className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setAddressForm(addr)}
                      className={`ui-btn whitespace-nowrap ${addressForm.id === addr.id ? "ui-btn-add" : ""}`}
                    >
                      {index === 0 && (
                        <span className={`text-micro font-bold px-1.5 py-0.5 rounded-badge mr-1
                          ${addressForm.id === addr.id ? "bg-white/20 text-white border border-white/30" : "bg-brand-light text-brand-dark border border-brand-line"}`}>
                          Primary
                        </span>
                      )}
                      {addr.name}
                    </button>

                    {addressForm.id === addr.id && index !== 0 && (
                      <button type="button" onClick={() => handleSetPrimary(addr.id)}
                        className="ui-btn !h-7 !border-dashed whitespace-nowrap">
                        Set as primary
                      </button>
                    )}
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() =>
                    setAddressForm({
                      id: undefined,
                      address_line1: "",
                      address_line2: "",
                      name: "",
                      city: "",
                      state: "",
                      country: "",
                      pincode: "",
                      contact_name: "",
                      contact_number: ""
                    })
                  }
                  className="ui-btn !border-dashed shrink-0 whitespace-nowrap"
                >
                  + Add address
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-4">
                <Field id="addr_name" label="Address name" icon={<Building2 size={12} />}>
                  <input id="addr_name" className={inp} value={addressForm.name}
                    onChange={e => setAddressForm({ ...addressForm, name: e.target.value })} placeholder="Home / Work / Office" />
                </Field>
                <Field id="addr_contact_name" label="Contact person" icon={<User size={12} />}>
                  <input id="addr_contact_name" className={inp} value={addressForm.contact_name}
                    onChange={e => setAddressForm({ ...addressForm, contact_name: e.target.value })} placeholder="Full name" />
                </Field>
                <Field id="addr_contact_number" label="Contact number" icon={<Phone size={12} />}>
                  <input id="addr_contact_number" className={inp} value={addressForm.contact_number}
                    onChange={e => setAddressForm({ ...addressForm, contact_number: e.target.value })} placeholder="+91 98765 43210" />
                </Field>
                <Field id="addr_pincode" label="Pincode" icon={<Key size={12} />}>
                  <input id="addr_pincode" className={inp} value={addressForm.pincode}
                    onChange={e => setAddressForm({ ...addressForm, pincode: e.target.value })} placeholder="400001" />
                </Field>

                <Field id="addr_line1" label="Address line 1" icon={<Home size={12} />} className="sm:col-span-2">
                  <input id="addr_line1" className={inp} value={addressForm.address_line1}
                    onChange={e => setAddressForm({ ...addressForm, address_line1: e.target.value })} placeholder="Street address" />
                </Field>
                <Field id="addr_line2" label="Address line 2" icon={<Home size={12} />} className="sm:col-span-2">
                  <input id="addr_line2" className={inp} value={addressForm.address_line2}
                    onChange={e => setAddressForm({ ...addressForm, address_line2: e.target.value })} placeholder="Apt, suite, floor (optional)" />
                </Field>

                <Field id="addr_city" label="City" icon={<MapPin size={12} />}>
                  <input id="addr_city" className={inp} value={addressForm.city}
                    onChange={e => setAddressForm({ ...addressForm, city: e.target.value })} placeholder="Mumbai" />
                </Field>
                <Field id="addr_state" label="State" icon={<MapPin size={12} />}>
                  <input id="addr_state" className={inp} value={addressForm.state}
                    onChange={e => setAddressForm({ ...addressForm, state: e.target.value })} placeholder="Maharashtra" />
                </Field>
                <Field id="addr_country" label="Country" icon={<MapPin size={12} />}>
                  <input id="addr_country" className={inp} value={addressForm.country}
                    onChange={e => setAddressForm({ ...addressForm, country: e.target.value })} placeholder="India" />
                </Field>
              </div>
            </Panel>
          </div>
        </div>

        {/* ── Security (full width, two columns inside) ── */}
        <Panel
          title="Security settings"
          subtitle="Reset your account password"
          icon={<Fingerprint size={16} />}
          saved={savedSections.security}
          footer={
            <button onClick={handleResetPassword} disabled={passwordLoading} className="ui-btn ui-btn-add w-full sm:w-auto">
              {passwordLoading ? <Spin /> : <><Shield size={14} /><span>Reset password</span></>}
            </button>
          }
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-4">

            {/* left: how to verify */}
            <div className="flex flex-col gap-4 min-w-0">
              <div className="ui-toggle w-full sm:w-auto sm:self-start">
                {[["otp", "OTP verification"], ["old_password", "Old password"]].map(([m, lbl]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => { setResetMethod(m); setPasswordForm(p => ({ ...p, otp: "", old_password: "" })); setOtpSent(false); }}
                    className={`ui-toggle-btn flex-1 sm:flex-none ${resetMethod === m ? "ui-toggle-btn-active" : ""}`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <Field id="sec_username" label="Username" icon={<User size={12} />}>
                <input id="sec_username" className={inp} value={passwordForm.username}
                  onChange={e => setPasswordForm({ ...passwordForm, username: e.target.value })}
                  placeholder="Your username" disabled={otpSent} />
              </Field>

              {resetMethod === "otp" && !otpSent && (
                <div>
                  <button type="button" onClick={handleSendOtp} disabled={passwordLoading} className="ui-btn ui-btn-add w-full sm:w-auto">
                    {passwordLoading ? <Spin /> : <><Send size={13} /><span>Send OTP to email</span></>}
                  </button>
                </div>
              )}

              {resetMethod === "otp" && otpSent && (
                <Field id="sec_otp" label="Enter OTP" icon={<Key size={12} />}>
                  <div className="flex gap-2">
                    <input id="sec_otp" className={`${inp} flex-1 text-center tracking-[0.4em] !text-body font-bold`}
                      value={passwordForm.otp} maxLength={6} inputMode="numeric"
                      onChange={e => setPasswordForm({ ...passwordForm, otp: e.target.value })}
                      placeholder="------" />
                    <button type="button" onClick={handleSendOtp} className="ui-btn shrink-0">
                      Resend
                    </button>
                  </div>
                </Field>
              )}

              {resetMethod === "old_password" && (
                <Field id="sec_old" label="Old password" icon={<Lock size={12} />}>
                  <PwField id="sec_old" value={passwordForm.old_password} show={showOld} onToggle={() => setShowOld(v => !v)}
                    onChange={e => setPasswordForm({ ...passwordForm, old_password: e.target.value })} placeholder="Current password" />
                </Field>
              )}
            </div>

            {/* right: new password */}
            <div className="flex flex-col gap-4 min-w-0">
              <Field id="sec_new" label="New password" icon={<Lock size={12} />}>
                <PwField id="sec_new" value={passwordForm.new_password} show={showNew} onToggle={() => setShowNew(v => !v)}
                  onChange={e => setPasswordForm({ ...passwordForm, new_password: e.target.value })} placeholder="New password" />
              </Field>

              <Field id="sec_confirm" label="Confirm password" icon={<Lock size={12} />}>
                <PwField id="sec_confirm" value={passwordForm.confirm_password} show={showConfirm} onToggle={() => setShowConfirm(v => !v)}
                  onChange={e => setPasswordForm({ ...passwordForm, confirm_password: e.target.value })} placeholder="Confirm password" />
                {pwMatch && (
                  <p className="text-ui-sm text-state-vacant font-semibold mt-1.5 flex items-center gap-1">
                    <CheckCircle size={12} /> Passwords match
                  </p>
                )}
                {pwMismatch && (
                  <p className="text-ui-sm text-state-occupied font-semibold mt-1.5">Passwords don't match</p>
                )}
              </Field>
            </div>
          </div>
        </Panel>

      </div>
    </div>
  );
}