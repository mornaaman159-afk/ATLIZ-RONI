// Vercel Serverless Function — /api/create-payment
// תשתית מוכנה לחיבור סליקת אשראי J5 (תפיסת מסגרת +20% על כל מוצר שקיל בנפרד בלבד) — Grow / Cardcom / PayPlus.
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const { orderId, total, delivery = 0, discount = 0, subtotal = 0, items = [], custName, custPhone } = req.body || {};
  const provider = process.env.PAYMENT_PROVIDER || "demo";
  const apiKey = process.env.PAYMENT_API_KEY || "";

  // חישוב תפיסת מסגרת J5: תוספת 20% אך ורק על כל מוצר שקיל (unit === "kg") בנפרד — לא על אריזות קבועות ולא על המשלוח!
  let j5Sub = 0;
  if (Array.isArray(items) && items.length > 0) {
    for (const item of items) {
      const base = Number(item.unitTotal || (Number(item.price || 0) * Number(item.weight || 1))) * Number(item.qty || 1);
      j5Sub += item.unit === "kg" ? base * 1.20 : base;
    }
    const discRatio = Number(subtotal) > 0 ? Number(discount) / Number(subtotal) : 0;
    j5Sub = Math.max(0, j5Sub - j5Sub * discRatio) + Number(delivery || 0);
  } else {
    j5Sub = Number(total || 0);
  }
  const j5Amount = Number(j5Sub.toFixed(2));

  if (!apiKey || provider === "demo") {
    return res.status(200).json({
      mode: "demo",
      approved: true,
      authCode: `J5-${Math.floor(10000 + Math.random() * 90000)}`,
      j5Amount
    });
  }

  // כאן מחברים את ה-API של הספק (Grow / Cardcom / PayPlus) עם j5Amount + 3D Secure מ-0 ₪ + Apple Pay / Bit
  return res.status(200).json({
    mode: provider,
    orderId,
    j5Amount,
    message: "Ready for live J5 capture integration"
  });
}
