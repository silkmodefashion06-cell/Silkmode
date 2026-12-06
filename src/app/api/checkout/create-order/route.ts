import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionUser, UserAddress } from "@/lib/auth";
import { createRazorpayOrder } from "@/lib/razorpay";
import { mapDbProductToSaree } from "@/lib/products";
import { notifyOrderConfirmed } from "@/lib/notifications";

interface CheckoutItemInput {
  slug: string;
  colorName?: string;
  size?: string;
  quantity: number;
}

interface OrderItemSnapshot {
  productId: string;
  slug: string;
  name: string;
  code?: string;
  colorName?: string;
  size?: string;
  priceAtPurchase: number;
  quantity: number;
  image: string;
}

function generateOrderNumber(): string {
  const y = new Date().getFullYear();
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `SM-${y}-${rand}`;
}

export async function POST(req: NextRequest) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to place an order." }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      items?: CheckoutItemInput[];
      shippingAddress?: Partial<UserAddress>;
      paymentMethod?: "razorpay" | "cod";
      mode?: "cart" | "buy_now";
    };

    const itemsInput = Array.isArray(body.items) ? body.items : [];
    if (itemsInput.length === 0) {
      return NextResponse.json({ error: "Your order has no items." }, { status: 400 });
    }

    const paymentMethod = body.paymentMethod === "cod" ? "cod" : "razorpay";
    const addr = body.shippingAddress;
    const cleanPhone = (addr?.phone || "").replace(/\D/g, "").slice(-10);
    const cleanPin = (addr?.pincode || "").replace(/\D/g, "");

    if (
      !addr?.fullName?.trim() ||
      !/^[6-9]\d{9}$/.test(cleanPhone) ||
      !addr?.line1?.trim() ||
      !addr?.city?.trim() ||
      !addr?.state?.trim() ||
      !/^\d{6}$/.test(cleanPin)
    ) {
      return NextResponse.json(
        { error: "Please provide a complete shipping address with valid 10-digit phone and 6-digit pincode." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const productsCol = db.collection("products");
    const orderItems: OrderItemSnapshot[] = [];

    // 1. Validate products & build authoritative item snapshots (do not decrement stock until payment is verified)
    for (const input of itemsInput) {
      const qty = Math.max(1, Math.min(20, Math.floor(input.quantity || 1)));
      const productDoc = await productsCol.findOne({
        slug: input.slug,
        isActive: { $ne: false },
      });

      if (!productDoc) {
        return NextResponse.json(
          { error: `Product "${input.slug}" is no longer available.` },
          { status: 404 }
        );
      }

      const saree = mapDbProductToSaree(productDoc as never);
      let selectedSize: string | undefined;
      if (saree.sizes && saree.sizes.length > 0) {
        if (!input.size || !saree.sizes.includes(input.size)) {
          return NextResponse.json(
            { error: `Please select a valid size for "${saree.name}".` },
            { status: 400 }
          );
        }
        selectedSize = input.size;
      }

      const targetColor =
        (input.colorName ? saree.colors?.find((c) => c.name === input.colorName) : undefined) ||
        saree.colors?.[0];

      const imgIdx = targetColor?.imageIndex ?? 0;
      orderItems.push({
        productId: saree.id,
        slug: saree.slug,
        name: saree.name,
        code: saree.code,
        colorName: targetColor?.name,
        ...(selectedSize ? { size: selectedSize } : {}),
        priceAtPurchase: saree.price,
        quantity: qty,
        image: saree.images[imgIdx] || saree.images[0] || "/images/hero-banner-2.jpg",
      });
    }

    // 2. Compute authoritative totals on server
    // Business rule:
    // - COD: ₹99 delivery charge, no advance payment required (payableNow = 0, codDueAmount = subtotal + 99)
    // - Prepaid (Razorpay): Free delivery (₹99 saved) + ₹101 extra off on overall total (= ₹200 total saving)
    const subtotal = orderItems.reduce((sum, i) => sum + i.priceAtPurchase * i.quantity, 0);
    const isCod = paymentMethod === "cod";
    const shippingFee = isCod ? 99 : 0;
    const prepaidDiscount = isCod ? 0 : Math.min(101, subtotal);
    const totalAmount = Math.max(0, subtotal + shippingFee - prepaidDiscount);
    const payableNow = isCod ? 0 : totalAmount;
    const codDueAmount = isCod ? totalAmount : 0;

    if (isCod && totalAmount > 10000) {
      return NextResponse.json(
        {
          error:
            "Cash on Delivery is available only for orders up to ₹10,000. Please pay online via Razorpay.",
        },
        { status: 400 }
      );
    }

    const orderNumber = generateOrderNumber();
    const now = new Date();
    const shippingAddress = {
      label: addr.label?.trim() || "Home",
      fullName: addr.fullName.trim(),
      phone: cleanPhone,
      line1: addr.line1.trim(),
      ...(addr.line2?.trim() ? { line2: addr.line2.trim() } : {}),
      city: addr.city.trim(),
      state: addr.state.trim(),
      pincode: cleanPin,
    };

    // Direct COD flow: no advance payment required
    if (isCod) {
      const inserted = await db.collection("orders").insertOne({
        orderNumber,
        userId: session.userId,
        customerEmail: session.email ?? null,
        customerPhone: session.phone ?? cleanPhone,
        customerName: shippingAddress.fullName,
        items: orderItems,
        shippingAddress,
        subtotal,
        shippingFee,
        prepaidDiscount: 0,
        totalAmount,
        advanceAmount: 0,
        codDueAmount,
        paymentMethod: "cod",
        paymentStatus: "cod_pending",
        orderStatus: "confirmed",
        mode: body.mode || "cart",
        statusHistory: [
          {
            status: "confirmed",
            at: now,
            note: "Cash on Delivery order confirmed (₹99 delivery charge applies, no advance paid)",
          },
        ],
        createdAt: now,
        updatedAt: now,
      });

      if ((body.mode || "cart") !== "buy_now") {
        await db.collection("carts").deleteOne({ userId: session.userId });
      }

      await notifyOrderConfirmed({
        orderNumber,
        totalAmount,
        paymentMethod: "cod",
        customerPhone: session.phone ?? cleanPhone,
        customerEmail: session.email ?? undefined,
        customerName: shippingAddress.fullName,
        advanceAmount: 0,
        codDueAmount,
        shippingAddress,
        items: orderItems,
      });

      return NextResponse.json({
        ok: true,
        directCod: true,
        orderId: inserted.insertedId.toString(),
        orderNumber,
        totalAmount,
        payableNow: 0,
        codDueAmount,
        paymentMethod: "cod",
      });
    }

    let razorpayOrderId: string;
    try {
      const rpOrder = await createRazorpayOrder({
        amountInRupees: payableNow,
        receipt: orderNumber,
      });
      razorpayOrderId = rpOrder.id;
    } catch (err) {
      const isUnconfigured = err instanceof Error && err.message === "RAZORPAY_NOT_CONFIGURED";
      return NextResponse.json(
        {
          error: isUnconfigured
            ? "Online payment (Razorpay) is not configured yet. Please contact support."
            : "Could not initiate payment gateway. Please try again.",
        },
        { status: isUnconfigured ? 503 : 502 }
      );
    }

    // Save temporary pending checkout (Order is ONLY created in `orders` after payment verification)
    await db.collection("pending_checkouts").insertOne({
      orderNumber,
      razorpayOrderId,
      userId: session.userId,
      customerEmail: session.email ?? null,
      customerPhone: session.phone ?? cleanPhone,
      customerName: shippingAddress.fullName,
      items: orderItems,
      shippingAddress,
      subtotal,
      shippingFee,
      prepaidDiscount,
      totalAmount,
      advanceAmount: payableNow,
      codDueAmount,
      paymentMethod,
      mode: body.mode || "cart",
      createdAt: now,
      expiresAt: new Date(now.getTime() + 60 * 60 * 1000), // 1 hour TTL
    });

    return NextResponse.json({
      ok: true,
      orderNumber,
      totalAmount,
      payableNow,
      codDueAmount,
      prepaidDiscount,
      paymentMethod,
      razorpayOrderId,
      razorpayKeyId:
        process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID || null,
    });
  } catch (error) {
    console.error("Create order error:", error);
    return NextResponse.json({ error: "Unable to create order." }, { status: 500 });
  }
}
