import { CATEGORIES, DEFAULT_DESTINATION_CATEGORIES, getExpenseShares } from "./tracker.js";
import { supabase } from "./supabase.js";

function requireSupabase() {
  if (!supabase) throw new Error("Cloud storage is not configured. Add the Supabase URL and publishable key to .env.local.");
  return supabase;
}

function unwrap(result) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

function mapTrip(row) {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    destination: row.destination,
    description: row.description,
    coverPhoto: row.cover_photo,
    startDate: row.start_date || "",
    endDate: row.end_date || "",
    budget: Number(row.budget) || 0,
    currency: row.currency || "PHP",
    archived: row.archived,
    createdAt: row.created_at,
    role: row.role || (row.owner_id === row.user_id ? "owner" : "viewer"),
    participants: Number(row.participant_count) || 0,
    destinations: Number(row.destination_count) || 0,
    expenses: Number(row.total_expenses) || 0,
  };
}

export async function listTrips() {
  const client = requireSupabase();
  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError) throw new Error(userError.message);
  if (!userData.user) throw new Error("Your session expired. Sign in again.");
  const trips = unwrap(await client.from("trips").select("*").order("created_at", { ascending: false })) || [];
  if (!trips.length) return [];

  const ids = trips.map((trip) => trip.id);
  const [membersResult, participantsResult, destinationsResult, expensesResult] = await Promise.all([
    client.from("trip_members").select("trip_id, user_id, role, status").in("trip_id", ids).eq("status", "accepted").eq("user_id", userData.user.id),
    client.from("participants").select("trip_id").in("trip_id", ids),
    client.from("destinations").select("trip_id").in("trip_id", ids),
    client.from("expenses").select("trip_id, amount").in("trip_id", ids),
  ]);
  const members = unwrap(membersResult) || [];
  const participants = unwrap(participantsResult) || [];
  const destinations = unwrap(destinationsResult) || [];
  const expenses = unwrap(expensesResult) || [];
  const countBy = (rows, key) => rows.reduce((counts, row) => {
    counts[row.trip_id] = (counts[row.trip_id] || 0) + 1;
    return counts;
  }, {});
  const expenseTotals = expenses.reduce((totals, expense) => {
    totals[expense.trip_id] = (totals[expense.trip_id] || 0) + Number(expense.amount || 0);
    return totals;
  }, {});
  const participantCounts = countBy(participants);
  const destinationCounts = countBy(destinations);
  return trips.map((trip) => {
    const membership = members.find((member) => member.trip_id === trip.id);
    return mapTrip({
      ...trip,
      role: trip.owner_id === userData.user.id ? "owner" : membership?.role || "viewer",
      participant_count: participantCounts[trip.id],
      destination_count: destinationCounts[trip.id],
      total_expenses: expenseTotals[trip.id],
    });
  });
}

export async function loadTripData(tripId) {
  const client = requireSupabase();
  const [tripResult, participantsResult, destinationsResult, expensesResult, splitsResult, paymentsResult, settlementsResult, expenseCategoriesResult, destinationCategoriesResult] = await Promise.all([
    client.from("trips").select("*").eq("id", tripId).single(),
    client.from("participants").select("*").eq("trip_id", tripId).order("name"),
    client.from("destinations").select("*").eq("trip_id", tripId).order("position"),
    client.from("expenses").select("*").eq("trip_id", tripId).order("expense_date", { ascending: false }),
    client.from("expense_splits").select("*").eq("trip_id", tripId),
    client.from("contributions").select("*").eq("trip_id", tripId).order("payment_date", { ascending: false }),
    client.from("settlements").select("*").eq("trip_id", tripId).order("settlement_date", { ascending: false }),
    client.from("expense_categories").select("name").eq("trip_id", tripId).order("name"),
    client.from("destination_categories").select("name").eq("trip_id", tripId).order("name"),
  ]);
  const trip = unwrap(tripResult);
  const participants = unwrap(participantsResult) || [];
  const destinations = unwrap(destinationsResult) || [];
  const expenses = unwrap(expensesResult) || [];
  const splits = unwrap(splitsResult) || [];
  const payments = unwrap(paymentsResult) || [];
  const settlements = unwrap(settlementsResult) || [];
  const expenseCategories = (unwrap(expenseCategoriesResult) || []).map((item) => item.name);
  const destinationCategories = (unwrap(destinationCategoriesResult) || []).map((item) => item.name);

  return {
    trip: {
      name: trip.name,
      destination: trip.destination,
      startDate: trip.start_date || "",
      endDate: trip.end_date || "",
      budget: Number(trip.budget) || 0,
      currency: trip.currency || "PHP",
      description: trip.description || "",
      coverPhoto: trip.cover_photo || "",
      updatedAt: trip.updated_at,
    },
    expenseCategories: expenseCategories.length ? expenseCategories : [...CATEGORIES],
    destinationCategories: destinationCategories.length ? destinationCategories : [...DEFAULT_DESTINATION_CATEGORIES],
    participants: participants.map((person) => ({ id: person.id, name: person.name, email: person.email, color: person.color })),
    destinations: destinations.map((destination) => ({
      id: destination.id,
      name: destination.name,
      type: destination.type,
      location: destination.location,
      mapUrl: destination.map_url,
      date: destination.visit_date || "",
      time: destination.visit_time ? String(destination.visit_time).slice(0, 5) : "",
      budget: Number(destination.budget) || 0,
      notes: destination.notes,
      reminder: destination.reminder,
      photo: destination.photo,
      activities: Array.isArray(destination.activities) ? destination.activities : [],
      order: destination.position,
    })),
    expenses: expenses.map((expense) => {
      const expenseSplits = splits.filter((split) => split.expense_id === expense.id);
      return {
        id: expense.id,
        title: expense.title,
        amount: Number(expense.amount) || 0,
        category: expense.category,
        paidBy: expense.paid_by || "",
        destinationId: expense.destination_id || "",
        date: expense.expense_date,
        splitType: expense.split_type,
        notes: expense.notes,
        sharedWith: expenseSplits.map((split) => split.participant_id),
        customSplits: Object.fromEntries(expenseSplits.map((split) => [split.participant_id, Number(split.amount)])),
        percentageSplits: Object.fromEntries(expenseSplits.map((split) => [split.participant_id, Number(split.percentage) || 0])),
      };
    }),
    payments: payments.map((payment) => ({
      id: payment.id,
      participantId: payment.participant_id,
      amount: Number(payment.amount) || 0,
      date: payment.payment_date,
      method: payment.method,
      status: payment.status,
      notes: payment.notes,
    })),
    settlements: settlements.map((settlement) => ({
      id: settlement.id,
      from: settlement.from_participant_id,
      to: settlement.to_participant_id,
      amount: Number(settlement.amount) || 0,
      date: settlement.settlement_date,
      status: settlement.status,
    })),
  };
}

