import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { verifyRazorpayPaymentSignature } from "@/lib/razorpay";
import { notifyOrderConfirmed } from "@/lib/notifications";

export async function POST(req: NextRequest) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      razorpay_order_id?: string;
      razorpay_payment_id?: string;
      razorpay_signature?: string;
    };

    const rpOrderId = body.razorpay_order_id?.trim();
    const rpPaymentId = body.razorpay_payment_id?.trim();
    const rpSignature = body.razorpay_signature?.trim();

    if (!rpOrderId || !rpPaymentId || !rpSignature) {
      return NextResponse.json({ error: "Missing payment verification fields." }, { status: 400 });
    }

    const isValid = await verifyRazorpayPaymentSignature({
      razorpayOrderId: rpOrderId,
      razorpayPaymentId: rpPaymentId,
      razorpaySignature: rpSignature,
    });

    if (!isValid) {
      return NextResponse.json({ error: "Invalid payment signature." }, { status: 400 });
    }

    const db = await getDb();
    const ordersCol = db.collection("orders");

    // 1. Check if order already created (e.g. via webhook or retry)
    const existingOrder = await ordersCol.findOne({
      razorpayOrderId: rpOrderId,
      userId: session.userId,
    });

    if (existingOrder) {
      return NextResponse.json({
        ok: true,
        orderNumber: existingOrder.orderNumber,
        orderId: existingOrder._id.toString(),
      });
    }

    // 2. Find pending checkout session
    const pendingCol = db.collection("pending_checkouts");
    const pending = await pendingCol.findOne({
      razorpayOrderId: rpOrderId,
      userId: session.userId,
    });

    if (!pending) {
      return NextResponse.json({ error: "Order session not found." }, { status: 404 });
    }

    const now = new Date();
    const isCod = pending.paymentMethod === "cod";
    const nextPaymentStatus = isCod ? "advance_paid" : "paid";

    const orderDoc = {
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
      paymentStatus: nextPaymentStatus,
      razorpayOrderId: rpOrderId,
      razorpayPaymentId: rpPaymentId,
      orderStatus: "confirmed",
      mode: pending.mode || "cart",
      statusHistory: [
        {
          status: "confirmed",
          at: now,
          note: "Razorpay payment verified",
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    const inserted = await ordersCol.insertOne(orderDoc);

    // Clean up pending checkout & cart
    await pendingCol.deleteOne({ _id: pending._id });
    if (pending.mode !== "buy_now") {
      await db.collection("carts").deleteOne({ userId: session.userId });
    }

    await notifyOrderConfirmed({
      orderNumber: pending.orderNumber as string,
      totalAmount: pending.totalAmount as number,
      paymentMethod: isCod ? "cod" : "razorpay",
      customerPhone: (pending.customerPhone as string) || session.phone,
      customerEmail: (pending.customerEmail as string) || session.email,
      customerName: pending.customerName as string,
      advanceAmount: pending.advanceAmount as number,
      codDueAmount: pending.codDueAmount as number,
      shippingAddress: pending.shippingAddress as never,
      items: pending.items as never,
    });

    return NextResponse.json({
      ok: true,
      orderNumber: pending.orderNumber,
      orderId: inserted.insertedId.toString(),
    });
  } catch (error) {
    console.error("Payment verify error:", error);
    return NextResponse.json({ error: "Payment verification failed." }, { status: 500 });
  }
}
