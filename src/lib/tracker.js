export const STORAGE_KEY = "shoreline-trip-v1";

export const CATEGORIES = [
  "Accommodation",
  "Food and Drinks",
  "Transportation",
  "Groceries",
  "Beach Activities",
  "Entrance Fees",
  "Supplies",
  "Miscellaneous",
];

export const CATEGORY_COLORS = {
  Accommodation: "#1787a0",
  "Food and Drinks": "#f0a658",
  Transportation: "#7186bd",
  Groceries: "#59a879",
  "Beach Activities": "#e47765",
  "Entrance Fees": "#a779b7",
  Supplies: "#d2aa4c",
  Miscellaneous: "#7a9a9e",
};

export const DEFAULT_DESTINATION_CATEGORIES = [
  "Resort",
  "Beach",
  "Island",
  "Waterfall",
  "Restaurant",
  "Viewpoint",
  "Shopping",
  "Activity",
  "Other",
];

export const createEmptyData = () => ({
  trip: {
    name: "",
    destination: "",
    startDate: "",
    endDate: "",
    budget: 0,
    currency: "PHP",
    description: "",
    coverPhoto: "",
  },
  expenseCategories: [...CATEGORIES],
  destinationCategories: [...DEFAULT_DESTINATION_CATEGORIES],
  destinations: [],
  participants: [],
  expenses: [],
  payments: [],
  settlements: [],
});

function isUnmodifiedDemoTrip(data) {
  const expectedExpenses = [
    ["e1", "Beachfront villa · 3 nights", 2400000],
    ["e2", "Van rental", 960000],
    ["e3", "Dinner at the surf shack", 486500],
    ["e4", "Groceries & breakfast", 324800],
    ["e5", "Surfboard rentals", 180000],
  ];
  const expectedParticipants = [["p1", "Mia Santos"], ["p2", "Noah Reyes"], ["p3", "Lia Cruz"], ["p4", "Ethan Lim"]];
  const expectedPayments = [["pay1", 1500000, "paid"], ["pay2", 1200000, "paid"], ["pay3", 1000000, "paid"], ["pay4", 800000, "pending"]];
  const expectedDestinations = [["d1", "San Juan Surf Camp"], ["d2", "Tangadan Falls"], ["d3", "Dinner at the surf shack"]];
  const matches = (items, expected, project) => items.length === expected.length
    && expected.every((values, index) => JSON.stringify(project(items[index])) === JSON.stringify(values));

  return data.trip?.name === "La Union Weekend"
    && data.trip.destination === "San Juan, La Union"
    && data.trip.budget === 6500000
    && data.participants.length === expectedParticipants.length
    && expectedParticipants.every(([id, name]) => data.participants.some((person) => person.id === id && person.name === name))
    && matches(data.expenses, expectedExpenses, (expense) => [expense.id, expense.title, expense.amount])
    && matches(data.payments, expectedPayments, (payment) => [payment.id, payment.amount, payment.status])
    && (!data.destinations?.length || matches(data.destinations, expectedDestinations, (destination) => [destination.id, destination.name]))
    && (!data.settlements || data.settlements.length === 0);
}

export function loadTrackerData() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return { data: createEmptyData(), error: "" };
    const parsed = JSON.parse(stored);
    if (!parsed || !parsed.trip || !Array.isArray(parsed.participants) || !Array.isArray(parsed.expenses) || !Array.isArray(parsed.payments)) {
      return { data: createEmptyData(), error: "Saved trip data was invalid. Started a new trip." };
    }
    if (isUnmodifiedDemoTrip(parsed)) return { data: createEmptyData(), error: "" };
    return {
      data: {
        settlements: [],
        destinations: [],
        expenseCategories: [...CATEGORIES],
        destinationCategories: [...DEFAULT_DESTINATION_CATEGORIES],
        ...parsed,
        trip: { coverPhoto: "", ...parsed.trip },
        destinations: Array.isArray(parsed.destinations) ? parsed.destinations : [],
        expenseCategories: Array.isArray(parsed.expenseCategories) ? parsed.expenseCategories : [...CATEGORIES],
        destinationCategories: Array.isArray(parsed.destinationCategories) ? parsed.destinationCategories : [...DEFAULT_DESTINATION_CATEGORIES],
      },
      error: "",
    };
  } catch {
    return { data: createEmptyData(), error: "Saved trip data could not be read. Started a new trip." };
  }
}

export function formatMoney(cents, currency = "PHP") {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: currency || "PHP",
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  }).format((Number(cents) || 0) / 100);
}

