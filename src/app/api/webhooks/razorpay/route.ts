import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { verifyRazorpayWebhookSignature } from "@/lib/razorpay";
import { notifyOrderConfirmed } from "@/lib/notifications";

interface RazorpayWebhookPayload {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
      };
    };
  };
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-razorpay-signature");

    const valid = await verifyRazorpayWebhookSignature(rawBody, signature);
    if (!valid) {
      return NextResponse.json({ error: "Invalid webhook signature." }, { status: 400 });
    }

    const eventHeaderId = req.headers.get("x-razorpay-event-id");
    const parsed = JSON.parse(rawBody) as RazorpayWebhookPayload;
    const eventType = parsed.event || "unknown";
    const paymentEntity = parsed.payload?.payment?.entity;
    const rpOrderId = paymentEntity?.order_id;
    const rpPaymentId = paymentEntity?.id;
    const idempotencyKey = eventHeaderId || `${eventType}:${rpOrderId}:${rpPaymentId}`;

    const db = await getDb();
    const webhookCol = db.collection("webhook_events");

    // Idempotency check
    try {
      await webhookCol.insertOne({
        eventId: idempotencyKey,
        provider: "razorpay",
        eventType,
        processedAt: new Date(),
      });
    } catch {
      return NextResponse.json({ ok: true, deduplicated: true });
    }

    if (!rpOrderId) {
      return NextResponse.json({ ok: true });
    }

    const ordersCol = db.collection("orders");
    const pendingCol = db.collection("pending_checkouts");
    const now = new Date();

    if (eventType === "payment.captured") {
      const existingOrder = await ordersCol.findOne({ razorpayOrderId: rpOrderId });
      if (existingOrder) {
        return NextResponse.json({ ok: true });
      }

      const pending = await pendingCol.findOne({ razorpayOrderId: rpOrderId });
      if (!pending) {
        return NextResponse.json({ ok: true });
      }

      const isCod = pending.paymentMethod === "cod";
      await ordersCol.insertOne({
        orderNumber: pending.orderNumber,
        userId: pending.userId,
        customerEmail: pending.customerEmail ?? null,
        customerPhone: pending.customerPhone,
        customerName: pending.customerName,
        items: pending.items,
        shippingAddress: pending.shippingAddress,
        subtotal: pending.subtotal,
        shippingFee: pending.shippingFee,
        prepaidDiscount: pending.prepaidDiscount ?? 0,
        totalAmount: pending.totalAmount,
        advanceAmount: pending.advanceAmount,
        codDueAmount: pending.codDueAmount,
        paymentMethod: pending.paymentMethod,
        paymentStatus: isCod ? "advance_paid" : "paid",
        razorpayOrderId: rpOrderId,
        razorpayPaymentId: rpPaymentId,
        orderStatus: "confirmed",
        mode: pending.mode || "cart",
        statusHistory: [
          {
            status: "confirmed",
            at: now,
            note: "Confirmed via Razorpay webhook",
          },
        ],
        createdAt: now,
        updatedAt: now,
      });

      await pendingCol.deleteOne({ _id: pending._id });
      if (pending.mode !== "buy_now") {
        await db.collection("carts").deleteOne({ userId: pending.userId });
      }

      await notifyOrderConfirmed({
        orderNumber: pending.orderNumber as string,
        totalAmount: pending.totalAmount as number,
        paymentMethod: isCod ? "cod" : "razorpay",
        customerPhone: pending.customerPhone as string,
        customerEmail: pending.customerEmail as string,
        customerName: pending.customerName as string,
        advanceAmount: pending.advanceAmount as number,
        codDueAmount: pending.codDueAmount as number,
        shippingAddress: pending.shippingAddress as never,
        items: pending.items as never,
      });
    } else if (eventType === "payment.failed") {
      await pendingCol.deleteOne({ razorpayOrderId: rpOrderId });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Razorpay webhook error:", error);
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}
