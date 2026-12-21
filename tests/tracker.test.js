import test from "node:test";
import assert from "node:assert/strict";
import {
  allocateEqual,
  allocatePercent,
  calculateSettlements,
  CATEGORIES,
  createEmptyData,
  DEFAULT_DESTINATION_CATEGORIES,
  getDestinationSummary,
  getExpenseShares,
  getParticipantSummary,
  loadTrackerData,
} from "../src/lib/tracker.js";

test("first run starts with an empty trip and editable default categories", () => {
  const previousStorage = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => null };
  try {
    const { data, error } = loadTrackerData();
    assert.deepEqual(data, createEmptyData());
    assert.equal(error, "");
  } finally {
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  }
});

test("untouched built-in trip migrates to an empty trip when destinations are absent", () => {
  const previousStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: () => JSON.stringify({
      trip: { name: "La Union Weekend", destination: "San Juan, La Union", budget: 6500000 },
      participants: [
        { id: "p1", name: "Mia Santos" },
        { id: "p2", name: "Noah Reyes" },
        { id: "p3", name: "Lia Cruz" },
        { id: "p4", name: "Ethan Lim" },
      ],
      expenses: [
        { id: "e1", title: "Beachfront villa · 3 nights", amount: 2400000 },
        { id: "e2", title: "Van rental", amount: 960000 },
        { id: "e3", title: "Dinner at the surf shack", amount: 486500 },
        { id: "e4", title: "Groceries & breakfast", amount: 324800 },
        { id: "e5", title: "Surfboard rentals", amount: 180000 },
      ],
      payments: [
        { id: "pay1", amount: 1500000, status: "paid" },
        { id: "pay2", amount: 1200000, status: "paid" },
        { id: "pay3", amount: 1000000, status: "paid" },
        { id: "pay4", amount: 800000, status: "pending" },
      ],
    }),
  };
  try {
    const { data, error } = loadTrackerData();
    assert.deepEqual(data, createEmptyData());
    assert.equal(error, "");
  } finally {
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  }
});

test("equal and percentage splits allocate every cent", () => {
  assert.deepEqual(allocateEqual(100, ["a", "b", "c"]), { a: 34, b: 33, c: 33 });
  assert.equal(Object.values(allocatePercent(101, ["a", "b"], { a: 50, b: 50 })).reduce((a, b) => a + b, 0), 101);
});

test("custom splits settle what each person fronted without double counting contributions", () => {
  const data = {
    participants: [{ id: "a" }, { id: "b" }, { id: "c" }],
    expenses: [{
      amount: 1000, paidBy: "a", sharedWith: ["a", "b"], splitType: "custom",
      customSplits: { a: 700, b: 300 },
    }],
    payments: [{ participantId: "a", amount: 500, status: "paid" }],
    settlements: [],
  };
  assert.deepEqual(getExpenseShares(data.expenses[0]), { a: 700, b: 300 });
  assert.equal(getParticipantSummary(data, "a").balance, 300);
  assert.deepEqual(calculateSettlements(data), [{ from: "b", to: "a", amount: 300 }]);
});

test("paid settlement transfers reduce balances and pending contributions are excluded", () => {
  const data = {
    participants: [{ id: "a" }, { id: "b" }],
    expenses: [{ amount: 1000, paidBy: "a", sharedWith: ["a", "b"], splitType: "equal" }],
    payments: [{ participantId: "a", amount: 500, status: "paid" }, { participantId: "b", amount: 900, status: "pending" }],
    settlements: [{ from: "b", to: "a", amount: 500, status: "paid" }],
  };
  assert.equal(getParticipantSummary(data, "a").balance, 0);
  assert.equal(getParticipantSummary(data, "b").balance, 0);
  assert.deepEqual(calculateSettlements(data), []);
});

test("destination totals count only linked expenses and preserve independent budgets", () => {
  const data = {
    destinations: [{ id: "beach", budget: 2000 }, { id: "falls", budget: 500 }],
    expenses: [
      { amount: 1250, destinationId: "beach" },
      { amount: 400, destinationId: "falls" },
      { amount: 900, destinationId: "" },
    ],
  };
  assert.deepEqual(getDestinationSummary(data, "beach"), { actual: 1250, budget: 2000, remaining: 750 });
  assert.deepEqual(getDestinationSummary(data, "falls"), { actual: 400, budget: 500, remaining: 100 });
  assert.deepEqual(getDestinationSummary(data, "missing"), { actual: 0, budget: 0, remaining: 0 });
});

test("legacy saved trips receive destination and category defaults without losing records", () => {
  const previousStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: () => JSON.stringify({
      trip: { name: "Saved weekend", budget: 250000 },
      participants: [{ id: "p1" }],
      expenses: [{ id: "e1", amount: 10000 }],
      payments: [],
    }),
  };
  try {
    const { data } = loadTrackerData();
    assert.equal(data.trip.name, "Saved weekend");
    assert.equal(data.trip.coverPhoto, "");
    assert.equal(data.expenses.length, 1);
    assert.deepEqual(data.destinations, []);
    assert.deepEqual(data.expenseCategories, CATEGORIES);
    assert.deepEqual(data.destinationCategories, DEFAULT_DESTINATION_CATEGORIES);
  } finally {
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  }
});
