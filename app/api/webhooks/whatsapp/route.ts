import { NextResponse } from "next/server";
import prisma from "@/lib/db";

/**
 * GET /api/webhooks/whatsapp - Meta Cloud API webhook verification challenge
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const expectedToken =
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || "narrowpath_whatsapp_verify";

  if (mode === "subscribe" && token === expectedToken && challenge) {
    return new NextResponse(challenge, { status: 200 });
  }

  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

/**
 * POST /api/webhooks/whatsapp - Records async delivery status callbacks from Meta
 * (sent, delivered, read, failed with exact error codes like 131042/131047/131026).
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const entries = Array.isArray(body?.entry) ? body.entry : [];

    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const value = change?.value;
        const statuses = Array.isArray(value?.statuses) ? value.statuses : [];

        for (const st of statuses) {
          const messageId = st?.id;
          const statusValue = (st?.status || "").toUpperCase();
          const errors = Array.isArray(st?.errors) ? st.errors : [];
          const errorDetails = errors
            .map((e: { code?: number; title?: string; message?: string; error_data?: { details?: string } }) =>
              `[${e.code ?? ""}] ${e.title || e.message || "Delivery error"}${
                e.error_data?.details ? `: ${e.error_data.details}` : ""
              }`
            )
            .join(" | ");

          if (statusValue === "FAILED" || errorDetails) {
            console.error(
              `[WhatsApp Webhook Delivery FAILED] id=${messageId} recipient=${st?.recipient_id}: ${errorDetails}`
            );
          } else {
            console.log(
              `[WhatsApp Webhook Status] id=${messageId} recipient=${st?.recipient_id} status=${statusValue}`
            );
          }

          if (messageId) {
            await prisma.notificationLog.updateMany({
              where: { providerMessageId: messageId },
              data: {
                status: statusValue || "UPDATED",
                ...(errorDetails ? { error: errorDetails } : {}),
              },
            });
          }
        }
      }
    }

    return NextResponse.json({ received: true }, { status: 200 });
  } catch (error: unknown) {
    console.error("[WhatsApp Webhook Error]:", error);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
