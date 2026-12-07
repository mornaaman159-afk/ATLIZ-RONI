// Vercel Serverless Function: /api/create-payment.js
// תשתית מוכנה לחיבור סליקת אשראי J5 (תפיסת מסגרת +20% למוצרים שקילים) — Grow / Tranzila / Cardcom.
// הוסף את פרטי המסוף שלך ב-Vercel Environment Variables ברגע שתקבל אותם מחברת הסליקה.

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { orderId, total, custName, custPhone, custEmail } = req.body || {};
  const j5Amount = Number((Number(total || 0) * 1.2).toFixed(2));

  if (!process.env.PAYMENT_TERMINAL_ID || !process.env.PAYMENT_API_KEY) {
    return res.status(200).json({
      mode: 'demo',
      message: 'טרם הוגדרו פרטי מסוף סליקה ב-Vercel Environment Variables',
      orderId,
      j5Amount
    });
  }

  // כאן מחברים את ה-API של הספק שבחרת (Tranzila / Grow / Cardcom) עם j5Amount
  return res.status(200).json({
    mode: 'ready',
    orderId,
    j5Amount,
    customer: { custName, custPhone, custEmail }
  });
}
