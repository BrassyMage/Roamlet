import { useEffect, useMemo, useRef, useState } from "react";
import {
  calculateSettlements,
  CATEGORIES,
  CATEGORY_COLORS,
  DEFAULT_DESTINATION_CATEGORIES,
  formatDate,
  formatMoney,
  getDestinationSummary,
  getExpenseShares,
  getParticipantSummary,
  getTotals,
} from "./lib/tracker.js";
import { saveTripData, subscribeToTripUpdates } from "./lib/cloud.js";
import ThemeToggle from "./ThemeToggle.jsx";

const NAV_ITEMS = [
  { id: "dashboard", label: "Overview", icon: "home" },
  { id: "itinerary", label: "Itinerary", icon: "map" },
  { id: "destinations", label: "Destinations", icon: "sun" },
  { id: "expenses", label: "Expenses", icon: "receipt" },
  { id: "participants", label: "People", icon: "users" },
  { id: "payments", label: "Payments", icon: "wallet" },
  { id: "settlements", label: "Settle up", icon: "arrows" },
];

const MOBILE_NAV_ITEMS = [
  { id: "dashboard", label: "Home", icon: "home" },
  { id: "itinerary", label: "Plan", icon: "map" },
  { id: "destinations", label: "Places", icon: "sun" },
  { id: "expenses", label: "Bills", icon: "receipt" },
  { id: "participants", label: "People", icon: "users" },
  { id: "payments", label: "Pay", icon: "wallet" },
  { id: "settlements", label: "Settle", icon: "arrows" },
  { id: "settings", label: "Settings", icon: "settings" },
];

const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const makeId = (prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const toCents = (value) => Math.round((Number.parseFloat(value) || 0) * 100);
const fromCents = (value) => ((Number(value) || 0) / 100).toFixed(2);
const initials = (name = "") => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();
const isHttpUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
};

function Icon({ name, size = 20, className = "" }) {
  const paths = {
    home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></>,
    receipt: <><path d="M5 3h14v18l-3-2-4 2-4-2-3 2z" /><path d="M8 8h8M8 12h8M8 16h3" /></>,
    users: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1zM16 5.2a3 3 0 0 1 0 5.6M18 14a5 5 0 0 1 3 4.5V20h-3" /></>,
    wallet: <><rect x="3" y="5" width="18" height="15" rx="2" /><path d="M3 9h18M16 15h.01M7 5V3h10v2" /></>,
    arrows: <><path d="M7 7h13l-3-3M17 17H4l3 3" /><path d="M20 7 8 19M4 17 16 5" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z" /></>,
    map: <><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z" /><path d="M9 3v15m6-12v15" /><circle cx="12" cy="9" r="1.5" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></>,
    download: <><path d="M12 3v12m-5-5 5 5 5-5" /><path d="M5 17v4h14v-4" /></>,
    print: <><path d="M6 9V3h12v6M6 17H4V9h16v8h-2" /><path d="M7 14h10v7H7zM17 12h.01" /></>,
    trash: <><path d="M4 7h16M10 11v6M14 11v6M5 7l1 14h12l1-14M9 7V4h6v3" /></>,
    edit: <><path d="m4 16.5-.8 4.3 4.3-.8L20 7.5 16.5 4z" /><path d="m14.5 6 3.5 3.5" /></>,
    chevron: <path d="m9 18 6-6-6-6" />,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
    sparkles: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" /><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z" /></>,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  };
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.sparkles}</svg>;
}