export function formatDate(date) {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", year: "numeric" }).format(new Date(`${date}T00:00:00`));
}

export function allocateEqual(amount, participantIds) {
  if (!participantIds.length) return {};
  const base = Math.floor(amount / participantIds.length);
  let remainder = amount - base * participantIds.length;
  return Object.fromEntries(participantIds.map((id) => {
    const share = base + (remainder > 0 ? 1 : 0);
    remainder -= 1;
    return [id, share];
  }));
}

export function allocatePercent(amount, participantIds, percentages) {
  const rows = participantIds.map((id) => {
    const exact = amount * (Number(percentages[id]) || 0) / 100;
    return { id, amount: Math.floor(exact), fraction: exact - Math.floor(exact) };
  });
  let remaining = amount - rows.reduce((sum, row) => sum + row.amount, 0);
  rows.sort((a, b) => b.fraction - a.fraction);
  for (let index = 0; index < remaining; index += 1) rows[index % rows.length].amount += 1;
  return Object.fromEntries(rows.map(({ id, amount: share }) => [id, share]));
}

export function getExpenseShares(expense) {
  const ids = expense.sharedWith || [];
  if (!ids.length) return {};
  if (expense.splitType === "custom") {
    return Object.fromEntries(ids.map((id) => [id, Math.round(Number(expense.customSplits?.[id]) || 0)]));
  }
  if (expense.splitType === "percentage") {
    return allocatePercent(expense.amount, ids, expense.percentageSplits || {});
  }
  return allocateEqual(expense.amount, ids);
}

export function getParticipantSummary(data, participantId) {
  const contributions = data.payments
    .filter((payment) => payment.participantId === participantId && payment.status === "paid")
    .reduce((sum, payment) => sum + payment.amount, 0);
  const expensesPaid = data.expenses
    .filter((expense) => expense.paidBy === participantId)
    .reduce((sum, expense) => sum + expense.amount, 0);
  const expenseShares = data.expenses.reduce((sum, expense) => sum + (getExpenseShares(expense)[participantId] || 0), 0);
  const settlementsSent = (data.settlements || [])
    .filter((settlement) => settlement.status === "paid" && settlement.from === participantId)
    .reduce((sum, settlement) => sum + settlement.amount, 0);
  const settlementsReceived = (data.settlements || [])
    .filter((settlement) => settlement.status === "paid" && settlement.to === participantId)
    .reduce((sum, settlement) => sum + settlement.amount, 0);
  return {
    contributions,
    expensesPaid,
    expenseShares,
    settlementsSent,
    settlementsReceived,
    balance: expensesPaid - expenseShares + settlementsSent - settlementsReceived,
  };
}

export function calculateSettlements(data) {
  const debtors = [];
  const creditors = [];
  for (const participant of data.participants) {
    const balance = getParticipantSummary(data, participant.id).balance;
    if (balance < 0) debtors.push({ id: participant.id, remaining: -balance });
    if (balance > 0) creditors.push({ id: participant.id, remaining: balance });
  }
  debtors.sort((a, b) => b.remaining - a.remaining);
  creditors.sort((a, b) => b.remaining - a.remaining);
  const result = [];
  let debtorIndex = 0;
  let creditorIndex = 0;
  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
    const amount = Math.min(debtor.remaining, creditor.remaining);
    if (amount > 0) result.push({ from: debtor.id, to: creditor.id, amount });
    debtor.remaining -= amount;
    creditor.remaining -= amount;
    if (debtor.remaining === 0) debtorIndex += 1;
    if (creditor.remaining === 0) creditorIndex += 1;
  }
  return result;
}

export function getTotals(data) {
  const totalExpenses = data.expenses.reduce((sum, expense) => sum + expense.amount, 0);
  const totalContributions = data.payments
    .filter((payment) => payment.status === "paid")
    .reduce((sum, payment) => sum + payment.amount, 0);
  return {
    totalExpenses,
    totalContributions,
    remainingBudget: data.trip.budget - totalExpenses,
    totalToSettle: data.participants.reduce((sum, participant) => {
      const balance = getParticipantSummary(data, participant.id).balance;
      return balance < 0 ? sum - balance : sum;
    }, 0),
  };
}

export function getDestinationSummary(data, destinationId) {
  const actual = data.expenses
    .filter((expense) => expense.destinationId === destinationId)
    .reduce((sum, expense) => sum + expense.amount, 0);
  const destination = data.destinations.find((item) => item.id === destinationId);
  const budget = destination?.budget || 0;
  return { actual, budget, remaining: budget - actual };
}