export async function createTrip({ trip, participants, destinations }) {
  const client = requireSupabase();
  return unwrap(await client.rpc("create_trip_with_data", {
    trip_values: trip,
    participant_values: participants,
    destination_values: destinations,
    expense_category_values: [...CATEGORIES],
    destination_category_values: [...DEFAULT_DESTINATION_CATEGORIES],
  }));
}

export async function saveTripData(tripId, data, expectedUpdatedAt) {
  const expenseSplits = data.expenses.flatMap((expense) => {
    const shares = getExpenseShares(expense);
    return expense.sharedWith.map((participantId) => ({
      expense_id: expense.id,
      participant_id: participantId,
      amount: shares[participantId] || 0,
      percentage: expense.splitType === "percentage" ? Number(expense.percentageSplits?.[participantId]) || 0 : null,
    }));
  });
  const payload = {
    trip: data.trip,
    participants: data.participants,
    destinations: data.destinations.map((destination) => ({
      ...destination,
      mapUrl: destination.mapUrl || "",
      date: destination.date || "",
      time: destination.time || "",
      order: destination.order || 0,
    })),
    expenses: data.expenses.map((expense) => ({
      ...expense,
      paidBy: expense.paidBy || "",
      destinationId: expense.destinationId || "",
    })),
    expenseSplits,
    payments: data.payments,
    settlements: data.settlements,
    expenseCategories: data.expenseCategories || [...CATEGORIES],
    destinationCategories: data.destinationCategories || [...DEFAULT_DESTINATION_CATEGORIES],
  };
  return unwrap(await requireSupabase().rpc("save_trip_data", {
    target_trip_id: tripId,
    trip_data: payload,
    expected_updated_at: expectedUpdatedAt || null,
  }));
}

export async function setTripArchived(tripId, archived) {
  unwrap(await requireSupabase().rpc("set_trip_archived", {
    target_trip_id: tripId,
    archive_state: archived,
  }));
}

export async function deleteTrip(tripId) {
  unwrap(await requireSupabase().from("trips").delete().eq("id", tripId));
}

export async function getProfile(userId) {
  return unwrap(await requireSupabase().from("profiles").select("*").eq("id", userId).single());
}

export async function updateProfile(userId, values) {
  return unwrap(await requireSupabase().from("profiles").update({
    full_name: values.fullName.trim(),
    avatar_url: values.avatarUrl.trim() || null,
    updated_at: new Date().toISOString(),
  }).eq("id", userId).select().single());
}

export async function listTripMembers(tripId) {
  return unwrap(await requireSupabase()
    .from("trip_members")
    .select("id, invited_email, role, status, user_id, created_at")
    .eq("trip_id", tripId)
    .order("created_at"));
}

export async function inviteTripMember(tripId, email, role) {
  return unwrap(await requireSupabase().functions.invoke("invite-trip-member", {
    body: { tripId, email: email.trim(), role },
  }));
}

export async function removeTripMember(membershipId) {
  unwrap(await requireSupabase().from("trip_members").delete().eq("id", membershipId));
}

export async function acceptTripInvitation(invitationId) {
  unwrap(await requireSupabase().rpc("accept_trip_invitation", { invitation_id: invitationId }));
}

export function subscribeToTripUpdates(tripId, onUpdate) {
  const channel = requireSupabase()
    .channel(`trip-updates-${tripId}`)
    .on("postgres_changes", {
      event: "UPDATE",
      schema: "public",
      table: "trips",
      filter: `id=eq.${tripId}`,
    }, (payload) => onUpdate(payload.new.updated_at))
    .subscribe();
  return () => {
    channel.unsubscribe();
  };
}

export async function listPendingInvitations(email) {
  return unwrap(await requireSupabase().from("trip_members")
    .select("id, trip_id, invited_email, role, trips(name, destination)")
    .eq("status", "pending")
    .ilike("invited_email", email));
}