function Avatar({ person, size = "md" }) {
  const classes = size === "sm" ? "h-8 w-8 text-[11px]" : "h-10 w-10 text-xs";
  return <span className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white ${classes}`} style={{ backgroundColor: person?.color || "#91a6b0" }} aria-label={person?.name || "Participant"}>{initials(person?.name || "?")}</span>;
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

function Panel({ children, className = "", ...props }) {
  return <section className={`rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_8px_28px_rgba(27,61,77,0.045)] sm:p-6 ${className}`} {...props}>{children}</section>;
}

function SectionTitle({ title, subtitle, action }) {
  return <div className="mb-5 flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-base font-bold text-navy">{title}</h2>{subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}</div>{action}</div>;
}

function EmptyState({ title, detail, action }) {
  return <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-5 py-10 text-center"><span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-ocean"><Icon name="sparkles" size={22} /></span><h3 className="font-semibold text-navy">{title}</h3><p className="mt-1 max-w-xs text-sm text-slate-500">{detail}</p>{action && <div className="mt-4">{action}</div>}</div>;
}

function Modal({ title, description, onClose, children, wide = false }) {
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><div role="dialog" aria-modal="true" aria-labelledby="modal-title" className={`max-h-[94dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:max-h-[90vh] sm:rounded-3xl sm:p-7 ${wide ? "sm:max-w-2xl" : "sm:max-w-lg"}`}><div className="mb-6 flex items-start justify-between gap-4"><div><h2 id="modal-title" className="text-xl font-bold text-navy">{title}</h2>{description && <p className="mt-1 text-sm text-slate-500">{description}</p>}</div><button className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-50 text-slate-500 hover:bg-slate-100" onClick={onClose} aria-label="Close dialog"><Icon name="close" /></button></div>{children}</div></div>;
}

function Field({ label, children, className = "" }) {
  return <label className={`block ${className}`}><span className="mb-1.5 block text-sm font-semibold text-slate-700">{label}</span>{children}</label>;
}

const inputClass = "min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[16px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-ocean focus:ring-4 focus:ring-sky-100";

function App({ tripId, initialData, initialPage = "dashboard", role = "owner", user, profile, theme, onToggleTheme, onBack, onSignOut, onAccount, onManageMembers, onReload }) {
  const [data, setDataUnsafe] = useState(initialData);
  const [page, setPage] = useState(initialPage);
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState(null);
  const [saveError, setSaveError] = useState("");
  const [filters, setFilters] = useState({ query: "", category: "all", participant: "all", destination: "all", from: "", to: "" });
  const [paymentFilters, setPaymentFilters] = useState({ participant: "all", from: "", to: "" });
  const [saveState, setSaveState] = useState("saved");
  const saveQueue = useRef(Promise.resolve());
  const lastSavedData = useRef(initialData);
  const version = useRef(initialData.trip.updatedAt);
  const savingNow = useRef(false);
  const [remoteChange, setRemoteChange] = useState(false);

  function setData(updater) {
    if (role === "viewer") {
      notify("This trip is view-only for your account.", "error");
      return;
    }
    setDataUnsafe(updater);
  }

  useEffect(() => {
    if (data === lastSavedData.current) return undefined;
    lastSavedData.current = data;
    if (role === "viewer") return undefined;
    const snapshot = data;
    setSaveState("saving");
    const save = saveQueue.current.catch(() => undefined).then(async () => {
      savingNow.current = true;
      try {
        const updatedAt = await saveTripData(tripId, snapshot, version.current);
        version.current = updatedAt;
      } finally {
        savingNow.current = false;
      }
    });
    saveQueue.current = save;
    save.then(() => {
      setSaveState("saved");
      setSaveError("");
    }).catch((error) => {
      setSaveState("error");
      setSaveError(error.message);
      setToast({ message: `Cloud save failed: ${error.message}`, type: "error" });
    });
    return undefined;
  }, [data, role, tripId]);

  useEffect(() => {
    if (role === "viewer") return undefined;
    return subscribeToTripUpdates(tripId, (updatedAt) => {
      if (!savingNow.current && updatedAt && updatedAt !== version.current) setRemoteChange(true);
    });
  }, [role, tripId]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const currency = data.trip.currency || "PHP";
  const expenseCategories = useMemo(() => [...new Set([...(data.expenseCategories || CATEGORIES), ...data.expenses.map((expense) => expense.category)])], [data.expenseCategories, data.expenses]);
  const destinationCategories = data.destinationCategories || DEFAULT_DESTINATION_CATEGORIES;
  const totals = useMemo(() => getTotals(data), [data]);
  const plannedSettlements = useMemo(() => calculateSettlements(data), [data]);
  const personById = useMemo(() => Object.fromEntries(data.participants.map((person) => [person.id, person])), [data.participants]);
  const filteredExpenses = useMemo(() => data.expenses
    .filter((expense) => `${expense.title} ${expense.notes || ""}`.toLowerCase().includes(filters.query.trim().toLowerCase()))
    .filter((expense) => filters.category === "all" || expense.category === filters.category)
    .filter((expense) => filters.participant === "all" || expense.paidBy === filters.participant || expense.sharedWith.includes(filters.participant))
    .filter((expense) => filters.destination === "all" || (filters.destination === "unassigned" ? !expense.destinationId : expense.destinationId === filters.destination))
    .filter((expense) => !filters.from || expense.date >= filters.from)
    .filter((expense) => !filters.to || expense.date <= filters.to)
    .sort((a, b) => b.date.localeCompare(a.date)), [data.expenses, filters]);
  const filteredPayments = useMemo(() => data.payments
    .filter((payment) => paymentFilters.participant === "all" || payment.participantId === paymentFilters.participant)
    .filter((payment) => !paymentFilters.from || payment.date >= paymentFilters.from)
    .filter((payment) => !paymentFilters.to || payment.date <= paymentFilters.to)
    .sort((a, b) => b.date.localeCompare(a.date)), [data.payments, paymentFilters]);

  function notify(message, type = "success") {
    setToast({ message, type });
  }

  async function leaveTrip() {
    try {
      await saveQueue.current;
      onBack();
    } catch (error) {
      notify(`Changes could not be saved. Stay on this trip and retry: ${error.message}`, "error");
    }
  }

  async function signOutSafely() {
    try {
      await saveQueue.current;
      onSignOut();
    } catch (error) {
      notify(`Changes could not be saved. Stay signed in and retry: ${error.message}`, "error");
    }
  }

  function saveExpense(expense) {
    const { _isNew, ...savedExpense } = expense;
    setData((current) => ({
      ...current,
      expenses: current.expenses.some((item) => item.id === savedExpense.id)
        ? current.expenses.map((item) => item.id === savedExpense.id ? savedExpense : item)
        : [savedExpense, ...current.expenses],
    }));
    setModal(null);
    notify(_isNew ? "Expense added to the trip." : "Expense updated.");
  }

  function saveParticipant(participant) {
    if (role !== "owner" && role !== "admin") {
      notify("Only trip owners and admins can manage participants.", "error");
      return;
    }
    const { _isNew, ...savedParticipant } = participant;
    setData((current) => ({
      ...current,
      participants: current.participants.some((item) => item.id === savedParticipant.id)
        ? current.participants.map((item) => item.id === savedParticipant.id ? savedParticipant : item)
        : [...current.participants, savedParticipant],
    }));
    setModal(null);
    notify(_isNew ? `${savedParticipant.name} joined the trip.` : "Participant details updated.");
  }

  function savePayment(payment) {
    if (role !== "owner" && role !== "admin") {
      notify("Only trip owners and admins can manage contributions.", "error");
      return;
    }
    const { _isNew, ...savedPayment } = payment;
    setData((current) => ({
      ...current,
      payments: current.payments.some((item) => item.id === savedPayment.id)
        ? current.payments.map((item) => item.id === savedPayment.id ? savedPayment : item)
        : [savedPayment, ...current.payments],
    }));
    setModal(null);
    notify(_isNew ? "Payment recorded." : "Payment updated.");
  }

  function saveDestination(destination) {
    const { _isNew, ...savedDestination } = destination;
    setData((current) => {
      const exists = current.destinations.some((item) => item.id === savedDestination.id);
      const destinations = exists
        ? current.destinations.map((item) => item.id === savedDestination.id ? savedDestination : item)
        : [...current.destinations, { ...savedDestination, order: current.destinations.length }];
      return { ...current, destinations };
    });
    setModal(null);
    notify(_isNew ? "Itinerary stop added." : "Itinerary stop updated.");
  }

  function reorderDestination(id, direction) {
    setData((current) => {
      const destinations = [...current.destinations].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const index = destinations.findIndex((destination) => destination.id === id);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= destinations.length) return current;
      [destinations[index], destinations[nextIndex]] = [destinations[nextIndex], destinations[index]];
      return { ...current, destinations: destinations.map((destination, order) => ({ ...destination, order })) };
    });
  }

  function deleteDestination(id, reassignTo = "") {
    const destination = data.destinations.find((item) => item.id === id);
    setData((current) => ({
      ...current,
      destinations: current.destinations
        .filter((item) => item.id !== id)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map((item, order) => ({ ...item, order })),
      expenses: current.expenses.map((expense) => expense.destinationId === id ? { ...expense, destinationId: reassignTo } : expense),
    }));
    setModal(null);
    notify(`“${destination?.name || "Stop"}” removed. Linked expenses were preserved.`);
  }

  function deleteExpense(id) {
    if (!window.confirm("Delete this expense? This action cannot be undone.")) return;
    setData((current) => ({ ...current, expenses: current.expenses.filter((item) => item.id !== id) }));
    notify("Expense deleted.");
  }

  function deletePayment(id) {
    if (role !== "owner" && role !== "admin") {
      notify("Only trip owners and admins can manage contributions.", "error");
      return;
    }
    if (!window.confirm("Delete this payment record? This action cannot be undone.")) return;
    setData((current) => ({ ...current, payments: current.payments.filter((item) => item.id !== id) }));
    notify("Payment record deleted.");
  }

  function deleteParticipant(id) {
    if (role !== "owner" && role !== "admin") {
      notify("Only trip owners and admins can manage participants.", "error");
      return;
    }
    const participant = personById[id];
    if (data.expenses.some((expense) => expense.sharedWith.includes(id) && expense.sharedWith.length === 1)) {
      notify("Update or delete expenses shared only with this person before removing them.", "error");
      setPage("expenses");
      return;
    }
    if (!window.confirm(`Remove ${participant?.name || "this participant"}? Their expense shares and contributions will be removed. Expenses they paid will be credited to a remaining sharer, and their settlement history will be removed.`)) return;
    setData((current) => {
      const participants = current.participants.filter((person) => person.id !== id);
      const expenses = current.expenses.flatMap((expense) => {
        const sharedWith = expense.sharedWith.filter((personId) => personId !== id);
        if (!sharedWith.length) return [];
        return [{
          ...expense,
          sharedWith,
          paidBy: expense.paidBy === id ? sharedWith[0] : expense.paidBy,
          customSplits: Object.fromEntries(Object.entries(expense.customSplits || {}).filter(([personId]) => personId !== id)),
          percentageSplits: Object.fromEntries(Object.entries(expense.percentageSplits || {}).filter(([personId]) => personId !== id)),
        }];
      });
      return {
        ...current,
        participants,
        expenses,
        payments: current.payments.filter((payment) => payment.participantId !== id),
        settlements: current.settlements.filter((settlement) => settlement.from !== id && settlement.to !== id),
      };
    });
    notify("Participant removed and related records updated.");
  }

  function markSettlementPaid(instruction) {
    if (role !== "owner" && role !== "admin") {
      notify("Only trip owners and admins can record settlements.", "error");
      return;
    }
    const from = personById[instruction.from];
    const to = personById[instruction.to];
    if (!from || !to) return;
    setData((current) => ({
      ...current,
      settlements: [...current.settlements, {
        id: makeId("settlement"),
        from: instruction.from,
        to: instruction.to,
        amount: instruction.amount,
        date: today(),
        status: "paid",
      }],
    }));
    notify(`${from.name} → ${to.name} settlement marked paid.`);
  }

  function exportExpenses() {
    const rows = [
      ["Date", "Expense", "Category", "Destination", "Paid by", `Amount (${currency})`, "Split method", "Shared with", "Notes"],
      ...filteredExpenses.map((expense) => [
        expense.date,
        expense.title,
        expense.category,
        data.destinations.find((destination) => destination.id === expense.destinationId)?.name || "",
        personById[expense.paidBy]?.name || "Removed participant",
        (expense.amount / 100).toFixed(2),
        expense.splitType,
        expense.sharedWith.map((id) => personById[id]?.name || "Removed participant").join("; "),
        expense.notes || "",
      ]),
    ];
    const csv = `\uFEFF${rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\r\n")}`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(data.trip.name || "trip-expenses").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-expenses.csv`;
    link.click();
    URL.revokeObjectURL(url);
    notify("Expense CSV downloaded.");
  }

  function clearRecords() {
    if (role !== "owner" && role !== "admin") {
      notify("Only trip owners and admins can clear trip activity.", "error");
      return;
    }
    if (!window.confirm("Clear all participants, expenses, payments, settlements, and itinerary stops? Your trip settings and categories will stay.")) return;
    setData((current) => ({ ...current, participants: [], expenses: [], payments: [], settlements: [], destinations: [] }));
    notify("Trip records and itinerary cleared. Your trip settings were kept.");
  }

  const openNewExpense = () => {
    if (!data.participants.length) {
      notify("Add at least one participant before recording an expense.", "error");
      setPage("participants");
      return;
    }
    setModal({ type: "expense" });
  };

  const openNewDestination = () => setModal({ type: "destination" });

  function renderPage() {
    const shared = { data, currency, totals, personById, setModal, notify };
    if (page === "expenses") return <ExpensesPage {...shared} expenseCategories={expenseCategories} expenses={filteredExpenses} filters={filters} setFilters={setFilters} onAdd={openNewExpense} onEdit={(expense) => setModal({ type: "expense", item: expense })} onDelete={deleteExpense} onExport={exportExpenses} />;
    if (page === "participants") return <ParticipantsPage {...shared} onAdd={() => setModal({ type: "participant" })} onEdit={(item) => setModal({ type: "participant", item })} onDelete={deleteParticipant} />;
    if (page === "payments") return <PaymentsPage {...shared} payments={filteredPayments} filters={paymentFilters} setFilters={setPaymentFilters} onAdd={() => data.participants.length ? setModal({ type: "payment" }) : notify("Add a participant before recording a payment.", "error")} onEdit={(item) => setModal({ type: "payment", item })} onDelete={deletePayment} />;
    if (page === "itinerary" || page === "destinations") return <ItineraryPage {...shared} onAdd={openNewDestination} onEdit={(item) => setModal({ type: "destination", item })} onDelete={(item) => setModal({ type: "deleteDestination", item })} onMove={reorderDestination} />;
    if (page === "settlements") return <SettlementsPage {...shared} planned={plannedSettlements} onMarkPaid={markSettlementPaid} />;
    if (page === "settings") return <SettingsPage {...shared} role={role} onSave={(trip, categories) => { if (role !== "owner" && role !== "admin") { notify("Only trip owners and admins can edit trip settings.", "error"); return; } setData((current) => ({ ...current, trip, ...categories })); notify("Trip settings saved."); }} onManageParticipants={() => setPage("participants")} onManageMembers={onManageMembers} onClear={clearRecords} />;
    return <DashboardPage {...shared} onNavigate={setPage} onAdd={openNewExpense} onAddDestination={openNewDestination} onPrint={() => window.print()} />;
  }

  const pageTitle = page === "dashboard" ? "Trip overview" : NAV_ITEMS.find((item) => item.id === page)?.label || "Trip settings";
  return <div className="min-h-screen bg-[#f5f9fa] text-slate-800">
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[252px] flex-col border-r border-slate-100 bg-white px-5 py-6 lg:flex">
      <a href="#" className="mb-9 flex items-center gap-3 px-2" onClick={(event) => { event.preventDefault(); setPage("dashboard"); }}>
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#e6f5f7] text-ocean"><Icon name="sun" size={23} /></span>
        <span><span className="block text-lg font-extrabold tracking-tight text-navy">Roamlet</span><span className="block text-[11px] font-medium tracking-wide text-slate-400">TRIP EXPENSES</span></span>
      </a>
      <div className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Your trip</div>
      <nav className="space-y-1" aria-label="Main navigation">{NAV_ITEMS.map((item) => <NavLink key={item.id} item={item} active={page === item.id} onClick={() => setPage(item.id)} />)}</nav>
      <div className="mt-auto">
        <button onClick={leaveTrip} className="mb-4 flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-slate-500 transition hover:bg-slate-50 hover:text-ocean"><Icon name="chevron" size={18} className="rotate-180" />Back to My Trips</button>
        <button onClick={() => setPage("settings")} className={`mb-4 flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold transition ${page === "settings" ? "bg-sky-50 text-ocean" : "text-slate-500 hover:bg-slate-50"}`}><Icon name="settings" size={19} />Trip settings</button>
        <button onClick={signOutSafely} className="mb-4 flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-slate-500 transition hover:bg-slate-50 hover:text-rose-600">Sign out</button>
        <div className="rounded-2xl bg-[#f2f8f8] p-4"><div className="flex items-center gap-2 text-xs font-semibold text-ocean"><Icon name="sparkles" size={15} />TRIP BUDGET</div><div className="mt-3 text-xl font-bold text-navy">{formatMoney(data.trip.budget, currency)}</div><div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white"><div className="h-full rounded-full bg-ocean transition-all" style={{ width: `${Math.min(100, data.trip.budget > 0 ? totals.totalExpenses / data.trip.budget * 100 : 0)}%` }} /></div><div className="mt-2 text-xs text-slate-500">{data.trip.budget > 0 ? `${Math.round(totals.totalExpenses / data.trip.budget * 100)}% used` : "Set a budget"}</div></div>
        <div className="mt-4 flex items-center gap-2 px-2 text-xs text-slate-400"><span className={`h-2 w-2 rounded-full ${saveState === "saving" ? "bg-amber-400" : saveState === "error" ? "bg-rose-400" : "bg-emerald-400"}`} />{saveState === "saving" ? "Saving to cloud…" : saveState === "error" ? "Cloud save failed" : role === "viewer" ? "View-only access" : "Saved to cloud"}</div>
      </div>
    </aside>
    <div className="lg:pl-[252px]">
      <header className="sticky top-0 z-20 border-b border-slate-100/90 bg-white/95 px-4 py-3 backdrop-blur-md sm:px-7 lg:px-9">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e6f5f7] text-ocean lg:hidden"><Icon name="sun" size={21} /></span>
            <div className="min-w-0"><p className="truncate text-sm font-bold text-navy sm:text-base">{data.trip.name || "Your beach trip"}</p><p className="truncate text-xs text-slate-500">{data.trip.destination || "Add a destination"}</p></div>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-4">
            <span className="hidden items-center gap-1.5 text-xs font-medium text-slate-500 md:flex"><Icon name="calendar" size={15} />{data.trip.startDate ? formatDate(data.trip.startDate) : "Dates not set"}</span>
            <div className="flex items-center gap-2">
              <Button variant="secondary" className="min-h-10 px-3" onClick={leaveTrip}><span className="hidden sm:inline">My trips</span><span className="sm:hidden">Trips</span></Button>
              {role !== "viewer" && <Button className="min-h-10 px-3 sm:px-4" onClick={openNewExpense}><Icon name="plus" size={17} /><span className="hidden sm:inline">Add expense</span><span className="sm:hidden">Add</span></Button>}
              <ThemeToggle theme={theme} onToggleTheme={onToggleTheme} />
              <button onClick={onAccount} className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-sky-100 text-xs font-bold text-ocean" title="Account">{profile?.avatar_url ? <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" /> : initials(profile?.full_name || user?.email || "U")}</button>
            </div>
          </div>
        </div>
      </header>
      <main className="mx-auto min-h-[calc(100vh-64px)] max-w-[1440px] px-4 pb-28 pt-6 sm:px-7 sm:pt-8 lg:px-9 lg:pb-10">
        <div className="mb-6 flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-ocean">{data.trip.destination || "YOUR BEACH TRIP"}</p><h1 className="mt-1 text-2xl font-extrabold tracking-tight text-navy sm:text-[30px]">{pageTitle}</h1></div>{page === "dashboard" && <button className="hidden items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-slate-500 hover:bg-white hover:text-ocean sm:inline-flex" onClick={() => window.print()}><Icon name="print" size={17} />Print summary</button>}</div>
        {remoteChange && saveState !== "error" && <div role="status" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-100 bg-amber-50 p-4 text-sm text-amber-900"><span>This trip was updated by another member.</span><Button variant="secondary" onClick={onReload}>Load latest trip data</Button></div>}
        {saveState === "error" && <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-100 bg-rose-50 p-4 text-sm text-rose-800"><span>Cloud save failed: {saveError}</span><Button variant="secondary" onClick={onReload}>Reload latest trip data</Button></div>}
        <fieldset disabled={role === "viewer" || ((role !== "owner" && role !== "admin") && ["participants", "payments", "settlements", "settings"].includes(page))} className="contents min-w-0 border-0 p-0">
          {renderPage()}
        </fieldset>
      </main>
    </div>
    <nav className="fixed inset-x-0 bottom-0 z-30 flex items-stretch justify-start overflow-x-auto border-t border-slate-200/80 bg-white/95 px-1 pb-[env(safe-area-inset-bottom)] pt-1.5 backdrop-blur-lg lg:hidden" aria-label="Mobile navigation">{MOBILE_NAV_ITEMS.map((item) => <button key={item.id} onClick={() => setPage(item.id)} className={`flex min-h-[58px] min-w-[58px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl text-[9px] font-semibold transition ${page === item.id ? "text-ocean" : "text-slate-400"}`} aria-current={page === item.id ? "page" : undefined}><Icon name={item.icon} size={19} /><span className="truncate">{item.label}</span></button>)}</nav>
    {modal?.type === "expense" && <ExpenseModal item={modal.item} data={data} currency={currency} categories={expenseCategories} onClose={() => setModal(null)} onSave={saveExpense} />}
    {modal?.type === "participant" && <ParticipantModal item={modal.item} onClose={() => setModal(null)} onSave={saveParticipant} />}
    {modal?.type === "payment" && <PaymentModal item={modal.item} data={data} currency={currency} onClose={() => setModal(null)} onSave={savePayment} />}
    {modal?.type === "destination" && <DestinationModal item={modal.item} data={data} currency={currency} categories={destinationCategories} onClose={() => setModal(null)} onSave={saveDestination} />}
    {modal?.type === "deleteDestination" && <DeleteDestinationModal destination={modal.item} data={data} onClose={() => setModal(null)} onDelete={deleteDestination} />}
    {toast && <div role="status" className={`fixed bottom-20 left-1/2 z-[60] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-xl lg:bottom-6 ${toast.type === "error" ? "bg-rose-600" : "bg-navy"}`}><Icon name={toast.type === "error" ? "close" : "check"} size={17} />{toast.message}</div>}
  </div>;
}

function NavLink({ item, active, onClick }) {
  return <button onClick={onClick} className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold transition ${active ? "bg-[#eaf6f7] text-ocean" : "text-slate-500 hover:bg-slate-50 hover:text-navy"}`} aria-current={active ? "page" : undefined}><Icon name={item.icon} size={19} />{item.label}{active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-ocean" />}</button>;
}

function DashboardPage({ data, currency, totals, personById, onNavigate, onAdd, onAddDestination, onPrint }) {
  const utilization = data.trip.budget > 0 ? Math.min(100, totals.totalExpenses / data.trip.budget * 100) : 0;
  const categories = [...new Set([...(data.expenseCategories || CATEGORIES), ...data.expenses.map((expense) => expense.category)])];
  const categoryTotals = categories.map((category) => ({
    category,
    amount: data.expenses.filter((expense) => expense.category === category).reduce((sum, expense) => sum + expense.amount, 0),
  })).filter((item) => item.amount > 0).sort((a, b) => b.amount - a.amount);
  const destinations = [...(data.destinations || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const destinationSpending = destinations.map((destination) => ({
    destination,
    ...getDestinationSummary(data, destination.id),
  }));
  const mostExpensiveDestination = destinationSpending.filter((item) => item.actual > 0).sort((a, b) => b.actual - a.actual)[0];
  const recent = [
    ...data.expenses.map((item) => ({ ...item, kind: "expense" })),
    ...data.payments.map((item) => ({ ...item, kind: "payment" })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  const tripDays = data.trip.startDate && data.trip.endDate ? `${formatDate(data.trip.startDate)} — ${formatDate(data.trip.endDate)}` : "Trip dates not set";
  const ring = categoryTotals.length ? categoryTotals.reduce((segments, item) => {
    const total = data.expenses.reduce((sum, expense) => sum + expense.amount, 0) || 1;
    const start = segments.total;
    const end = start + item.amount / total * 100;
    segments.parts.push(`${CATEGORY_COLORS[item.category] || "#7a9a9e"} ${start}% ${end}%`);
    segments.total = end;
    return segments;
  }, { parts: [], total: 0 }).parts.join(", ") : "#eaf0f2 0% 100%";
  const owing = data.participants.map((person) => ({ person, ...getParticipantSummary(data, person.id) }))
    .filter((item) => item.balance !== 0).sort((a, b) => a.balance - b.balance).slice(0, 4);
  return <div className="space-y-5">
    <Panel className="relative overflow-hidden border-0 bg-gradient-to-r from-[#e7f5f5] via-[#f2f9f8] to-[#f7f3e8] !p-5 sm:!p-7">
      {data.trip.coverPhoto && <><img src={data.trip.coverPhoto} alt="" className="absolute inset-0 h-full w-full object-cover" /><div className="absolute inset-0 bg-gradient-to-r from-white/95 via-white/85 to-white/45" /></>}
      <div className="absolute -right-7 -top-10 hidden h-48 w-48 rounded-full border-[24px] border-white/40 sm:block" /><div className="absolute right-16 top-9 hidden h-20 w-20 rounded-full bg-white/35 sm:block" />
      <div className="relative max-w-2xl"><div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.13em] text-ocean"><Icon name="sun" size={15} />Your next escape</div><h2 className="mt-2 text-xl font-extrabold tracking-tight text-navy sm:text-2xl">{data.trip.name || "Your beach trip"}</h2><p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600"><span className="text-rose-400">●</span>{data.trip.destination || "Destination to be decided"}<span className="mx-1 text-slate-300">·</span>{tripDays}</p>{data.trip.description && <p className="mt-3 max-w-xl text-sm leading-6 text-slate-600">{data.trip.description}</p>}</div>
      <button onClick={() => onNavigate("settings")} className="relative mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-white/80 px-3.5 text-sm font-semibold text-navy hover:bg-white">Edit trip details<Icon name="chevron" size={15} /></button>
    </Panel>
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      <StatCard label="Total budget" value={formatMoney(data.trip.budget, currency)} icon="wallet" tone="blue" foot="Planned for the whole trip" />
      <StatCard label="Total expenses" value={formatMoney(totals.totalExpenses, currency)} icon="receipt" tone="sand" foot={`${data.expenses.length} recorded ${data.expenses.length === 1 ? "expense" : "expenses"}`} />
      <StatCard label="Budget left" value={formatMoney(totals.remainingBudget, currency)} icon="sparkles" tone={totals.remainingBudget < 0 ? "rose" : "green"} foot={totals.remainingBudget < 0 ? "Over the planned budget" : `${Math.max(0, 100 - Math.round(utilization))}% still available`} />
      <StatCard label="Contributed" value={formatMoney(totals.totalContributions, currency)} icon="users" tone="purple" foot={`${data.participants.length} trip ${data.participants.length === 1 ? "mate" : "mates"}`} />
    </div>
    <Panel><SectionTitle title={destinations.length > 1 ? "Destination overview" : "Trip destination"} subtitle={destinations.length ? `${destinations.length} ${destinations.length === 1 ? "stop" : "stops"} on your itinerary · compare local estimates with the trip budget` : "Add places, activities, and a budget for each stop."} action={<div className="flex items-center gap-2">{mostExpensiveDestination && <span className="hidden rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 sm:inline">Most spent: {mostExpensiveDestination.destination.name}</span>}<Button variant="secondary" onClick={onAddDestination}><Icon name="plus" size={15} />Add stop</Button></div>} />
      {destinations.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{destinationSpending.map((item) => <DestinationSpendCard key={item.destination.id} {...item} currency={currency} isMostExpensive={item.destination.id === mostExpensiveDestination?.destination.id} onOpen={() => onNavigate("itinerary")} />)}</div> : <EmptyState title="Where will the trip take you?" detail="Add beaches, restaurants, scenic stops, and any other places in your itinerary." action={<Button onClick={onAddDestination}><Icon name="plus" size={16} />Add your first destination</Button>} />}
    </Panel>
    <div className="grid gap-5 xl:grid-cols-[1.05fr_0.95fr]">
      <Panel>
        <SectionTitle title="Budget at a glance" subtitle="Keep your spending on the sunny side" action={<span className="rounded-full bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-500">{Math.round(utilization)}% used</span>} />
        <div className="rounded-2xl bg-[#f6faf9] p-4 sm:p-5">
          <div className="flex items-end justify-between gap-2"><div><p className="text-xs font-medium text-slate-500">You've spent</p><p className="mt-1 text-xl font-extrabold text-navy sm:text-2xl">{formatMoney(totals.totalExpenses, currency)}</p></div><div className="text-right"><p className="text-xs font-medium text-slate-500">Trip budget</p><p className="mt-1 font-bold text-slate-700">{formatMoney(data.trip.budget, currency)}</p></div></div>
          <div className="mt-4 h-3 overflow-hidden rounded-full bg-white"><div className={`h-full rounded-full transition-all duration-500 ${utilization > 100 ? "bg-rose-400" : "bg-gradient-to-r from-[#44afb5] to-[#137f95]"}`} style={{ width: `${Math.max(data.trip.budget ? 1 : 0, utilization)}%` }} /></div>
          <div className="mt-2 flex justify-between text-xs text-slate-400"><span>{formatMoney(0, currency)}</span><span>{formatMoney(data.trip.budget, currency)}</span></div>
        </div>
        <div className="mt-6">
          <SectionTitle title="Spending by category" subtitle="Where the trip fund is going" />
          {categoryTotals.length ? <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center">
            <div className="relative h-40 w-40 shrink-0 rounded-full" style={{ background: `conic-gradient(${ring})` }}><div className="absolute inset-[18px] flex flex-col items-center justify-center rounded-full bg-white"><span className="text-[11px] font-medium text-slate-400">TOTAL SPENT</span><strong className="mt-1 text-sm text-navy">{formatMoney(totals.totalExpenses, currency)}</strong></div></div>
            <div className="grid w-full grid-cols-1 gap-2.5">{categoryTotals.slice(0, 5).map((item) => <div key={item.category} className="flex items-center justify-between gap-3 text-xs"><span className="flex min-w-0 items-center gap-2 text-slate-600"><i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: CATEGORY_COLORS[item.category] || "#7a9a9e" }} /><span className="truncate">{item.category}</span></span><strong className="shrink-0 text-slate-700">{formatMoney(item.amount, currency)}</strong></div>)}</div>
          </div> : <EmptyState title="No expenses yet" detail="Add your first shared trip expense to see the breakdown." action={<Button onClick={onAdd}><Icon name="plus" size={16} />Add an expense</Button>} />}
        </div>
      </Panel>
      <div className="space-y-5">
        <Panel><SectionTitle title="Recent activity" subtitle="The latest trip money moves" action={<button className="text-sm font-semibold text-ocean hover:text-navy" onClick={() => onNavigate("expenses")}>See all</button>} />
          {recent.length ? <div className="divide-y divide-slate-100">{recent.map((item) => item.kind === "expense" ? <div key={item.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"><CategoryIcon category={item.category} /><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-700">{item.title}</p><p className="mt-0.5 truncate text-xs text-slate-400">{personById[item.paidBy]?.name || "Tripmate"} paid · {formatDate(item.date)}</p></div><strong className="text-sm text-navy">{formatMoney(item.amount, currency)}</strong></div> : <div key={item.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><Icon name="wallet" size={17} /></span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-700">{personById[item.participantId]?.name || "Tripmate"} contributed</p><p className="mt-0.5 text-xs text-slate-400">{formatDate(item.date)} · {item.status}</p></div><strong className="text-sm text-navy">{formatMoney(item.amount, currency)}</strong></div>)}</div> : <EmptyState title="No activity yet" detail="Expenses and payments will show up here." />}
        </Panel>
        <Panel><SectionTitle title="Who's settling up?" subtitle="Based on expenses each person paid and their share" action={<button className="text-sm font-semibold text-ocean hover:text-navy" onClick={() => onNavigate("settlements")}>View all</button>} />
          {owing.length ? <div className="space-y-3">{owing.map(({ person, balance }) => <div key={person.id} className="flex items-center gap-3"><Avatar person={person} size="sm" /><span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-700">{person.name}</span><span className={`text-right text-sm font-bold ${balance < 0 ? "text-rose-600" : "text-emerald-700"}`}>{balance < 0 ? "owes " : "gets back "}{formatMoney(Math.abs(balance), currency)}</span></div>)}</div> : <EmptyState title="All square!" detail={data.participants.length ? "Everyone's expense payments match their shares." : "Add tripmates and expenses to see balances."} />}
        </Panel>
      </div>
    </div>
    <div className="grid gap-5 xl:grid-cols-[1fr_auto]">
      <Panel className="flex flex-col justify-between gap-4 bg-[#f3f8f8] sm:flex-row sm:items-center"><div><p className="font-bold text-navy">Ready for your next beach day?</p><p className="mt-1 text-sm text-slate-500">Add a shared cost and keep everyone in the loop.</p></div><div className="flex flex-wrap gap-2"><Button onClick={onAdd}><Icon name="plus" size={16} />Add expense</Button><Button variant="secondary" onClick={onPrint}><Icon name="print" size={16} />Print summary</Button></div></Panel>
      <Panel className="flex items-center gap-4"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#eaf6f7] text-ocean"><Icon name="users" /></div><div><p className="text-xs text-slate-500">Outstanding to settle</p><p className="mt-0.5 text-lg font-bold text-navy">{formatMoney(totals.totalToSettle, currency)}</p></div></Panel>
    </div>
  </div>;
}

function StatCard({ label, value, icon, tone, foot }) {
  const tones = { blue: "bg-sky-50 text-sky-700", sand: "bg-amber-50 text-amber-700", green: "bg-emerald-50 text-emerald-700", purple: "bg-violet-50 text-violet-700", rose: "bg-rose-50 text-rose-700" };
  return <Panel className="min-w-0 !p-4 sm:!p-5"><div className="flex items-start justify-between gap-2"><span className="truncate text-xs font-semibold text-slate-500 sm:text-sm">{label}</span><span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${tones[tone]}`}><Icon name={icon} size={16} /></span></div><p className="mt-3 truncate text-lg font-extrabold tracking-tight text-navy sm:text-[22px]">{value}</p><p className="mt-1 truncate text-[10px] text-slate-400 sm:text-xs">{foot}</p></Panel>;
}

