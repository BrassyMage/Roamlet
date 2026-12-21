import { useCallback, useEffect, useMemo, useState } from "react";
import TripWorkspace from "./App.jsx";
import ThemeToggle from "./ThemeToggle.jsx";
import {
  acceptTripInvitation,
  createTrip,
  deleteTrip,
  getProfile,
  inviteTripMember,
  listPendingInvitations,
  listTripMembers,
  listTrips,
  loadTripData,
  removeTripMember,
  setTripArchived,
  saveTripData,
  updateProfile,
} from "./lib/cloud.js";
import { isSupabaseConfigured, supabase } from "./lib/supabase.js";
import { clearLegacyTripAfterImport, formatDate, formatMoney, readLegacyTripForImport } from "./lib/tracker.js";

const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const makeId = () => `p-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const input = "min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[16px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-ocean focus:ring-4 focus:ring-sky-100";
const isStrongPassword = (value) => /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(value);
const isHttpUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
};

function initials(name = "") {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();
}

function Button({ children, variant = "primary", className = "", ...props }) {
  const styles = {
    primary: "bg-ocean text-white shadow-sm hover:bg-[#0e6c80]",
    secondary: "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
    quiet: "text-slate-500 hover:bg-slate-100 hover:text-slate-800",
    danger: "border border-rose-100 bg-rose-50 text-rose-700 hover:bg-rose-100",
  };
  return <button className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${styles[variant]} ${className}`} {...props}>{children}</button>;
}

function Field({ label, children }) {
  return <label className="block"><span className="mb-1.5 block text-sm font-semibold text-slate-700">{label}</span>{children}</label>;
}

function Panel({ children, className = "" }) {
  return <section className={`rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_8px_28px_rgba(27,61,77,0.045)] sm:p-6 ${className}`}>{children}</section>;
}

function Brand({ compact = false }) {
  return <div className={`flex items-center gap-3 ${compact ? "" : "mb-8"}`}>
    <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#e6f5f7] text-2xl text-ocean">☀</span>
    <span><span className="block text-lg font-extrabold tracking-tight text-navy">Roamlet</span><span className="block text-[10px] font-semibold tracking-[0.14em] text-slate-400">TRIPS, TOGETHER</span></span>
  </div>;
}

