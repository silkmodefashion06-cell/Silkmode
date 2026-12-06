import type { Metadata } from "next";
import Link from "next/link";
import AnnouncementBar from "@/components/AnnouncementBar";
import Header from "@/components/Header";
import Footer from "@/components/Footer";

export const metadata: Metadata = {
  title: "Return, Refund & Cancellation Policy | SilkMode Fashion",
  description:
    "Read SilkMode Fashion's pre-shipment cancellation, 3-day return eligibility, and refund policy.",
};

export default function ReturnPolicyPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#FDFBF7] text-stone-900">
      <AnnouncementBar />
      <Header />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <div className="bg-white border border-[#E8DEC8] rounded-2xl p-6 sm:p-10 shadow-xs space-y-6">
          <div className="border-b border-stone-100 pb-4">
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#58111A] font-semibold">
              SilkMode Fashion • Surat
            </p>
            <h1 className="font-serif-luxury text-2xl sm:text-3xl font-bold text-stone-900 mt-1">
              Return, Refund &amp; Cancellation Policy
            </h1>
            <p className="text-xs text-stone-500 mt-1">Last updated: November 2026</p>
          </div>

          <section className="space-y-2 text-sm text-stone-700 leading-relaxed">
            <h2 className="font-serif-luxury text-lg font-bold text-stone-900">
              1. Order Cancellation Policy
            </h2>
            <p>
              <strong>Orders once placed cannot be cancelled.</strong> Please review your selected
              saree/outfit, shade, quantity, and delivery address carefully before completing
              checkout.
            </p>
          </section>

          <section className="space-y-2 text-sm text-stone-700 leading-relaxed">
            <h2 className="font-serif-luxury text-lg font-bold text-stone-900">
              2. 3-Day Return Eligibility (WhatsApp Support)
            </h2>
            <p>
              We accept return requests within <strong>3 days (72 hours) of delivery</strong>{" "}
              strictly for the following reasons:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Damaged or defective product received</li>
              <li>Wrong product delivered</li>
              <li>Incorrect colour delivered compared to your ordered shade</li>
            </ul>
            <p>
              To request a return, please message us directly on{" "}
              <a
                href="https://wa.me/917359345438"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#58111A] font-semibold underline"
              >
                WhatsApp (+91 7359345438)
              </a>{" "}
              with your <strong>Order ID</strong> and the following{" "}
              <strong>4 mandatory proofs</strong>:
            </p>
            <ol className="list-decimal pl-5 space-y-1">
              <li>
                <strong>Unboxing Video</strong> (360° uncut, full parcel opening process from
                sealed package).
              </li>
              <li>
                <strong>Product Images</strong> (clear, multiple angles showing defect/damage).
              </li>
              <li>
                <strong>Parcel Image</strong> (outer package condition).
              </li>
              <li>
                <strong>Shipping Label Image</strong> (with visible details).
              </li>
            </ol>
            <p>
              Return requests without these valid proofs will not be approved. Items must be
              unused, unwashed, and in original packaging with tags intact.
            </p>
          </section>

          <section className="space-y-2 text-sm text-stone-700 leading-relaxed">
            <h2 className="font-serif-luxury text-lg font-bold text-stone-900">
              3. Refund Processing
            </h2>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong>Non-Refundable Delivery Fee:</strong> Any applicable delivery charge (such as
                the <strong>₹99 delivery charge</strong> on COD orders) is{" "}
                <strong>non-refundable</strong> on cancellations or returns. Only the net product
                amount paid is eligible for refund.
              </li>
              <li>
                <strong>Online Payments (Razorpay):</strong> Refunds for approved returns or
                pre-shipment cancellations are credited back to the original payment method within{" "}
                <strong>5–7 business days</strong>.
              </li>
              <li>
                <strong>Cash on Delivery (COD) Orders:</strong> For approved COD returns, please
                submit your <strong>UPI ID or Bank Account + IFSC</strong> in the return form.
                Refunds are processed manually via bank/UPI transfer within{" "}
                <strong>5–7 business days</strong> after quality verification.
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-sm text-stone-700 leading-relaxed">
            <h2 className="font-serif-luxury text-lg font-bold text-stone-900">
              4. Need Assistance?
            </h2>
            <p>
              Email us at{" "}
              <a
                href="mailto:silkmodefashion06@gmail.com"
                className="text-[#58111A] font-semibold underline"
              >
                silkmodefashion06@gmail.com
              </a>{" "}
              or call/WhatsApp <strong>+91 7359345438</strong>.
            </p>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
