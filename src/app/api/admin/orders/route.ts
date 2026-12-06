import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const { errorResponse } = await requireAdmin();
  if (errorResponse) return errorResponse;

  const statusFilter = req.nextUrl.searchParams.get("status")?.trim();
  const query = {
    paymentStatus: { $in: ["paid", "advance_paid", "cod_pending", "refunded", "refund_pending"] },
    ...(statusFilter && statusFilter !== "all" ? { orderStatus: statusFilter } : {}),
  };

  const db = await getDb();
  const docs = await db
    .collection("orders")
    .find(query)
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();

  const orders = docs.map((d) => ({
    id: d._id.toString(),
    orderNumber: d.orderNumber,
    customerName: d.customerName,
    customerPhone: d.customerPhone,
    customerEmail: d.customerEmail ?? null,
    shippingAddress: d.shippingAddress ?? null,
    items: d.items ?? [],
    subtotal: d.subtotal ?? d.totalAmount,
    shippingFee: d.shippingFee ?? 0,
    prepaidDiscount: d.prepaidDiscount ?? 0,
    totalAmount: d.totalAmount,
    advanceAmount: d.advanceAmount ?? null,
    codDueAmount: d.codDueAmount ?? null,
    paymentMethod: d.paymentMethod,
    paymentStatus: d.paymentStatus,
    orderStatus: d.orderStatus,
    courierName: d.courierName ?? "",
    trackingNumber: d.trackingNumber ?? "",
    createdAt: d.createdAt,
  }));

  return NextResponse.json({ orders });
}