export default function Root() {
  const [theme, setTheme] = useState(() => localStorage.getItem("roamlet-theme") === "dark" ? "dark" : "light");
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [route, setRoute] = useState("trips");
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [profile, setProfile] = useState(null);
  const [trips, setTrips] = useState([]);
  const [pendingInvitations, setPendingInvitations] = useState([]);
  const [legacyTrip, setLegacyTrip] = useState(null);
  const [currentTrip, setCurrentTrip] = useState(null);
  const [workspace, setWorkspace] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    localStorage.setItem("roamlet-theme", theme);
  }, [theme]);

  const toggleTheme = () => setTheme((current) => current === "dark" ? "light" : "dark");

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthLoading(false);
      return undefined;
    }
    let active = true;
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setError(sessionError.message);
      setSession(data.session);
      setAuthLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === "PASSWORD_RECOVERY") setRecoveryMode(true);
      setSession(nextSession);
      if (!nextSession) {
        setRecoveryMode(false);
        setProfile(null);
        setTrips([]);
        setCurrentTrip(null);
        setWorkspace(null);
        setRoute("trips");
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const reloadTrips = useCallback(async () => {
    if (!session?.user) return;
    setLoading(true);
    setError("");
    try {
      const [tripRows, invites] = await Promise.all([
        listTrips(),
        listPendingInvitations(session.user.email),
      ]);
      setTrips(tripRows);
      setPendingInvitations(invites || []);
    } catch (loadError) {
      setError(loadError.message || "Could not load your trips.");
    } finally {
      setLoading(false);
    }
  }, [session?.user?.id, session?.user?.email]);

  useEffect(() => {
    if (!session?.user) return;
    let active = true;
    setLoading(true);
    Promise.all([getProfile(session.user.id), listTrips(), listPendingInvitations(session.user.email)])
      .then(([nextProfile, tripRows, invitations]) => {
        if (!active) return;
        setError("");
        setProfile(nextProfile);
        setTrips(tripRows);
        setPendingInvitations(invitations || []);
        try {
          setLegacyTrip(readLegacyTripForImport());
        } catch (legacyError) {
          setError(legacyError.message);
        }
      })
      .catch((loadError) => {
        if (active) setError(loadError.message || "Could not load your account.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [session?.user?.id]);

  async function openTrip(trip, initialPage = "dashboard") {
    setLoading(true);
    setError("");
    try {
      const data = await loadTripData(trip.id);
      setCurrentTrip(trip);
      setWorkspace({ data, initialPage, reloadKey: makeId() });
      setRoute("workspace");
    } catch (loadError) {
      setError(loadError.message || "Could not open this trip.");
    } finally {
      setLoading(false);
    }
  }

  async function reloadCurrentTrip() {
    if (!currentTrip) return;
    setLoading(true);
    setError("");
    try {
      const data = await loadTripData(currentTrip.id);
      setWorkspace({ data, initialPage: "dashboard", reloadKey: makeId() });
    } catch (loadError) {
      setError(loadError.message || "Could not reload this trip.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateTrip(values) {
    setLoading(true);
    setError("");
    try {
      const tripId = await createTrip(values);
      setCreateOpen(false);
      setNotice("Your trip is ready.");
      await reloadTrips();
      const createdData = await loadTripData(tripId);
      const createdTrip = {
        id: tripId,
        ...createdData.trip,
        archived: false,
        role: "owner",
        participants: createdData.participants.length,
        destinations: createdData.destinations.length,
        expenses: 0,
      };
      setCurrentTrip(createdTrip);
      setWorkspace({ data: createdData, initialPage: "dashboard", reloadKey: makeId() });
      setRoute("workspace");
    } catch (createError) {
      setError(createError.message || "Could not create your trip.");
    } finally {
      setLoading(false);
    }
  }

  async function handleImportLegacyTrip() {
    if (!legacyTrip) return;
    setLoading(true);
    setError("");
    let tripId;
    let localCopyRemovalFailed = false;
    const importData = {
      ...legacyTrip,
      trip: { ...legacyTrip.trip, destination: legacyTrip.trip.destination || "Destination to be decided" },
    };
    try {
      tripId = await createTrip({
        trip: importData.trip,
        participants: importData.participants,
        destinations: importData.destinations,
      });
      try {
        await saveTripData(tripId, importData);
      } catch (saveError) {
        await deleteTrip(tripId);
        throw saveError;
      }
      await reloadTrips();
      setLegacyTrip(null);
      try {
        clearLegacyTripAfterImport();
      } catch {
        localCopyRemovalFailed = true;
      }
      const imported = await loadTripData(tripId);
      const trip = {
        id: tripId,
        ...imported.trip,
        archived: false,
        role: "owner",
        participants: imported.participants.length,
        destinations: imported.destinations.length,
        expenses: imported.expenses.reduce((total, item) => total + item.amount, 0),
      };
      setCurrentTrip(trip);
      setWorkspace({ data: imported, initialPage: "dashboard", reloadKey: makeId() });
      setRoute("workspace");
      setNotice(localCopyRemovalFailed
        ? "Trip imported to the cloud, but the old browser copy could not be removed."
        : "Previous trip imported to your cloud account.");
      await reloadTrips();
    } catch (importError) {
      setError(importError.message || "Could not import the previous trip.");
    } finally {
      setLoading(false);
    }
  }

  async function handleArchive(trip) {
    try {
      await setTripArchived(trip.id, !trip.archived);
      setNotice(trip.archived ? "Trip restored to your list." : "Trip archived.");
      await reloadTrips();
    } catch (archiveError) {
      setError(archiveError.message);
    }
  }

  async function handleDeleteTrip(trip) {
    if (!window.confirm(`Permanently delete "${trip.name}" and all its trip records? This cannot be undone.`)) return;
    try {
      await deleteTrip(trip.id);
      setNotice("Trip deleted.");
      await reloadTrips();
    } catch (deleteError) {
      setError(deleteError.message);
    }
  }

  async function handleAcceptInvitation(invitation) {
    try {
      await acceptTripInvitation(invitation.id);
      setNotice(`You joined ${invitation.trips?.name || "the trip"}.`);
      await reloadTrips();
    } catch (acceptError) {
      setError(acceptError.message);
    }
  }

  async function handleSignOut() {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) setError(signOutError.message);
  }

  async function handleProfileSave(values) {
    try {
      const nextProfile = await updateProfile(session.user.id, values);
      setProfile(nextProfile);
      setNotice("Profile updated.");
      return true;
    } catch (profileError) {
      setError(profileError.message);
      return false;
    }
  }

  if (!isSupabaseConfigured) return <SetupScreen theme={theme} onToggleTheme={toggleTheme} />;
  if (authLoading) return <LoadingScreen label="Checking your Roamlet session…" theme={theme} onToggleTheme={toggleTheme} />;
  if (recoveryMode && session) return <AuthPage initialMode="reset" onDone={() => { setRecoveryMode(false); setRoute("trips"); }} theme={theme} onToggleTheme={toggleTheme} />;
  if (!session) return <AuthPage onAuthenticated={(nextSession) => setSession(nextSession)} theme={theme} onToggleTheme={toggleTheme} />;

  if (route === "workspace" && currentTrip && workspace) return <div>
    {error && <Toast message={error} type="error" onClose={() => setError("")} />}
    {notice && <Toast message={notice} onClose={() => setNotice("")} />}
    <TripWorkspace
      key={`${currentTrip.id}:${workspace.reloadKey}`}
      tripId={currentTrip.id}
      initialData={workspace.data}
      initialPage={workspace.initialPage}
      role={currentTrip.role || "owner"}
      user={session.user}
      profile={profile}
      theme={theme}
      onToggleTheme={toggleTheme}
      onBack={() => { setRoute("trips"); reloadTrips(); }}
      onSignOut={handleSignOut}
      onAccount={() => setProfileOpen(true)}
      onManageMembers={() => setMembersOpen(true)}
      onReload={reloadCurrentTrip}
    />
    {membersOpen && <MembersModal trip={currentTrip} currentUserId={session.user.id} onClose={() => setMembersOpen(false)} onLeftTrip={() => { setMembersOpen(false); setRoute("trips"); reloadTrips(); }} />}
    {profileOpen && <ProfileModal profile={profile} user={session.user} onClose={() => setProfileOpen(false)} onSave={handleProfileSave} />}
  </div>;

  if (route === "profile") return <ProfilePage profile={profile} user={session.user} theme={theme} onToggleTheme={toggleTheme} onBack={() => setRoute("trips")} onSave={handleProfileSave} onSignOut={handleSignOut} />;

  return <MyTripsPage
    user={session.user}
    profile={profile}
    theme={theme}
    onToggleTheme={toggleTheme}
    trips={trips}
    invitations={pendingInvitations}
    legacyTrip={legacyTrip}
    loading={loading}
    error={error}
    notice={notice}
    onClearError={() => setError("")}
    onClearNotice={() => setNotice("")}
    onCreate={() => setCreateOpen(true)}
    onOpen={openTrip}
    onEdit={(trip) => openTrip(trip, "settings")}
    onArchive={handleArchive}
    onDelete={handleDeleteTrip}
    onProfile={() => setRoute("profile")}
    onSignOut={handleSignOut}
    onAcceptInvite={handleAcceptInvitation}
    onImportLegacy={handleImportLegacyTrip}
    onRefresh={reloadTrips}
    createOpen={createOpen}
    onCloseCreate={() => setCreateOpen(false)}
    onCreateSubmit={handleCreateTrip}
  />;
}

function SetupScreen({ theme, onToggleTheme }) {
  return <div className="relative min-h-screen bg-[#f5f9fa] px-4 py-10"><div className="absolute right-4 top-4 z-10"><ThemeToggle theme={theme} onToggleTheme={onToggleTheme} /></div><div className="mx-auto max-w-2xl"><Brand /><Panel><h1 className="text-2xl font-extrabold text-navy">Connect your Supabase project</h1><p className="mt-2 text-sm leading-6 text-slate-600">Roamlet uses Supabase Authentication and PostgreSQL for private, cross-device trip data. Configure the public project URL and publishable key to continue.</p><ol className="mt-5 list-decimal space-y-3 pl-5 text-sm text-slate-700"><li>Copy <code className="rounded bg-slate-100 px-1.5 py-0.5">.env.example</code> to <code className="rounded bg-slate-100 px-1.5 py-0.5">.env.local</code>.</li><li>Set <code className="rounded bg-slate-100 px-1.5 py-0.5">VITE_SUPABASE_URL</code> and <code className="rounded bg-slate-100 px-1.5 py-0.5">VITE_SUPABASE_ANON_KEY</code> using your Supabase project API settings.</li><li>Apply the SQL migration at <code className="rounded bg-slate-100 px-1.5 py-0.5">supabase/migrations/202612210001_initial_schema.sql</code> in the Supabase SQL editor.</li><li>Restart the development server and configure email confirmation and password-reset redirect URLs in Supabase Auth.</li></ol><p className="mt-5 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">Never put a service-role key in the Vite environment or frontend. The browser uses only the publishable/anon key; Row Level Security protects database access.</p></Panel></div></div>;
}

function LoadingScreen({ label, theme, onToggleTheme }) {
  return <div className="relative flex min-h-screen items-center justify-center bg-[#f5f9fa] px-4 text-sm font-semibold text-slate-500"><div className="absolute right-4 top-4"><ThemeToggle theme={theme} onToggleTheme={onToggleTheme} /></div><span className="mr-3 h-5 w-5 animate-spin rounded-full border-2 border-ocean border-t-transparent" />{label}</div>;
}

function AuthPage({ initialMode = "login", onAuthenticated, onDone, theme, onToggleTheme }) {
  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    const cleanEmail = email.trim().toLowerCase();
    if ((mode === "login" || mode === "signup" || mode === "forgot") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (mode === "signup" && !isStrongPassword(password)) {
      setError("Use at least 8 characters, including an uppercase letter, a lowercase letter, and a number.");
      return;
    }
    if (mode === "signup" && password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    if (mode === "reset" && !isStrongPassword(password)) {
      setError("Use at least 8 characters, including an uppercase letter, a lowercase letter, and a number.");
      return;
    }
    if (mode === "reset" && password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "signup") {
        if (!name.trim()) throw new Error("Enter your full name.");
        const { data, error: authError } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { data: { full_name: name.trim() }, emailRedirectTo: window.location.origin },
        });
        if (authError) throw authError;
        if (data.session) onAuthenticated?.(data.session);
        else setMessage("Check your email for a verification link, then come back to sign in.");
      } else if (mode === "login") {
        const { data, error: authError } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (authError) throw authError;
        onAuthenticated?.(data.session);
      } else if (mode === "forgot") {
        const { error: authError } = await supabase.auth.resetPasswordForEmail(cleanEmail, { redirectTo: window.location.origin });
        if (authError) throw authError;
        setMessage("If an account exists for that address, a password reset link is on its way.");
      } else {
        const { error: authError } = await supabase.auth.updateUser({ password });
        if (authError) throw authError;
        setMessage("Your password has been updated.");
        window.setTimeout(() => onDone?.(), 900);
      }
    } catch (authError) {
      setError(authError.message || "Authentication failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const titles = { login: "Welcome back", signup: "Create your account", forgot: "Reset your password", reset: "Choose a new password" };
  return <div className="relative min-h-screen bg-[#f5f9fa] lg:grid lg:grid-cols-2">
    <div className="absolute right-4 top-4 z-20"><ThemeToggle theme={theme} onToggleTheme={onToggleTheme} /></div>
    <div className="relative hidden min-h-screen overflow-hidden bg-gradient-to-br from-[#d6eff2] via-[#f2f7f1] to-[#f4e9d2] p-12 lg:flex lg:flex-col lg:justify-between">
      <Brand />
      <div className="relative z-10 max-w-xl pb-10"><p className="text-xs font-bold uppercase tracking-[0.18em] text-ocean">Make room for the good days</p><h1 className="mt-4 text-5xl font-extrabold leading-tight tracking-tight text-navy">Your next story starts with a trip.</h1><p className="mt-5 max-w-md text-lg leading-8 text-slate-600">Bring the plan, the people, and the shared costs together—wherever the road takes you.</p></div>
      <div className="absolute -bottom-28 -right-20 h-96 w-96 rounded-full border-[42px] border-white/45" /><div className="absolute bottom-28 right-20 h-36 w-36 rounded-full bg-white/40" />
      <p className="relative z-10 text-xs font-medium text-slate-500">A little less logistics. A lot more living.</p>
    </div>
    <div className="flex min-h-screen items-center justify-center px-4 py-8 sm:px-8">
      <div className="w-full max-w-md"><div className="mb-7 lg:hidden"><Brand compact /></div>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-ocean">Roamlet account</p><h2 className="mt-2 text-3xl font-extrabold tracking-tight text-navy">{titles[mode]}</h2><p className="mt-2 text-sm leading-6 text-slate-500">{mode === "signup" ? "Join Roamlet and keep all your trips in one place." : mode === "forgot" ? "We’ll email you a secure password reset link." : mode === "reset" ? "Set a new password for your account." : "Sign in to pick up where your next adventure left off."}</p>
        <form className="mt-7 space-y-4" onSubmit={submit} noValidate>
          {mode === "signup" && <Field label="Full name"><input className={input} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required /></Field>}
          {(mode === "login" || mode === "signup" || mode === "forgot") && <Field label="Email address"><input className={input} type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></Field>}
          {(mode === "login" || mode === "signup" || mode === "reset") && <Field label="Password"><input className={input} type={showPassword ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} /></Field>}
          {(mode === "signup" || mode === "reset") && <Field label="Confirm password"><input className={input} type={showPassword ? "text" : "password"} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required minLength={8} /></Field>}
          {(mode === "login" || mode === "signup" || mode === "reset") && <label className="flex items-center gap-2 text-xs font-medium text-slate-500"><input type="checkbox" className="h-4 w-4 accent-[#127b91]" checked={showPassword} onChange={(event) => setShowPassword(event.target.checked)} />Show password</label>}
          {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-700">{error}</p>}
          {message && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">{message}</p>}
          <Button className="w-full" disabled={busy}>{busy ? "Please wait…" : mode === "signup" ? "Create account" : mode === "login" ? "Sign in" : mode === "forgot" ? "Send reset link" : "Update password"}</Button>
        </form>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-sm">
          {mode === "login" && <><button className="font-semibold text-ocean hover:text-navy" onClick={() => setMode("forgot")}>Forgot password?</button><span className="text-slate-500">New here? <button className="font-semibold text-ocean" onClick={() => setMode("signup")}>Create account</button></span></>}
          {mode === "signup" && <span className="text-slate-500">Already have an account? <button className="font-semibold text-ocean" onClick={() => setMode("login")}>Sign in</button></span>}
          {mode === "forgot" && <button className="font-semibold text-ocean" onClick={() => setMode("login")}>Back to sign in</button>}
        </div>
      </div>
    </div>
  </div>;
}

function MyTripsPage(props) {
  const {
    user, profile, theme, onToggleTheme, trips, invitations, legacyTrip, loading, error, notice, onClearError, onClearNotice,
    onCreate, onOpen, onEdit, onArchive, onDelete, onProfile, onSignOut, onAcceptInvite, onRefresh,
    onImportLegacy,
    createOpen, onCloseCreate, onCreateSubmit,
  } = props;
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sort, setSort] = useState("newest");
  const counts = useMemo(() => trips.reduce((result, trip) => {
    const status = tripStatus(trip);
    result[status.key] = (result[status.key] || 0) + 1;
    result.people += trip.participants;
    return result;
  }, { planning: 0, upcoming: 0, ongoing: 0, completed: 0, archived: 0, people: 0 }), [trips]);
  const filteredTrips = useMemo(() => trips
    .filter((trip) => `${trip.name} ${trip.destination}`.toLowerCase().includes(query.trim().toLowerCase()))
    .filter((trip) => statusFilter === "all" || tripStatus(trip).key === statusFilter)
    .sort((a, b) => sort === "oldest"
      ? new Date(a.createdAt) - new Date(b.createdAt)
      : sort === "upcoming"
        ? (a.startDate || "9999-12-31").localeCompare(b.startDate || "9999-12-31")
        : new Date(b.createdAt) - new Date(a.createdAt)), [trips, query, statusFilter, sort]);
  const [createBusy, setCreateBusy] = useState(false);
  async function submitTrip(values) {
    setCreateBusy(true);
    try {
      await onCreateSubmit(values);
    } finally {
      setCreateBusy(false);
    }
  }
  return <div className="min-h-screen bg-[#f5f9fa] text-slate-800">
    <header className="sticky top-0 z-20 border-b border-slate-100 bg-white/95 px-4 py-3 backdrop-blur-md sm:px-7 lg:px-10"><div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4"><Brand compact /><div className="flex items-center gap-2"><ThemeToggle theme={theme} onToggleTheme={onToggleTheme} /><button onClick={onProfile} className="flex h-10 items-center gap-2 rounded-full px-2 text-left hover:bg-slate-50"><span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-sky-100 text-xs font-bold text-ocean">{profile?.avatar_url ? <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" /> : initials(profile?.full_name || user.email)}</span><span className="hidden max-w-40 sm:block"><span className="block truncate text-xs font-bold text-navy">{profile?.full_name || "Your account"}</span><span className="block truncate text-[10px] text-slate-400">{user.email}</span></span></button><Button variant="secondary" className="hidden sm:inline-flex" onClick={onSignOut}>Sign out</Button><Button onClick={onCreate}><span className="text-lg leading-none">+</span><span className="hidden sm:inline">Create new trip</span><span className="sm:hidden">Create</span></Button></div></div></header>
    <main className="mx-auto max-w-[1440px] px-4 pb-14 pt-7 sm:px-7 sm:pt-9 lg:px-10">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-ocean">Your travel space</p><h1 className="mt-1 text-3xl font-extrabold tracking-tight text-navy sm:text-4xl">My Trips</h1><p className="mt-2 text-sm text-slate-500">Welcome{profile?.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}. Your next adventure is taking shape.</p></div><div className="flex gap-2"><Button variant="secondary" className="sm:hidden" onClick={onSignOut}>Sign out</Button><Button onClick={onCreate}>＋ Create new trip</Button></div></div>
      {error && <Toast message={error} type="error" onClose={onClearError} />}
      {notice && <Toast message={notice} onClose={onClearNotice} />}
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5"><SummaryCard label="Total trips" value={trips.length} /><SummaryCard label="Upcoming" value={counts.upcoming} /><SummaryCard label="Ongoing" value={counts.ongoing} /><SummaryCard label="Completed" value={counts.completed} /><SummaryCard label="Trip participants" value={counts.people} /></div>
      {invitations.length > 0 && <Panel className="mb-6 border-sky-100 bg-sky-50/50"><h2 className="font-bold text-navy">Trip invitations</h2><div className="mt-3 space-y-2">{invitations.map((invite) => <div key={invite.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3"><div><p className="text-sm font-bold text-navy">{invite.trips?.name || "Shared trip"}</p><p className="text-xs text-slate-500">{invite.trips?.destination || "Trip invitation"} · invited as {invite.role}</p></div><Button onClick={() => onAcceptInvite(invite)}>Accept invitation</Button></div>)}</div></Panel>}
      {legacyTrip && <Panel className="mb-6 border-amber-100 bg-amber-50/60"><div className="flex flex-wrap items-center justify-between gap-4"><div><h2 className="font-bold text-navy">Import a trip from this browser?</h2><p className="mt-1 text-sm text-slate-600">We found “{legacyTrip.trip.name}” with {legacyTrip.expenses.length} expenses. Import it once into your cloud account; the original local copy is removed only after the cloud save succeeds.</p></div><Button onClick={onImportLegacy} disabled={loading}>{loading ? "Importing…" : "Import previous trip"}</Button></div></Panel>}
      <Panel>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold text-navy">All trips</h2><p className="mt-1 text-sm text-slate-500">{trips.length} adventure{trips.length === 1 ? "" : "s"} in your space</p></div><Button variant="secondary" onClick={onRefresh} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</Button></div>
        <div className="mb-5 grid gap-3 sm:grid-cols-[1fr_180px_170px]"><input className={input} type="search" aria-label="Search trips" placeholder="Search trips or destinations" value={query} onChange={(event) => setQuery(event.target.value)} /><select className={input} aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All statuses</option>{["planning", "upcoming", "ongoing", "completed", "archived"].map((item) => <option key={item} value={item}>{item[0].toUpperCase() + item.slice(1)}</option>)}</select><select className={input} aria-label="Sort trips" value={sort} onChange={(event) => setSort(event.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="upcoming">Upcoming first</option></select></div>
        {loading && !trips.length ? <div className="py-16 text-center text-sm text-slate-500">Loading your trips…</div>
          : filteredTrips.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{filteredTrips.map((trip) => <TripCard key={trip.id} trip={trip} onOpen={() => onOpen(trip)} onEdit={() => onEdit(trip)} onArchive={() => onArchive(trip)} onDelete={() => onDelete(trip)} />)}</div>
            : trips.length ? <EmptyTrips title="No trips match those filters" detail="Try changing your search or status filter." />
              : <EmptyTrips title="No trips yet. Start planning your next adventure!" detail="Create a trip to bring your schedule, crew, and shared expenses together." action={<Button onClick={onCreate}>Create your first trip</Button>} />}
      </Panel>
    </main>
    {createOpen && <CreateTripModal user={user} profile={profile} onClose={onCloseCreate} onSubmit={submitTrip} busy={createBusy} />}
  </div>;
}

function SummaryCard({ label, value }) {
  return <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm"><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-1 text-2xl font-extrabold text-navy">{value}</p></div>;
}

function tripStatus(trip) {
  if (trip.archived) return { key: "archived", label: "Archived" };
  const now = today();
  if (!trip.startDate) return { key: "planning", label: "Planning" };
  if (trip.endDate && trip.endDate < now) return { key: "completed", label: "Completed" };
  if (trip.startDate > now) return { key: "upcoming", label: "Upcoming" };
  return { key: "ongoing", label: "Ongoing" };
}

function TripCard({ trip, onOpen, onEdit, onArchive, onDelete }) {
  const status = tripStatus(trip);
  const dates = trip.startDate ? `${formatDate(trip.startDate)}${trip.endDate ? ` – ${formatDate(trip.endDate)}` : ""}` : "Dates to be decided";
  const canAdmin = trip.role === "owner" || trip.role === "admin";
  return <article className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
    <button className="relative block h-40 w-full overflow-hidden bg-gradient-to-br from-[#d7eef1] via-[#edf6ee] to-[#f1e7d0] text-left" onClick={onOpen} aria-label={`Open ${trip.name}`}>
      {trip.coverPhoto && <img src={trip.coverPhoto} alt="" className="absolute inset-0 h-full w-full object-cover" />}
      <span className="absolute inset-0 bg-gradient-to-t from-navy/45 via-transparent to-transparent" />
      <span className={`absolute right-3 top-3 rounded-full px-3 py-1 text-xs font-bold ${status.key === "ongoing" ? "bg-emerald-100 text-emerald-800" : status.key === "archived" ? "bg-slate-100 text-slate-600" : "bg-white/90 text-ocean"}`}>{status.label}</span>
      <span className="absolute bottom-3 left-4 text-lg font-extrabold text-white drop-shadow">{trip.destination || "Destination to be decided"}</span>
    </button>
    <div className="p-4"><button className="text-left text-lg font-extrabold text-navy hover:text-ocean" onClick={onOpen}>{trip.name}</button><p className="mt-1 text-xs text-slate-500">{dates}</p><div className="mt-4 grid grid-cols-2 gap-2"><Mini label="Budget" value={formatMoney(trip.budget, trip.currency)} /><Mini label="Spent" value={formatMoney(trip.expenses, trip.currency)} /><Mini label="People" value={trip.participants} /><Mini label="Stops" value={trip.destinations} /></div><div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3"><Button className="flex-1" onClick={onOpen}>Open trip</Button>{canAdmin && <Button variant="secondary" onClick={onEdit} aria-label={`Edit ${trip.name}`}>Edit</Button>}{canAdmin && <button className="h-11 rounded-xl px-3 text-xs font-semibold text-slate-500 hover:bg-slate-50" onClick={onArchive}>{trip.archived ? "Restore" : "Archive"}</button>}{trip.role === "owner" && <button className="h-11 rounded-xl px-3 text-xs font-semibold text-rose-600 hover:bg-rose-50" onClick={onDelete}>Delete</button>}</div></div>
  </article>;
}

function Mini({ label, value }) {
  return <div className="rounded-xl bg-slate-50 px-3 py-2"><p className="text-[10px] font-medium text-slate-500">{label}</p><p className="mt-0.5 truncate text-xs font-bold text-navy">{value}</p></div>;
}

function EmptyTrips({ title, detail, action }) {
  return <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-5 py-12 text-center"><span className="mb-3 text-3xl text-ocean">☀</span><h3 className="font-semibold text-navy">{title}</h3><p className="mt-1 max-w-sm text-sm text-slate-500">{detail}</p>{action && <div className="mt-4">{action}</div>}</div>;
}

function CreateTripModal({ user, profile, onClose, onSubmit, busy }) {
  const [step, setStep] = useState(0);
  const [trip, setTrip] = useState({ name: "", destination: "", description: "", coverPhoto: "", startDate: "", endDate: "", budget: 0, currency: "PHP" });
  const [participantsText, setParticipantsText] = useState("");
  const [destinationsText, setDestinationsText] = useState("");
  const [error, setError] = useState("");
  const steps = ["Basics", "Schedule", "Budget", "Participants", "Destinations"];
  function update(key, value) {
    setTrip((current) => ({ ...current, [key]: key === "budget" ? Math.round((Number.parseFloat(value) || 0) * 100) : value }));
  }
  async function submit(event) {
    event.preventDefault();
    setError("");
    if (step < steps.length - 1) {
      if (step === 0 && (!trip.name.trim() || !trip.destination.trim())) {
        setError("Add a trip name and main destination to continue.");
        return;
      }
      if (step === 0 && trip.coverPhoto && !isHttpUrl(trip.coverPhoto)) {
        setError("Use a valid http or https address for the cover photo.");
        return;
      }
      if (step === 2 && trip.budget < 0) {
        setError("The overall budget cannot be negative.");
        return;
      }
      if (trip.startDate && trip.endDate && trip.endDate < trip.startDate) {
        setError("End date must be on or after the start date.");
        return;
      }
      setStep((current) => current + 1);
      return;
    }
    const names = participantsText.split(/[\n,]+/).map((name) => name.trim()).filter(Boolean);
    const ownerName = profile?.full_name?.trim() || user.email.split("@")[0];
    const participantNames = [...new Set([ownerName, ...names])];
    const participants = participantNames.map((name, index) => ({
      id: makeId(),
      name,
      email: name === ownerName ? user.email : "",
      color: ["#eaa27c", "#7fa7cf", "#a38ac1", "#72a993", "#d1859b"][index % 5],
    }));
    const destinations = destinationsText.split(/\n+/).map((line) => line.trim()).filter(Boolean).map((line, index) => {
      const [place, type = "Other"] = line.split("|").map((value) => value.trim());
      return { id: `d-${Date.now()}-${index}`, name: place, type, location: "", mapUrl: "", date: "", time: "", budget: 0, notes: "", reminder: "", photo: "", activities: [], order: index };
    }).filter((destination) => destination.name);
    await onSubmit({ trip: { ...trip, name: trip.name.trim(), destination: trip.destination.trim(), description: trip.description.trim() }, participants, destinations });
  }
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}><div role="dialog" aria-modal="true" className="max-h-[94dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:max-h-[90vh] sm:max-w-2xl sm:rounded-3xl sm:p-7">
    <div className="mb-5 flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.15em] text-ocean">New adventure · {step + 1} of {steps.length}</p><h2 className="mt-1 text-2xl font-extrabold text-navy">Create a trip</h2></div><button className="h-10 w-10 rounded-full bg-slate-50 text-slate-500" onClick={onClose} disabled={busy}>×</button></div>
    <div className="mb-6 flex gap-1">{steps.map((label, index) => <div key={label} className={`h-1.5 flex-1 rounded-full ${index <= step ? "bg-ocean" : "bg-slate-100"}`} />)}</div>
    <form className="space-y-4" onSubmit={submit}>
      {step === 0 && <><Field label="Trip name"><input className={input} autoFocus value={trip.name} onChange={(event) => update("name", event.target.value)} placeholder="e.g. Cebu City Food Trip" maxLength={70} required /></Field><Field label="Main destination"><input className={input} value={trip.destination} onChange={(event) => update("destination", event.target.value)} placeholder="City, region, or country" maxLength={100} required /></Field><Field label="Description"><textarea className={`${input} min-h-24`} value={trip.description} onChange={(event) => update("description", event.target.value)} placeholder="What are you looking forward to?" maxLength={300} /></Field><Field label="Cover photo URL (optional)"><input className={input} type="url" value={trip.coverPhoto} onChange={(event) => update("coverPhoto", event.target.value)} placeholder="https://…" /></Field></>}
      {step === 1 && <div className="grid gap-4 sm:grid-cols-2"><Field label="Start date"><input className={input} type="date" value={trip.startDate} onChange={(event) => update("startDate", event.target.value)} /></Field><Field label="End date"><input className={input} type="date" value={trip.endDate} onChange={(event) => update("endDate", event.target.value)} /></Field></div>}
      {step === 2 && <div className="grid gap-4 sm:grid-cols-2"><Field label="Overall trip budget"><input className={input} type="number" min="0" step="0.01" value={(trip.budget / 100).toFixed(2)} onChange={(event) => update("budget", event.target.value)} /></Field><Field label="Currency"><select className={input} value={trip.currency} onChange={(event) => update("currency", event.target.value)}><option value="PHP">PHP — Philippine Peso (₱)</option><option value="USD">USD — US Dollar ($)</option><option value="SGD">SGD — Singapore Dollar (S$)</option><option value="AUD">AUD — Australian Dollar (A$)</option><option value="JPY">JPY — Japanese Yen (¥)</option></select></Field></div>}
      {step === 3 && <><p className="rounded-xl bg-sky-50 p-3 text-sm text-slate-600">You’ll be added as a tripmate. Add friends’ names now, or add participants after the trip is created.</p><Field label="Friends’ names (one per line or separated by commas)"><textarea className={`${input} min-h-32`} value={participantsText} onChange={(event) => setParticipantsText(event.target.value)} placeholder={"Alex Rivera\nSam Lee"} /></Field></>}
      {step === 4 && <><Field label="Additional places (optional; one per line)"><textarea className={`${input} min-h-36`} value={destinationsText} onChange={(event) => setDestinationsText(event.target.value)} placeholder={"Place name | Category\nIsland stop | Island\nDinner place | Restaurant"} /></Field><p className="text-xs text-slate-500">Skip this step if you’d rather add itinerary stops later.</p></>}
      {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-700">{error}</p>}
      <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-between"><Button type="button" variant="secondary" onClick={() => step === 0 ? onClose() : setStep((current) => current - 1)} disabled={busy}>{step === 0 ? "Cancel" : "Back"}</Button><Button disabled={busy}>{busy ? "Saving trip…" : step === steps.length - 1 ? "Create trip" : "Continue"}</Button></div>
    </form>
  </div></div>;
}

function ProfilePage({ profile, user, theme, onToggleTheme, onBack, onSave, onSignOut }) {
  const [fullName, setFullName] = useState(profile?.full_name || "");
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url || "");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function save(event) {
    event.preventDefault();
    if (!fullName.trim()) return setError("Enter your full name.");
    if (avatarUrl && !isHttpUrl(avatarUrl)) return setError("Use a valid http or https profile photo URL.");
    setError("");
    if (await onSave({ fullName, avatarUrl })) setMessage("Profile details saved.");
  }
  async function changePassword(event) {
    event.preventDefault();
    setError("");
    if (!isStrongPassword(password)) return setError("Use at least 8 characters, including an uppercase letter, a lowercase letter, and a number.");
    const { error: passwordError } = await supabase.auth.updateUser({ password });
    if (passwordError) setError(passwordError.message);
    else { setPassword(""); setMessage("Password updated."); }
  }
  return <div className="min-h-screen bg-[#f5f9fa] px-4 py-8 sm:px-8"><div className="mx-auto max-w-3xl"><div className="mb-6 flex items-center justify-between gap-3"><Brand compact /><div className="flex items-center gap-2"><ThemeToggle theme={theme} onToggleTheme={onToggleTheme} /><Button variant="secondary" onClick={onBack}>Back to My Trips</Button></div></div><h1 className="mb-5 text-3xl font-extrabold text-navy">Your account</h1><div className="grid gap-5 md:grid-cols-2"><Panel><h2 className="font-bold text-navy">Profile</h2><form className="mt-4 space-y-4" onSubmit={save}><Field label="Full name"><input className={input} value={fullName} onChange={(event) => setFullName(event.target.value)} required /></Field><Field label="Email address"><input className={`${input} bg-slate-50`} value={user.email || ""} readOnly /></Field><Field label="Profile photo URL (optional)"><input className={input} type="url" value={avatarUrl} onChange={(event) => setAvatarUrl(event.target.value)} /></Field>{avatarUrl && isHttpUrl(avatarUrl) && <img src={avatarUrl} alt="Profile preview" className="h-20 w-20 rounded-full object-cover" />}<p className="text-xs text-slate-500">Account created {profile?.created_at ? formatDate(profile.created_at.slice(0, 10)) : "recently"}.</p><Button>Save profile</Button></form></Panel><Panel><h2 className="font-bold text-navy">Security</h2><form className="mt-4 space-y-4" onSubmit={changePassword}><Field label="New password"><input className={input} type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} required /></Field><Button variant="secondary">Change password</Button></form><div className="mt-8 border-t border-slate-100 pt-5"><p className="text-sm text-slate-500">Signed in as {user.email}</p><Button className="mt-3" variant="danger" onClick={onSignOut}>Sign out</Button></div></Panel></div>{message && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}{error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}</div></div>;
}

function ProfileModal({ profile, user, onClose, onSave }) {
  const [fullName, setFullName] = useState(profile?.full_name || "");
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url || "");
  const [error, setError] = useState("");
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 p-4 sm:items-center"><Panel className="w-full max-w-md"><div className="flex items-center justify-between"><h2 className="text-lg font-bold text-navy">Account</h2><button className="text-2xl text-slate-400" onClick={onClose}>×</button></div><p className="mt-1 truncate text-sm text-slate-500">{user.email}</p><form className="mt-4 space-y-3" onSubmit={async (event) => { event.preventDefault(); if (!fullName.trim()) return setError("Enter your full name."); if (avatarUrl && !isHttpUrl(avatarUrl)) return setError("Use a valid http or https profile photo URL."); if (await onSave({ fullName, avatarUrl })) onClose(); }}><Field label="Full name"><input className={input} value={fullName} onChange={(event) => setFullName(event.target.value)} required /></Field><Field label="Profile photo URL"><input className={input} type="url" value={avatarUrl} onChange={(event) => setAvatarUrl(event.target.value)} /></Field>{avatarUrl && isHttpUrl(avatarUrl) && <img src={avatarUrl} alt="Profile preview" className="h-16 w-16 rounded-full object-cover" />}{error && <p role="alert" className="text-sm text-rose-700">{error}</p>}<Button className="w-full">Save profile</Button></form></Panel></div>;
}

function MembersModal({ trip, currentUserId, onClose, onLeftTrip }) {
  const [members, setMembers] = useState([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("editor");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const canManage = trip.role === "owner" || trip.role === "admin";
  const refresh = useCallback(async () => {
    try {
      setMembers(await listTripMembers(trip.id));
    } catch (loadError) {
      setError(loadError.message);
    }
  }, [trip.id]);
  useEffect(() => { refresh(); }, [refresh]);
  async function sendInvite(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await inviteTripMember(trip.id, email, role);
      setEmail("");
      await refresh();
    } catch (inviteError) {
      setError(inviteError.message || "Invitation could not be sent.");
    } finally {
      setBusy(false);
    }
  }
  async function remove(member) {
    if (!window.confirm(`Remove ${member.invited_email} from this trip?`)) return;
    try {
      await removeTripMember(member.id);
      if (member.user_id === currentUserId) onLeftTrip();
      else await refresh();
    } catch (removeError) {
      setError(removeError.message);
    }
  }
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 p-0 sm:items-center sm:p-4"><Panel className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-b-none sm:rounded-2xl"><div className="flex items-start justify-between gap-3"><div><h2 className="text-xl font-bold text-navy">Share {trip.name}</h2><p className="mt-1 text-sm text-slate-500">Invite registered Roamlet users and choose their access role.</p></div><button className="h-10 w-10 rounded-full bg-slate-50 text-xl text-slate-500" onClick={onClose}>×</button></div>
    {canManage && <form className="mt-5 grid gap-2 sm:grid-cols-[1fr_135px_auto]" onSubmit={sendInvite}><input className={input} type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="friend@example.com" required /><select className={input} value={role} onChange={(event) => setRole(event.target.value)}><option value="admin">Admin</option><option value="editor">Editor</option><option value="viewer">Viewer</option></select><Button disabled={busy}>{busy ? "Sending…" : "Invite"}</Button></form>}
    {error && <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
    <div className="mt-5 space-y-2">{members.map((member) => <div key={member.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3"><div className="min-w-0"><p className="truncate text-sm font-semibold text-navy">{member.invited_email}</p><p className="text-xs capitalize text-slate-500">{member.role} · {member.status}</p></div>{member.user_id === currentUserId && member.role !== "owner" ? <button className="rounded-lg px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50" onClick={() => remove(member)}>Leave trip</button> : canManage && member.role !== "owner" && <button className="rounded-lg px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50" onClick={() => remove(member)}>Remove</button>}</div>)}{!members.length && <p className="py-5 text-center text-sm text-slate-500">No members found.</p>}</div>
  </Panel></div>;
}

function Toast({ message, type = "success", onClose }) {
  return <div role={type === "error" ? "alert" : "status"} className={`fixed bottom-5 left-1/2 z-[70] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-xl ${type === "error" ? "bg-rose-600" : "bg-navy"}`}><span>{message}</span><button aria-label="Dismiss" className="font-bold opacity-80" onClick={onClose}>×</button></div>;
}
