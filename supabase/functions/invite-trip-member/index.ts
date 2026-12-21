import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": Deno.env.get("APP_URL") || "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character] || character);
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return respond(405, { error: "Method not allowed." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const appUrl = Deno.env.get("APP_URL");
  const fromEmail = Deno.env.get("ROAMLET_FROM_EMAIL");
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !resendKey || !appUrl || !fromEmail) {
    return respond(503, { error: "Trip invitations are not configured. Set the Supabase, Resend, app URL, and verified sender secrets." });
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization) return respond(401, { error: "Sign in before inviting a tripmate." });
  let payload: { tripId?: string; email?: string; role?: string };
  try {
    payload = await request.json();
  } catch {
    return respond(400, { error: "Request body must be valid JSON." });
  }

  const email = payload.email?.trim().toLowerCase();
  const role = payload.role;
  if (!payload.tripId || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return respond(400, { error: "Provide a trip and a valid email address." });
  }
  if (!["admin", "editor", "viewer"].includes(role || "")) {
    return respond(400, { error: "Choose an admin, editor, or viewer role." });
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return respond(401, { error: "Your session is invalid. Sign in again." });
  const { data: callerRole, error: roleError } = await userClient.rpc("get_trip_role", { target_trip_id: payload.tripId });
  if (roleError || !["owner", "admin"].includes(callerRole)) {
    return respond(403, { error: "Only trip owners and admins can invite members." });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: profiles, error: profileError } = await admin.from("profiles").select("id, email").ilike("email", email).limit(1);
  if (profileError) return respond(500, { error: "Could not verify the invited account." });
  const invitee = profiles?.[0];
  if (!invitee) return respond(404, { error: "That email has no registered Roamlet account yet." });
  if (invitee.id === userData.user.id) return respond(400, { error: "You already own or belong to this trip." });

  const { data: existingMembers, error: existingMemberError } = await admin.from("trip_members")
    .select("id, status")
    .eq("trip_id", payload.tripId)
    .eq("user_id", invitee.id)
    .limit(1);
  if (existingMemberError) return respond(500, { error: "Could not check the current trip membership." });
  const { data: existingInvitations, error: existingInvitationError } = await admin.from("trip_members")
    .select("id, status")
    .eq("trip_id", payload.tripId)
    .eq("status", "pending")
    .ilike("invited_email", email)
    .limit(1);
  if (existingInvitationError) return respond(500, { error: "Could not check pending invitations." });
  const existing = existingMembers?.[0] || existingInvitations?.[0];
  if (existing) {
    return respond(409, { error: existing.status === "accepted" ? "This account is already a trip member." : "An invitation is already pending for this account." });
  }

  const { data: trip, error: tripError } = await admin.from("trips").select("name").eq("id", payload.tripId).single();
  if (tripError) return respond(404, { error: "Trip not found." });
  const { data: membership, error: insertError } = await admin.from("trip_members").insert({
    trip_id: payload.tripId,
    user_id: null,
    invited_email: email,
    role,
    status: "pending",
    invited_by: userData.user.id,
  }).select("id").single();
  if (insertError) return respond(500, { error: "Could not create the trip invitation." });

  const inviteUrl = new URL("/", appUrl);
  inviteUrl.searchParams.set("invite", membership.id);
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: fromEmail,
      to: [email],
      subject: `You're invited to ${trip.name} on Roamlet`,
      html: `<p>You have been invited to join <strong>${escapeHtml(trip.name)}</strong> on Roamlet as a ${escapeHtml(role)}.</p><p><a href="${inviteUrl.toString()}">Sign in to accept the invitation</a></p>`,
    }),
  });
  if (!response.ok) {
    const detail = await response.text();
    const { error: rollbackError } = await admin.from("trip_members").delete().eq("id", membership.id);
    if (rollbackError) console.error("Could not remove invitation after email delivery failed", rollbackError.message);
    console.error("Invitation email delivery failed", response.status, detail);
    return respond(502, { error: "Invitation email could not be delivered. Check the email provider configuration." });
  }

  return respond(200, { invitationId: membership.id, message: "Invitation email sent." });
});
