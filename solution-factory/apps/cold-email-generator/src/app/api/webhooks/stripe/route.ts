import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
const { stripe } = require("../../../../../../../packages/payments/src/index.js");

// Create the admin client lazily so a missing env var does not crash module load.
function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient(url, key);
}

export async function POST(req: Request) {
  const body = await req.text();
  const requestHeaders = await headers();
  const signature = requestHeaders.get("Stripe-Signature");
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!signature || !webhookSecret) {
    return new NextResponse("Missing Stripe signature or webhook secret", { status: 400 });
  }

  let event: any;

  try {
    event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
  } catch (err: any) {
    console.error(`Webhook signature verification failed: ${err.message}`);
    return new NextResponse(`Webhook Error: ${err.message}`, { status: 400 });
  }

  let supabaseAdmin;
  try {
    supabaseAdmin = getSupabaseAdmin();
  } catch (err: any) {
    console.error("Webhook configuration error:", err.message);
    return new NextResponse("Server configuration error", { status: 500 });
  }

  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as any;
      const userId = session.metadata?.supabase_user_id;

      if (!userId || !session.subscription) {
        // Nothing to provision (e.g. one-time payment or missing metadata).
        return NextResponse.json({ received: true });
      }

      const subscription = await stripe.subscriptions.retrieve(session.subscription);
      const record = {
        user_id: userId,
        stripe_customer_id: session.customer,
        stripe_subscription_id: session.subscription,
        status: "active",
        price_id: subscription.items.data[0]?.price?.id,
      };

      // Idempotent: webhooks are delivered more than once.
      const { data: existing } = await supabaseAdmin
        .from("subscriptions")
        .select("id")
        .eq("stripe_subscription_id", session.subscription)
        .maybeSingle();

      const { error } = existing
        ? await supabaseAdmin.from("subscriptions").update(record).eq("id", existing.id)
        : await supabaseAdmin.from("subscriptions").insert(record);

      if (error) {
        console.error("Supabase error updating subscription:", error);
        return new NextResponse("Error updating database", { status: 500 });
      }
    }

    if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      const subscription = event.data.object as any;
      const active = subscription.status === "active" || subscription.status === "trialing";

      const { error } = await supabaseAdmin
        .from("subscriptions")
        .update({ status: active ? "active" : "canceled" })
        .eq("stripe_subscription_id", subscription.id);

      if (error) {
        console.error("Supabase error canceling subscription:", error);
        return new NextResponse("Error updating database", { status: 500 });
      }
    }
  } catch (err: any) {
    console.error("Webhook handling error:", err);
    return new NextResponse("Webhook handling error", { status: 500 });
  }

  return NextResponse.json({ received: true });
}
