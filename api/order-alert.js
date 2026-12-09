// Vercel Serverless Function: /api/order-alert.js
// שולח הודעת וואטסאפ אוטומטית למור ולרוני (או לקבוצת וואטסאפ של האטליז) בכל הזמנה חדשה באתר.
// תומך ב-GREEN-API (מומלץ ופשוט לחיבור) וכן ב-Webhook כללי (Make / Zapier).

function toWhatsAppChatId(raw) {
  if (!raw) return null;
  const cleaned = String(raw).trim();
  if (cleaned.endsWith('@g.us') || cleaned.endsWith('@c.us')) return cleaned;
  let digits = cleaned.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('0')) digits = '972' + digits.slice(1);
  else if (!digits.startsWith('972') && digits.length === 9) digits = '972' + digits;
  return `${digits}@c.us`;
}

function formatOrderMessage(order, siteUrl) {
  const itemsLines = (order.items || [])
    .map((it, idx) => {
      const qty = it.weight ? `${it.weight} ק״ג` : `${it.qty || 1} יח׳`;
      const cut = it.cut ? ` | ${it.cut}` : '';
      const note = it.note ? ` (${it.note})` : '';
      return `${idx + 1}. ${it.name} — ${qty}${cut}${note}`;
    })
    .join('\n');

  const lines = [
    `🚨 *הזמנה חדשה באטליז רוני!* (#${order.orderId || 'חדש'})`,
    `👤 *לקוח:* ${order.custName || ''} (${order.custPhone || ''})`,
    `📍 *כתובת / איסוף:* ${order.address || ''}`,
    order.slot ? `🕒 *חלון זמן:* ${order.slot}` : '',
    order.notes ? `📝 *הערות:* ${order.notes}` : '',
    '',
    '🥩 *פירוט פריטים לליקוט:*',
    itemsLines || '(ללא פריטים)',
    '',
    `💰 *סה״כ משוער:* ${order.total || 0} ₪ (מסגרת J5 עד ${order.j5MaxLimit || order.total || 0} ₪)`,
    `🔗 *לפתיחת מסך ליקוט:* ${siteUrl || ''}`
  ].filter(Boolean);

  return lines.join('\n');
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const order = body.order || body;
    const siteUrl = body.siteUrl || process.env.SITE_URL || 'https://atlizroni.co.il/likut';
    const message = formatOrderMessage(order, siteUrl);

    const results = [];

    // 1) GREEN-API (מומלץ: חיבור מהיר בסריקת QR מוואטסאפ)
    const idInstance = process.env.GREEN_ID_INSTANCE;
    const apiToken = process.env.GREEN_API_TOKEN;
    const apiUrl = (process.env.GREEN_API_URL || 'https://api.green-api.com').replace(/\/$/, '');

    if (idInstance && apiToken) {
      const rawRecipients = [
        process.env.WHATSAPP_GROUP_ID,
        process.env.MOR_PHONE || body.staffPhones?.mor,
        process.env.RONI_PHONE || body.staffPhones?.roni
      ].filter(Boolean);

      const chatIds = [...new Set(rawRecipients.map(toWhatsAppChatId).filter(Boolean))];
      const endpoint = `${apiUrl}/waInstance${idInstance}/sendMessage/${apiToken}`;

      for (const chatId of chatIds) {
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chatId, message })
        });
        const data = await resp.json().catch(() => ({}));
        results.push({ provider: 'green-api', chatId, ok: resp.ok, data });
      }
    }

    // 2) אופציונלי: Webhook כללי (Make.com / Zapier)
    if (process.env.WHATSAPP_WEBHOOK_URL) {
      const resp = await fetch(process.env.WHATSAPP_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: order.orderId,
          message,
          order,
          recipients: {
            mor: process.env.MOR_PHONE || body.staffPhones?.mor || '',
            roni: process.env.RONI_PHONE || body.staffPhones?.roni || ''
          }
        })
      });
      results.push({ provider: 'webhook', ok: resp.ok, status: resp.status });
    }

    return res.status(200).json({ ok: true, sent: results.length, results });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