function DestinationSpendCard({ destination, actual, budget, remaining, currency, isMostExpensive, onOpen }) {
  const progress = budget > 0 ? Math.min(100, actual / budget * 100) : 0;
  return <article className="overflow-hidden rounded-2xl border border-slate-100 bg-slate-50/70">
    <button className="group relative flex h-28 w-full items-end overflow-hidden bg-gradient-to-br from-[#d8eff0] to-[#f8f2e5] p-4 text-left" onClick={onOpen} aria-label={`View ${destination.name} in itinerary`}>
      {destination.photo && <img src={destination.photo} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform group-hover:scale-[1.03]" />}
      <span className="absolute inset-0 bg-gradient-to-t from-navy/70 via-navy/5 to-transparent" />
      <span className="relative min-w-0"><span className="flex items-center gap-2"><span className="block text-[10px] font-bold uppercase tracking-[0.12em] text-white/80">{destination.type}</span>{isMostExpensive && <span className="rounded-full bg-amber-300/90 px-2 py-0.5 text-[9px] font-bold text-navy">Most spent</span>}</span><span className="mt-1 block truncate text-base font-bold text-white">{destination.name}</span></span>
      <Icon name="chevron" size={18} className="relative ml-auto text-white/90" />
    </button>
    <div className="p-4"><p className="truncate text-xs text-slate-500">{destination.location || "Location not set"}</p><div className="mt-4 flex items-end justify-between gap-2"><div><p className="text-[11px] text-slate-400">Actual spend</p><p className="mt-0.5 font-bold text-navy">{formatMoney(actual, currency)}</p></div><div className="text-right"><p className="text-[11px] text-slate-400">Estimate</p><p className="mt-0.5 text-sm font-semibold text-slate-600">{formatMoney(budget, currency)}</p></div></div><div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white"><div className={`h-full rounded-full ${actual > budget && budget > 0 ? "bg-rose-400" : "bg-ocean"}`} style={{ width: `${Math.max(budget > 0 ? 1 : 0, progress)}%` }} /></div><p className={`mt-2 text-xs font-semibold ${remaining < 0 ? "text-rose-600" : "text-slate-500"}`}>{remaining < 0 ? `${formatMoney(-remaining, currency)} over estimate` : `${formatMoney(remaining, currency)} remaining`}</p></div>
  </article>;
}

function CategoryIcon({ category }) {
  return <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white" style={{ backgroundColor: CATEGORY_COLORS[category] || "#7a9a9e" }}><Icon name={category === "Accommodation" ? "home" : category === "Transportation" ? "arrows" : category === "Food and Drinks" || category === "Groceries" ? "sparkles" : "sun"} size={17} /></span>;
}

function ExpensesPage({ data, currency, personById, expenseCategories, expenses, filters, setFilters, onAdd, onEdit, onDelete, onExport }) {
  return <div className="space-y-5">
    <Panel><SectionTitle title="Every shared cost, in one place" subtitle="Search, filter, and split the trip costs fairly." action={<div className="flex gap-2"><Button variant="secondary" onClick={onExport} disabled={!expenses.length}><Icon name="download" size={16} /><span className="hidden sm:inline">Export CSV</span><span className="sm:hidden">CSV</span></Button><Button onClick={onAdd}><Icon name="plus" size={16} />Add expense</Button></div>} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-7">
        <label className="relative sm:col-span-2 xl:col-span-2"><span className="sr-only">Search expenses</span><Icon name="search" size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className={`${inputClass} pl-10`} placeholder="Search expenses or notes" value={filters.query} onChange={(event) => setFilters({ ...filters, query: event.target.value })} /></label>
        <select className={`${inputClass} min-w-0`} aria-label="Filter by category" value={filters.category} onChange={(event) => setFilters({ ...filters, category: event.target.value })}><option value="all">All categories</option>{expenseCategories.map((item) => <option key={item}>{item}</option>)}</select>
        <select className={`${inputClass} min-w-0`} aria-label="Filter by participant" value={filters.participant} onChange={(event) => setFilters({ ...filters, participant: event.target.value })}><option value="all">All tripmates</option>{data.participants.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select>
        <select className={`${inputClass} min-w-0`} aria-label="Filter by destination" value={filters.destination} onChange={(event) => setFilters({ ...filters, destination: event.target.value })}><option value="all">All destinations</option><option value="unassigned">Unassigned</option>{data.destinations.map((destination) => <option key={destination.id} value={destination.id}>{destination.name}</option>)}</select>
        <div className="flex min-w-0 gap-2 xl:col-span-2"><input className={`${inputClass} min-w-0`} type="date" aria-label="From date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} /><input className={`${inputClass} min-w-0`} type="date" aria-label="To date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} /></div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"><span>{expenses.length} {expenses.length === 1 ? "expense" : "expenses"} · {formatMoney(expenses.reduce((sum, expense) => sum + expense.amount, 0), currency)} shown</span><button className="font-semibold text-ocean hover:text-navy" onClick={() => setFilters({ query: "", category: "all", participant: "all", destination: "all", from: "", to: "" })}>Clear filters</button></div>
    </Panel>
    <Panel className="!p-0 sm:!p-0"><div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[900px] text-left"><thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] uppercase tracking-wide text-slate-400"><tr><th className="px-6 py-4 font-semibold">Expense</th><th className="px-4 py-4 font-semibold">Category</th><th className="px-4 py-4 font-semibold">Destination</th><th className="px-4 py-4 font-semibold">Paid by</th><th className="px-4 py-4 font-semibold">Date</th><th className="px-4 py-4 text-right font-semibold">Amount</th><th className="px-5 py-4"></th></tr></thead><tbody className="divide-y divide-slate-100">{expenses.map((expense) => <tr key={expense.id} className="hover:bg-slate-50/60"><td className="px-6 py-4"><div className="flex items-center gap-3"><CategoryIcon category={expense.category} /><div><p className="font-semibold text-navy">{expense.title}</p><p className="mt-0.5 max-w-[280px] truncate text-xs text-slate-400">{expense.notes || `${expense.sharedWith.length} sharing · ${expense.splitType} split`}</p></div></div></td><td className="px-4 py-4 text-sm text-slate-600">{expense.category}</td><td className="px-4 py-4 text-sm text-slate-600">{data.destinations.find((destination) => destination.id === expense.destinationId)?.name || <span className="text-slate-400">Unassigned</span>}</td><td className="px-4 py-4"><div className="flex items-center gap-2 text-sm text-slate-600">{personById[expense.paidBy] ? <Avatar person={personById[expense.paidBy]} size="sm" /> : <span className="h-8 w-8 rounded-full bg-slate-100" />}{personById[expense.paidBy]?.name || "Removed"}</div></td><td className="px-4 py-4 text-sm text-slate-500">{formatDate(expense.date)}</td><td className="px-4 py-4 text-right font-bold text-navy">{formatMoney(expense.amount, currency)}</td><td className="px-5 py-4"><RowActions onEdit={() => onEdit(expense)} onDelete={() => onDelete(expense.id)} /></td></tr>)}</tbody></table>{!expenses.length && <div className="p-8"><EmptyState title="No matching expenses" detail={data.expenses.length ? "Try a different search or clear your filters." : "Add your first expense to get the trip budget rolling."} action={!data.expenses.length && <Button onClick={onAdd}><Icon name="plus" size={16} />Add expense</Button>} /></div>}</div>
      <div className="space-y-3 p-3 md:hidden">{expenses.map((expense) => <ExpenseCard key={expense.id} expense={expense} currency={currency} person={personById[expense.paidBy]} destination={data.destinations.find((destination) => destination.id === expense.destinationId)} onEdit={() => onEdit(expense)} onDelete={() => onDelete(expense.id)} />)}{!expenses.length && <EmptyState title="No matching expenses" detail={data.expenses.length ? "Try a different search or clear your filters." : "Add your first expense to get the trip budget rolling."} action={!data.expenses.length && <Button onClick={onAdd}><Icon name="plus" size={16} />Add expense</Button>} />}</div>
    </Panel>
  </div>;
}

function ExpenseCard({ expense, currency, person, destination, onEdit, onDelete }) {
  return <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm"><div className="flex items-start gap-3"><CategoryIcon category={expense.category} /><div className="min-w-0 flex-1"><p className="break-words font-bold text-navy">{expense.title}</p><p className="mt-1 text-xs text-slate-500">{expense.category} · {formatDate(expense.date)}</p>{destination && <p className="mt-1 truncate text-xs font-semibold text-ocean">{destination.name}</p>}</div><strong className="shrink-0 text-sm text-navy">{formatMoney(expense.amount, currency)}</strong></div><div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3"><span className="flex items-center gap-2 text-xs text-slate-500">{person && <Avatar person={person} size="sm" />}{person?.name || "Removed"} paid · {expense.sharedWith.length} sharing</span><RowActions onEdit={onEdit} onDelete={onDelete} /></div></div>;
}

function RowActions({ onEdit, onDelete }) {
  return <div className="flex items-center justify-end gap-1"><button onClick={onEdit} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-sky-50 hover:text-ocean" aria-label="Edit record"><Icon name="edit" size={17} /></button><button onClick={onDelete} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Delete record"><Icon name="trash" size={17} /></button></div>;
}

function ParticipantsPage({ data, currency, totals, onAdd, onEdit, onDelete }) {
  return <div className="space-y-5">
    <Panel className="flex flex-wrap items-center justify-between gap-4"><div><h2 className="font-bold text-navy">The crew</h2><p className="mt-1 text-sm text-slate-500">Everyone sharing the sun—and the bill.</p></div><Button onClick={onAdd}><Icon name="plus" size={16} />Add tripmate</Button></Panel>
    {data.participants.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{data.participants.map((person) => {
      const summary = getParticipantSummary(data, person.id);
      return <Panel key={person.id} className="relative overflow-hidden"><div className="absolute right-0 top-0 h-24 w-24 rounded-bl-[64px] bg-[#f4f9f8]" /><div className="relative flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><Avatar person={person} /><div className="min-w-0"><h3 className="truncate font-bold text-navy">{person.name}</h3><p className="truncate text-xs text-slate-500">{person.email || "Tripmate"}</p></div></div><RowActions onEdit={() => onEdit(person)} onDelete={() => onDelete(person.id)} /></div><div className="relative mt-5 grid grid-cols-2 gap-3"><MiniMetric label="Contributed" value={formatMoney(summary.contributions, currency)} /><MiniMetric label="Expense share" value={formatMoney(summary.expenseShares, currency)} /><div className="col-span-2 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-3"><span className="text-xs font-semibold text-slate-500">Expense balance</span><span className={`text-sm font-bold ${summary.balance < 0 ? "text-rose-600" : summary.balance > 0 ? "text-emerald-700" : "text-slate-600"}`}>{summary.balance < 0 ? `Owes ${formatMoney(-summary.balance, currency)}` : summary.balance > 0 ? `Gets back ${formatMoney(summary.balance, currency)}` : "All settled"}</span></div></div></Panel>;
    })}</div> : <Panel><EmptyState title="Your trip crew starts here" detail="Add friends so you can share expenses, track contributions, and settle up fairly." action={<Button onClick={onAdd}><Icon name="plus" size={16} />Add a tripmate</Button>} /></Panel>}
    <Panel><SectionTitle title="Crew snapshot" subtitle="Contributions are tracked separately; expense balances compare each person's bill payments with their share." /><div className="grid grid-cols-2 gap-4 sm:grid-cols-4"><MiniMetric label="Tripmates" value={data.participants.length} /><MiniMetric label="Total expenses" value={formatMoney(totals.totalExpenses, currency)} /><MiniMetric label="Paid contributions" value={formatMoney(totals.totalContributions, currency)} /><MiniMetric label="Still to settle" value={formatMoney(totals.totalToSettle, currency)} /></div></Panel>
  </div>;
}

function MiniMetric({ label, value }) {
  return <div className="min-w-0 rounded-xl bg-slate-50 px-3 py-3"><p className="text-[11px] font-medium text-slate-500">{label}</p><p className="mt-1 truncate text-sm font-bold text-navy">{value}</p></div>;
}

function PaymentsPage({ data, currency, personById, payments, filters, setFilters, onAdd, onEdit, onDelete }) {
  const paidTotal = data.payments.filter((payment) => payment.status === "paid").reduce((sum, payment) => sum + payment.amount, 0);
  const pendingTotal = data.payments.filter((payment) => payment.status === "pending").reduce((sum, payment) => sum + payment.amount, 0);
  return <div className="space-y-5">
    <div className="grid gap-4 sm:grid-cols-3"><StatCard label="Paid contributions" value={formatMoney(paidTotal, currency)} icon="check" tone="green" foot="Tracked separately from expense splits" /><StatCard label="Pending payments" value={formatMoney(pendingTotal, currency)} icon="wallet" tone="sand" foot="Not counted until received" /><StatCard label="Payment records" value={data.payments.length} icon="receipt" tone="blue" foot="All trip contributions" /></div>
    <Panel><SectionTitle title="Trip contributions" subtitle="Record deposits, shared-fund payments, and what is still on the way." action={<Button onClick={onAdd}><Icon name="plus" size={16} />Add payment</Button>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3"><select className={inputClass} aria-label="Filter payments by participant" value={filters.participant} onChange={(event) => setFilters({ ...filters, participant: event.target.value })}><option value="all">All tripmates</option>{data.participants.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select><input className={inputClass} type="date" aria-label="Payments from date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} /><input className={inputClass} type="date" aria-label="Payments to date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} /></div>
      {payments.length ? <div className="space-y-3">{payments.map((payment) => <PaymentCard key={payment.id} payment={payment} person={personById[payment.participantId]} currency={currency} onEdit={() => onEdit(payment)} onDelete={() => onDelete(payment.id)} />)}</div> : <EmptyState title="No payments found" detail={data.payments.length ? "Try adjusting the participant or date filters." : "Record a contribution when someone pays into the trip fund."} action={!data.payments.length && <Button onClick={onAdd}><Icon name="plus" size={16} />Add payment</Button>} />}
    </Panel>
  </div>;
}

function PaymentCard({ payment, person, currency, onEdit, onDelete }) {
  return <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-100 p-3 sm:p-4"><Avatar person={person} /><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-navy">{person?.name || "Removed participant"}</p><p className="mt-0.5 text-xs text-slate-500">{formatDate(payment.date)} · {payment.method}{payment.notes ? ` · ${payment.notes}` : ""}</p></div><div className="ml-auto flex items-center gap-3 sm:ml-0"><div className="text-right"><p className="font-bold text-navy">{formatMoney(payment.amount, currency)}</p><span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold capitalize ${payment.status === "paid" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{payment.status}</span></div><RowActions onEdit={onEdit} onDelete={onDelete} /></div></div>;
}

function SettlementsPage({ data, currency, personById, planned, onMarkPaid }) {
  return <div className="space-y-5">
    <Panel className="bg-gradient-to-br from-[#eef8f7] to-white"><div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center"><div><div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-ocean"><Icon name="arrows" size={16} />Fair and square</div><h2 className="mt-2 text-xl font-extrabold text-navy">The easiest way to settle up</h2><p className="mt-1 max-w-xl text-sm leading-6 text-slate-500">We compare what each person paid directly for shared expenses with their share. Contributions are tracked separately so the same costs aren't counted twice.</p></div><div className="rounded-2xl bg-white px-5 py-4 shadow-sm"><p className="text-xs text-slate-500">Still outstanding</p><p className="mt-1 text-2xl font-extrabold text-navy">{formatMoney(data.participants.reduce((sum, person) => { const balance = getParticipantSummary(data, person.id).balance; return balance < 0 ? sum - balance : sum; }, 0), currency)}</p></div></div></Panel>
    <Panel><SectionTitle title="Suggested payments" subtitle="Based on who paid each bill versus their share. Contributions are tracked separately to avoid counting the same costs twice." />
      {planned.length ? <div className="space-y-3">{planned.map((instruction, index) => {
        const from = personById[instruction.from];
        const to = personById[instruction.to];
        return <div key={`${instruction.from}-${instruction.to}-${index}`} className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-100 bg-white p-4 sm:gap-4"><Avatar person={from} /><div className="min-w-0 flex-1"><p className="break-words text-sm font-bold text-navy">{from?.name || "Tripmate"} <span className="font-normal text-slate-400">pays</span> {to?.name || "Tripmate"}</p><p className="mt-1 text-xs text-slate-500">Once paid, this transfer clears the outstanding balance.</p></div><div className="ml-auto flex items-center gap-3"><strong className="text-base text-navy">{formatMoney(instruction.amount, currency)}</strong><Button className="px-3" onClick={() => onMarkPaid(instruction)}><Icon name="check" size={16} /><span className="hidden sm:inline">Mark paid</span><span className="sm:hidden">Paid</span></Button></div></div>;
      })}</div> : <EmptyState title={data.participants.length ? "Everyone is all square" : "Add your trip crew"} detail={data.participants.length ? "There are no outstanding balances to settle right now." : "Add participants and start tracking shared costs to calculate settlements."} />}
    </Panel>
    <Panel><SectionTitle title="Settlement history" subtitle="Completed transfers reduce outstanding balances automatically." />
      {data.settlements.length ? <div className="space-y-3">{[...data.settlements].sort((a, b) => b.date.localeCompare(a.date)).map((settlement) => <div key={settlement.id} className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 sm:p-4"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><Icon name="check" size={17} /></span><div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold text-navy">{personById[settlement.from]?.name || "Tripmate"} paid {personById[settlement.to]?.name || "Tripmate"}</p><p className="mt-0.5 text-xs text-slate-500">{formatDate(settlement.date)}</p></div><strong className="text-sm text-navy">{formatMoney(settlement.amount, currency)}</strong></div>)}</div> : <p className="rounded-xl bg-slate-50 px-4 py-5 text-center text-sm text-slate-500">Completed settlements will appear here.</p>}
    </Panel>
  </div>;
}

function ItineraryPage({ data, currency, onAdd, onEdit, onDelete, onMove }) {
  const destinations = [...(data.destinations || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return <div className="space-y-5">
    <Panel className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-[#e7f5f5] to-[#f8f3e7]"><div><div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-ocean"><Icon name="map" size={16} />Your trip, your way</div><h2 className="mt-2 text-xl font-extrabold text-navy">The itinerary</h2><p className="mt-1 max-w-xl text-sm text-slate-600">Add as many stops as your trip needs. Reorder them any time—your expense links stay with each place.</p></div><Button onClick={onAdd}><Icon name="plus" size={16} />Add a stop</Button></Panel>
    <Panel><SectionTitle title={destinations.length ? `${destinations.length} ${destinations.length === 1 ? "stop" : "stops"} planned` : "Nothing on the schedule yet"} subtitle={destinations.length ? "Use the arrows to arrange your route. Costs are summarized from linked expenses." : "Add a beach, restaurant, waterfall, or any place you plan to visit."} />
      {destinations.length ? <div className="relative space-y-4 before:absolute before:bottom-5 before:left-[19px] before:top-5 before:w-px before:bg-slate-200 sm:before:left-[23px]">{destinations.map((destination, index) => {
        const summary = getDestinationSummary(data, destination.id);
        const activities = Array.isArray(destination.activities) ? destination.activities : [];
        return <article key={destination.id} className="relative pl-10 sm:pl-12">
          <span className="absolute left-2 top-5 z-10 flex h-6 w-6 items-center justify-center rounded-full border-4 border-white bg-ocean text-[9px] font-bold text-white shadow-sm sm:left-3 sm:h-7 sm:w-7">{index + 1}</span>
          <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
            {destination.photo && <img src={destination.photo} alt={`Photo of ${destination.name}`} className="h-36 w-full object-cover sm:h-44" loading="lazy" />}
            <div className="p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-sky-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-ocean">{destination.type}</span>{(destination.date || destination.time) && <span className="flex items-center gap-1 text-xs font-semibold text-slate-500"><Icon name="calendar" size={13} />{destination.date ? formatDate(destination.date) : "Date not set"}{destination.time && ` · ${destination.time}`}</span>}</div>
                  <h3 className="mt-2 break-words text-lg font-bold text-navy">{destination.name}</h3>
                  {destination.location && <p className="mt-1 break-words text-sm text-slate-500">{destination.location}</p>}
                  {destination.mapUrl && <a className="mt-1.5 inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-ocean hover:text-navy" href={destination.mapUrl} target="_blank" rel="noreferrer"><Icon name="map" size={14} />Open map</a>}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30" onClick={() => onMove(destination.id, -1)} disabled={index === 0} aria-label={`Move ${destination.name} up`} title="Move up">↑</button>
                  <button className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30" onClick={() => onMove(destination.id, 1)} disabled={index === destinations.length - 1} aria-label={`Move ${destination.name} down`} title="Move down">↓</button>
                  <RowActions onEdit={() => onEdit(destination)} onDelete={() => onDelete(destination)} />
                </div>
              </div>
              {activities.length > 0 && <div className="mt-4"><p className="text-xs font-bold uppercase tracking-wide text-slate-400">Activities</p><ul className="mt-2 grid gap-1.5 sm:grid-cols-2">{activities.map((activity, activityIndex) => <li key={`${destination.id}-${activityIndex}`} className="flex items-start gap-2 text-sm text-slate-600"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-ocean" />{activity}</li>)}</ul></div>}
              {destination.notes && <p className="mt-4 rounded-xl bg-slate-50 px-3 py-2.5 text-sm leading-5 text-slate-600">{destination.notes}</p>}
              {destination.reminder && <p className="mt-2 flex items-start gap-2 text-xs text-amber-800"><Icon name="sparkles" size={14} className="mt-0.5 shrink-0" />Reminder: {destination.reminder}</p>}
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3">
                <MiniMetric label="Estimated budget" value={formatMoney(summary.budget, currency)} />
                <MiniMetric label="Actual expenses" value={formatMoney(summary.actual, currency)} />
                <div className="col-span-2 sm:col-span-1"><MiniMetric label={summary.remaining < 0 ? "Over estimate" : "Budget remaining"} value={formatMoney(Math.abs(summary.remaining), currency)} /></div>
              </div>
              <button onClick={() => onEdit(destination)} className="mt-3 min-h-10 rounded-lg px-2 text-sm font-semibold text-ocean hover:bg-sky-50">Edit stop details</button>
            </div>
          </div>
        </article>;
      })}</div> : <EmptyState title="Your route starts here" detail="Build a flexible schedule with any places or activities. You can add or reorder stops whenever plans change." action={<Button onClick={onAdd}><Icon name="plus" size={16} />Add your first stop</Button>} />}
    </Panel>
  </div>;
}

function CategoryEditor({ label, categories, onChange }) {
  const [draft, setDraft] = useState("");
  function addCategory() {
    const category = draft.trim().slice(0, 40);
    if (!category || categories.some((item) => item.toLowerCase() === category.toLowerCase())) return;
    onChange([...categories, category]);
    setDraft("");
  }
  return <div><p className="mb-1.5 text-sm font-semibold text-slate-700">{label}</p><div className="flex flex-wrap gap-2">{categories.map((category) => <span key={category} className="inline-flex items-center gap-1 rounded-full bg-sky-50 py-1 pl-3 pr-1 text-xs font-semibold text-slate-700">{category}<button type="button" className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-white hover:text-rose-600 disabled:opacity-30" aria-label={`Remove ${category}`} disabled={categories.length <= 1} onClick={() => onChange(categories.filter((item) => item !== category))}><Icon name="close" size={14} /></button></span>)}</div><div className="mt-2 flex gap-2"><input className={inputClass} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={`New ${label.toLowerCase().replace(" categories", "")} category`} maxLength={40} /><Button type="button" variant="secondary" disabled={!draft.trim()} onClick={addCategory}>Add</Button></div></div>;
}

function SettingsPage({ data, currency, role, onSave, onManageParticipants, onManageMembers, onClear }) {
  const [trip, setTrip] = useState(data.trip);
  const [expenseCategories, setExpenseCategories] = useState(data.expenseCategories || CATEGORIES);
  const [destinationCategories, setDestinationCategories] = useState(data.destinationCategories || DEFAULT_DESTINATION_CATEGORIES);
  const [errors, setErrors] = useState({});
  useEffect(() => {
    setTrip(data.trip);
    setExpenseCategories(data.expenseCategories || CATEGORIES);
    setDestinationCategories(data.destinationCategories || DEFAULT_DESTINATION_CATEGORIES);
  }, [data.trip, data.expenseCategories, data.destinationCategories]);
  function submit(event) {
    event.preventDefault();
    const nextErrors = {};
    if (!trip.name.trim()) nextErrors.name = "Add a name for your trip.";
    if (trip.startDate && trip.endDate && trip.endDate < trip.startDate) nextErrors.endDate = "End date must be on or after the start date.";
    if (Number(trip.budget) < 0) nextErrors.budget = "Budget cannot be negative.";
    if (trip.coverPhoto && !isHttpUrl(trip.coverPhoto)) nextErrors.coverPhoto = "Use a valid http or https image address.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    onSave({ ...trip, budget: Math.round(Number(trip.budget) || 0) }, { expenseCategories, destinationCategories });
  }
  function update(key, value) {
    setTrip((current) => ({ ...current, [key]: key === "budget" ? toCents(value) : value }));
  }
  return <div className="grid items-start gap-5 xl:grid-cols-[1fr_340px]">
    <Panel><SectionTitle title="Make this trip yours" subtitle="Update the details everyone sees across the tracker." />
      <form className="space-y-5" onSubmit={submit} noValidate>
        <Field label="Trip name"><input className={inputClass} value={trip.name} onChange={(event) => update("name", event.target.value)} placeholder="e.g. La Union Weekend" maxLength={70} required aria-invalid={Boolean(errors.name)} />{errors.name && <span className="mt-1 block text-xs text-rose-600">{errors.name}</span>}</Field>
        <Field label="Beach destination"><input className={inputClass} value={trip.destination} onChange={(event) => update("destination", event.target.value)} placeholder="e.g. San Juan, La Union" maxLength={100} /></Field>
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Start date"><input className={inputClass} type="date" value={trip.startDate || ""} onChange={(event) => update("startDate", event.target.value)} /></Field><Field label="End date"><input className={inputClass} type="date" value={trip.endDate || ""} onChange={(event) => update("endDate", event.target.value)} />{errors.endDate && <span className="mt-1 block text-xs text-rose-600">{errors.endDate}</span>}</Field></div>
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Overall budget"><input className={inputClass} type="number" min="0" step="0.01" value={fromCents(trip.budget)} onChange={(event) => update("budget", event.target.value)} required />{errors.budget && <span className="mt-1 block text-xs text-rose-600">{errors.budget}</span>}</Field><Field label="Currency"><select className={inputClass} value={trip.currency || currency} onChange={(event) => update("currency", event.target.value)}><option value="PHP">PHP — Philippine Peso (₱)</option><option value="USD">USD — US Dollar ($)</option><option value="SGD">SGD — Singapore Dollar (S$)</option><option value="AUD">AUD — Australian Dollar (A$)</option><option value="JPY">JPY — Japanese Yen (¥)</option></select></Field></div>
        <Field label="Trip description"><textarea className={`${inputClass} min-h-28 resize-y`} value={trip.description || ""} onChange={(event) => update("description", event.target.value)} placeholder="A little note about your trip..." maxLength={300} /></Field>
        <Field label="Trip cover photo (optional)"><input className={inputClass} type="url" value={trip.coverPhoto || ""} onChange={(event) => update("coverPhoto", event.target.value)} placeholder="https://example.com/your-trip-photo.jpg" />{errors.coverPhoto && <span className="mt-1 block text-xs text-rose-600">{errors.coverPhoto}</span>}{trip.coverPhoto && isHttpUrl(trip.coverPhoto) && <img src={trip.coverPhoto} alt="Trip cover preview" className="mt-3 h-36 w-full rounded-xl object-cover" />}</Field>
        <div className="space-y-5 border-t border-slate-100 pt-5"><CategoryEditor label="Expense categories" categories={expenseCategories} onChange={setExpenseCategories} /><CategoryEditor label="Destination categories" categories={destinationCategories} onChange={setDestinationCategories} /></div>
        <div className="flex justify-end border-t border-slate-100 pt-4"><Button type="submit"><Icon name="check" size={16} />Save trip details</Button></div>
      </form>
    </Panel>
    <div className="space-y-5"><Panel><div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-50 text-ocean"><Icon name="sparkles" /></div><h3 className="mt-4 font-bold text-navy">Your data travels with you</h3><p className="mt-2 text-sm leading-6 text-slate-500">Trip records are stored securely in your Roamlet cloud workspace and available across your devices.</p><div className="mt-4 rounded-xl bg-slate-50 px-3 py-3 text-xs text-slate-500">Access role: {role}. Changes are protected by database permissions.</div>    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4"><div><p className="text-sm font-bold text-navy">Tripmates</p><p className="mt-0.5 text-xs text-slate-500">{data.participants.length} participant{data.participants.length === 1 ? "" : "s"}</p></div><Button variant="secondary" onClick={onManageParticipants}>Manage people</Button><Button variant="secondary" onClick={onManageMembers} disabled={role !== "owner" && role !== "admin"}>Share trip</Button></div></Panel>
      <Panel className="border-rose-100"><h3 className="font-bold text-navy">Clear trip activity</h3><p className="mt-1 text-sm leading-5 text-slate-500">Remove participants, expenses, payments, settlements, and itinerary stops. Trip settings and your custom categories will stay.</p><Button variant="danger" className="mt-4 w-full" onClick={onClear}><Icon name="trash" size={16} />Clear trip activity</Button></Panel>
    </div>
  </div>;
}

function DestinationModal({ item, data, currency, categories, onClose, onSave }) {
  const [form, setForm] = useState(() => ({
    id: item?.id || makeId("destination"),
    name: item?.name || "",
    type: item?.type || categories[0] || "Other",
    location: item?.location || "",
    mapUrl: item?.mapUrl || "",
    date: item?.date || "",
    time: item?.time || "",
    budget: item?.budget || 0,
    notes: item?.notes || "",
    reminder: item?.reminder || "",
    activitiesText: (item?.activities || []).join("\n"),
    photo: item?.photo || "",
    order: item?.order ?? data.destinations.length,
  }));
  const [error, setError] = useState("");
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  function submit(event) {
    event.preventDefault();
    if (!form.name.trim()) return setError("Enter a name for this stop.");
    if (Number(form.budget) < 0) return setError("The estimated budget cannot be negative.");
    if (form.mapUrl && !isHttpUrl(form.mapUrl)) return setError("Enter a valid http or https map link.");
    if (form.photo && !isHttpUrl(form.photo)) return setError("Enter a valid http or https photo link.");
    const activities = form.activitiesText.split(/\r?\n/).map((activity) => activity.trim()).filter(Boolean).slice(0, 40);
    onSave({
      ...form,
      name: form.name.trim(),
      location: form.location.trim(),
      mapUrl: form.mapUrl.trim(),
      photo: form.photo.trim(),
      budget: Math.round(Number(form.budget) || 0),
      notes: form.notes.trim(),
      reminder: form.reminder.trim(),
      activities,
      _isNew: !item,
    });
  }
  const typeOptions = [...new Set([...categories, form.type])];
  return <Modal title={item ? "Edit itinerary stop" : "Add an itinerary stop"} description="Add any place, meal, activity, or detour to your route." onClose={onClose} wide>
    <form className="space-y-4" onSubmit={submit} noValidate>
      <div className="grid gap-4 sm:grid-cols-2"><Field label="Place name"><input autoFocus className={inputClass} value={form.name} onChange={(event) => set("name", event.target.value)} placeholder="e.g. Nearby island" maxLength={90} required /></Field><Field label="Place type"><select className={inputClass} value={form.type} onChange={(event) => set("type", event.target.value)}>{typeOptions.map((category) => <option key={category}>{category}</option>)}</select></Field></div>
      <Field label="Address or location"><input className={inputClass} value={form.location} onChange={(event) => set("location", event.target.value)} placeholder="Street, town, or landmark" maxLength={180} /></Field>
      <div className="grid gap-4 sm:grid-cols-2"><Field label="Google Maps link (optional)"><input className={inputClass} type="url" value={form.mapUrl} onChange={(event) => set("mapUrl", event.target.value)} placeholder="https://maps.google.com/..." /></Field><Field label="Photo URL (optional)"><input className={inputClass} type="url" value={form.photo} onChange={(event) => set("photo", event.target.value)} placeholder="https://example.com/place.jpg" /></Field></div>
      {form.photo && isHttpUrl(form.photo) && <img src={form.photo} alt="Destination preview" className="h-36 w-full rounded-xl object-cover" />}
      <div className="grid gap-4 sm:grid-cols-3"><Field label="Visit date (optional)"><input className={inputClass} type="date" value={form.date} onChange={(event) => set("date", event.target.value)} /></Field><Field label="Arrival time (optional)"><input className={inputClass} type="time" value={form.time} onChange={(event) => set("time", event.target.value)} /></Field><Field label={`Estimated budget (${currency})`}><input className={inputClass} type="number" min="0" step="0.01" value={fromCents(form.budget)} onChange={(event) => set("budget", toCents(event.target.value))} /></Field></div>
      <Field label="Activities (one per line)"><textarea className={`${inputClass} min-h-24 resize-y`} value={form.activitiesText} onChange={(event) => set("activitiesText", event.target.value)} placeholder={"Swim and snorkel\nExplore the local market"} maxLength={1200} /></Field>
      <div className="grid gap-4 sm:grid-cols-2"><Field label="Travel notes"><textarea className={`${inputClass} min-h-20 resize-y`} value={form.notes} onChange={(event) => set("notes", event.target.value)} placeholder="What should everyone know?" maxLength={300} /></Field><Field label="Reminder"><textarea className={`${inputClass} min-h-20 resize-y`} value={form.reminder} onChange={(event) => set("reminder", event.target.value)} placeholder="e.g. Book a local guide" maxLength={180} /></Field></div>
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit"><Icon name="check" size={16} />{item ? "Save stop" : "Add stop"}</Button></div>
    </form>
  </Modal>;
}

function DeleteDestinationModal({ destination, data, onClose, onDelete }) {
  const linkedExpenses = data.expenses.filter((expense) => expense.destinationId === destination.id);
  const otherDestinations = data.destinations.filter((item) => item.id !== destination.id);
  const [action, setAction] = useState("unassigned");
  const [targetId, setTargetId] = useState(otherDestinations[0]?.id || "");
  return <Modal title="Remove this stop?" description={`“${destination.name}” will be removed from the itinerary. Its ${linkedExpenses.length} linked ${linkedExpenses.length === 1 ? "expense will" : "expenses will"} be preserved.`} onClose={onClose}>
    {linkedExpenses.length > 0 && <div className="space-y-3">
      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3 hover:bg-slate-50"><input className="mt-1 h-4 w-4 accent-[#127b91]" type="radio" name="destination-delete-action" checked={action === "unassigned"} onChange={() => setAction("unassigned")} /><span><strong className="block text-sm text-navy">Leave expenses unassigned</strong><span className="mt-1 block text-xs text-slate-500">Keep each expense and remove its destination link.</span></span></label>
      {otherDestinations.length > 0 && <div className="rounded-xl border border-slate-200 p-3 hover:bg-slate-50"><label className="flex cursor-pointer items-start gap-3"><input className="mt-1 h-4 w-4 accent-[#127b91]" type="radio" name="destination-delete-action" checked={action === "reassign"} onChange={() => setAction("reassign")} /><span><strong className="block text-sm text-navy">Reassign expenses to another stop</strong></span></label><select className={`${inputClass} mt-2`} value={targetId} onChange={(event) => { setTargetId(event.target.value); setAction("reassign"); }} aria-label="Reassign expenses to">{otherDestinations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>}
    </div>}
    {!linkedExpenses.length && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No expenses are linked to this stop.</p>}
    <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button variant="secondary" onClick={onClose}>Keep stop</Button><Button variant="danger" onClick={() => onDelete(destination.id, action === "reassign" ? targetId : "")}>Remove stop</Button></div>
  </Modal>;
}

function ExpenseModal({ item, data, currency, categories, onClose, onSave }) {
  const initial = item || {
    id: makeId("expense"), title: "", amount: 0, category: categories[0] || CATEGORIES[0], destinationId: "",
    paidBy: data.participants[0]?.id || "", sharedWith: data.participants.map((person) => person.id),
    splitType: "equal", customSplits: {}, percentageSplits: {}, date: today(), notes: "",
  };
  const [form, setForm] = useState(initial);
  const [amountInput, setAmountInput] = useState(item ? fromCents(item.amount) : "");
  const [error, setError] = useState("");
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const amount = /^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(amountInput.trim())
    ? Math.round(Number(amountInput) * 100)
    : 0;
  const customTotal = form.sharedWith.reduce((sum, id) => sum + (Number(form.customSplits?.[id]) || 0), 0);
  const percentTotal = form.sharedWith.reduce((sum, id) => sum + (Number(form.percentageSplits?.[id]) || 0), 0);
  function togglePerson(id) {
    setForm((current) => {
      const sharedWith = current.sharedWith.includes(id) ? current.sharedWith.filter((personId) => personId !== id) : [...current.sharedWith, id];
      return { ...current, sharedWith };
    });
  }
  function submit(event) {
    event.preventDefault();
    if (!form.title.trim()) return setError("Give this expense a name.");
    if (amount <= 0) return setError("Enter an amount greater than zero.");
    if (!form.date) return setError("Choose when this expense happened.");
    if (!form.paidBy || !data.participants.some((person) => person.id === form.paidBy)) return setError("Choose who paid for this expense.");
    if (!form.sharedWith.length) return setError("Choose at least one person to share this expense.");
    if (form.splitType === "custom" && form.sharedWith.some((id) => (Number(form.customSplits?.[id]) || 0) < 0)) return setError("Custom shares cannot be negative.");
    if (form.splitType === "percentage" && form.sharedWith.some((id) => (Number(form.percentageSplits?.[id]) || 0) < 0 || Number(form.percentageSplits?.[id]) > 100)) return setError("Each percentage must be between 0 and 100.");
    if (form.splitType === "custom" && customTotal !== amount) return setError(`Custom shares must add up to ${formatMoney(amount, currency)}.`);
    if (form.splitType === "percentage" && Math.abs(percentTotal - 100) > 0.001) return setError(`Percentages must add up to 100% (currently ${percentTotal}%).`);
    const customSplits = Object.fromEntries(form.sharedWith.map((id) => [id, Math.round(Number(form.customSplits?.[id]) || 0)]));
    const percentageSplits = Object.fromEntries(form.sharedWith.map((id) => [id, Number(form.percentageSplits?.[id]) || 0]));
    onSave({ ...form, title: form.title.trim(), amount, customSplits, percentageSplits, notes: form.notes.trim(), _isNew: !item });
  }
  return <Modal title={item ? "Edit expense" : "Add an expense"} description="Keep the whole crew up to date on shared costs." onClose={onClose} wide>
    <form className="space-y-4" onSubmit={submit} noValidate>
      <div className="grid gap-4 sm:grid-cols-2"><Field label="Expense name"><input autoFocus className={inputClass} value={form.title} onChange={(event) => set("title", event.target.value)} placeholder="e.g. Beach house" maxLength={90} required /></Field><Field label="Amount"><div className="relative"><span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">{currency}</span><input className={`${inputClass} pl-14`} type="text" inputMode="decimal" value={amountInput} onChange={(event) => setAmountInput(event.target.value)} required /></div></Field></div>
      <div className="grid gap-4 sm:grid-cols-2"><Field label="Category"><select className={inputClass} value={form.category} onChange={(event) => set("category", event.target.value)}>{[...new Set([...categories, form.category])].map((category) => <option key={category}>{category}</option>)}</select></Field><Field label="Who paid?"><select className={inputClass} value={form.paidBy} onChange={(event) => set("paidBy", event.target.value)}>{data.participants.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></Field></div>
      <Field label="Destination (optional)"><select className={inputClass} value={form.destinationId || ""} onChange={(event) => set("destinationId", event.target.value)}><option value="">Not tied to a destination</option>{data.destinations.map((destination) => <option key={destination.id} value={destination.id}>{destination.name}</option>)}</select></Field>
      <Field label="Date"><input className={inputClass} type="date" value={form.date} onChange={(event) => set("date", event.target.value)} required /></Field>
      <Field label="Split this expense"><select className={inputClass} value={form.splitType} onChange={(event) => set("splitType", event.target.value)}><option value="equal">Split equally</option><option value="custom">Set custom amounts</option><option value="percentage">Split by percentage</option></select></Field>
      <div><p className="mb-2 text-sm font-semibold text-slate-700">Who is sharing? <span className="font-normal text-slate-400">({form.sharedWith.length} selected)</span></p><div className="grid max-h-40 grid-cols-1 gap-2 overflow-y-auto rounded-xl border border-slate-100 p-2 sm:grid-cols-2">{data.participants.map((person) => <label key={person.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 hover:bg-slate-50"><input className="h-4 w-4 accent-[#127b91]" type="checkbox" checked={form.sharedWith.includes(person.id)} onChange={() => togglePerson(person.id)} /><Avatar person={person} size="sm" /><span className="truncate text-sm text-slate-700">{person.name}</span></label>)}</div></div>
      {form.splitType !== "equal" && <div className="max-h-48 space-y-2 overflow-y-auto rounded-xl bg-slate-50 p-3">{form.sharedWith.map((id) => <div key={id} className="flex items-center gap-3"><Avatar person={data.participants.find((person) => person.id === id)} size="sm" /><span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-700">{data.participants.find((person) => person.id === id)?.name}</span><label className="relative w-32"><span className="sr-only">{form.splitType === "custom" ? "Custom amount" : "Percentage"} for {data.participants.find((person) => person.id === id)?.name}</span><input className={`${inputClass} pr-9 text-right`} type="number" min="0" step={form.splitType === "custom" ? "0.01" : "0.1"} max={form.splitType === "percentage" ? "100" : undefined} value={form.splitType === "custom" ? fromCents(form.customSplits?.[id] || 0) : form.percentageSplits?.[id] ?? ""} placeholder="0" onChange={(event) => setForm((current) => form.splitType === "custom" ? { ...current, customSplits: { ...current.customSplits, [id]: toCents(event.target.value) } } : { ...current, percentageSplits: { ...current.percentageSplits, [id]: Number(event.target.value) } })} /></label><span className="w-5 text-xs text-slate-400">{form.splitType === "custom" ? currency : "%"}</span></div>)}<p className={`text-right text-xs font-semibold ${form.splitType === "custom" ? customTotal === amount ? "text-emerald-700" : "text-slate-500" : Math.abs(percentTotal - 100) < 0.001 ? "text-emerald-700" : "text-slate-500"}`}>{form.splitType === "custom" ? `${formatMoney(customTotal, currency)} of ${formatMoney(amount, currency)}` : `${percentTotal}% of 100%`}</p></div>}
      <Field label="Notes (optional)"><textarea className={`${inputClass} min-h-20 resize-y`} value={form.notes || ""} onChange={(event) => set("notes", event.target.value)} placeholder="Add a note for the group..." maxLength={300} /></Field>
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit"><Icon name="check" size={16} />{item ? "Save changes" : "Save expense"}</Button></div>
    </form>
  </Modal>;
}

function ParticipantModal({ item, onClose, onSave }) {
  const [name, setName] = useState(item?.name || "");
  const [email, setEmail] = useState(item?.email || "");
  const [error, setError] = useState("");
  function submit(event) {
    event.preventDefault();
    if (!name.trim()) return setError("Add a name for this tripmate.");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError("Enter a valid email address.");
    onSave({ id: item?.id || makeId("person"), name: name.trim(), email: email.trim(), color: item?.color || ["#eaa27c", "#7fa7cf", "#a38ac1", "#72a993", "#d1859b"][Math.floor(Math.random() * 5)], _isNew: !item });
  }
  return <Modal title={item ? "Edit tripmate" : "Add a tripmate"} description="Add a friend to the shared trip ledger." onClose={onClose}>
    <form className="space-y-4" onSubmit={submit} noValidate><Field label="Full name"><input autoFocus className={inputClass} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Alex Rivera" maxLength={70} /></Field><Field label="Email (optional)"><input className={inputClass} type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="alex@example.com" maxLength={120} /></Field>{error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}<div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit"><Icon name="check" size={16} />{item ? "Save changes" : "Add tripmate"}</Button></div></form>
  </Modal>;
}

function PaymentModal({ item, data, currency, onClose, onSave }) {
  const [form, setForm] = useState(item || { id: makeId("payment"), participantId: data.participants[0]?.id || "", amount: 0, date: today(), method: "GCash", status: "paid", notes: "" });
  const [error, setError] = useState("");
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  function submit(event) {
    event.preventDefault();
    if (!form.participantId) return setError("Choose who made this payment.");
    if (!form.amount || form.amount <= 0) return setError("Enter an amount greater than zero.");
    if (!form.date) return setError("Choose the payment date.");
    onSave({ ...form, amount: Math.round(Number(form.amount)), notes: form.notes.trim(), _isNew: !item });
  }
  return <Modal title={item ? "Edit payment" : "Record a payment"} description="Track contributions to the shared trip fund." onClose={onClose}>
    <form className="space-y-4" onSubmit={submit} noValidate><Field label="Participant"><select className={inputClass} value={form.participantId} onChange={(event) => set("participantId", event.target.value)}>{data.participants.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></Field><Field label="Amount"><div className="relative"><span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">{currency}</span><input className={`${inputClass} pl-14`} type="number" min="0.01" step="0.01" value={fromCents(form.amount)} onChange={(event) => set("amount", toCents(event.target.value))} /></div></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="Payment date"><input className={inputClass} type="date" value={form.date} onChange={(event) => set("date", event.target.value)} /></Field><Field label="Payment method"><select className={inputClass} value={form.method} onChange={(event) => set("method", event.target.value)}>{["GCash", "Bank transfer", "Cash", "PayPal", "Other"].map((method) => <option key={method}>{method}</option>)}</select></Field></div><Field label="Status"><select className={inputClass} value={form.status} onChange={(event) => set("status", event.target.value)}><option value="paid">Paid — received</option><option value="pending">Pending — not received yet</option></select></Field><Field label="Notes (optional)"><textarea className={`${inputClass} min-h-20 resize-y`} value={form.notes || ""} onChange={(event) => set("notes", event.target.value)} maxLength={300} placeholder="e.g. For the villa deposit" /></Field>{error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}<div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit"><Icon name="check" size={16} />{item ? "Save changes" : "Record payment"}</Button></div></form>
  </Modal>;
}

export default App;
