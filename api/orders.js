// Vercel Serverless Route: /api/orders.js
// Unified Orders API connecting Atliz Roni Storefront (index.html) <-> KDS (/likut) via Supabase

function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || "";
  return url && key ? { url, key } : null;
}

async function sbFetch(cfg, path, options = {}) {
  const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${cfg.key}`,
      "Content-Type": "application/json",
      Prefer: options.prefer || "return=representation",
      ...(options.headers || {})
    }
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) throw new Error(typeof data === "string" ? data : JSON.stringify(data));
  return data;
}

function calcJ5MaxAmount(items = [], delivery = 0, discount = 0) {
  const rawSubtotal = items.reduce((s, i) => {
    const qty = Number(i.qty || 1);
    const unitTotal = i.unitTotal != null
      ? Number(i.unitTotal)
      : Number(i.pricePerKg || i.price || 0) * Number(i.orderedKg || i.weight || 1);
    return s + unitTotal * qty;
  }, 0);
  const ratio = rawSubtotal > 0 ? Math.max(0, (rawSubtotal - Number(discount || 0)) / rawSubtotal) : 1;
  const maxItems = items.reduce((s, i) => {
    const qty = Number(i.qty || 1);
    const unitTotal = i.unitTotal != null
      ? Number(i.unitTotal)
      : Number(i.pricePerKg || i.price || 0) * Number(i.orderedKg || i.weight || 1);
    const isWeighed = (i.unit || "kg") === "kg";
    return s + unitTotal * qty * ratio * (isWeighed ? 1.2 : 1.0);
  }, 0);
  return Number((maxItems + Number(delivery || 0)).toFixed(2));
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();

  const sb = getSupabaseConfig();

  // GET: fetch orders + items + invoices for KDS
  if (req.method === "GET") {
    if (!sb) {
      return res.status(200).json({ ok: true, mode: "local_demo", orders: [] });
    }
    try {
      const orders = await sbFetch(
        sb,
        "orders?select=*,order_items(*),invoices(*)&order=created_at.desc&limit=50"
      );
      return res.status(200).json({ ok: true, mode: "live", orders });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  }

  // POST: create new order from storefront checkout
  if (req.method === "POST") {
    const order = req.body?.order || req.body;
    if (!order || !Array.isArray(order.items) || order.items.length === 0) {
      return res.status(400).json({ ok: false, error: "Invalid order payload" });
    }

    const j5MaxAmount = Number(order.j5MaxLimit || calcJ5MaxAmount(order.items, order.delivery, order.discount));
    const orderNumber = order.orderId || `AR-${Math.floor(100000 + Math.random() * 900000)}`;

    if (!sb) {
      return res.status(200).json({
        ok: true,
        mode: "local_demo",
        orderNumber,
        j5MaxAmount,
        message: "Order accepted in local demo mode (set SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY for cloud DB sync)"
      });
    }

    try {
      const [inserted] = await sbFetch(sb, "orders", {
        method: "POST",
        body: JSON.stringify({
          order_number: orderNumber,
          customer_name: order.custName || "לקוח אתר",
          customer_phone: order.custPhone || "",
          customer_email: order.custEmail || null,
          delivery_type: order.deliveryMode === "pickup" ? "pickup" : "delivery",
          delivery_window: order.slot || (order.deliveryMode === "pickup" ? "איסוף עצמי" : "חלוקה 14:00–17:00"),
          address: order.address || "איסוף עצמי — כצנלסון 139, גבעתיים",
          notes: order.notes || "",
          status: "new",
          payment_provider: order.paymentProvider || process.env.PAYMENT_PROVIDER || "grow",
          payment_method: order.methodText || "אשראי • J5",
          j5_auth_code: order.authCode || `J5-${Math.floor(10000 + Math.random() * 90000)}`,
          j5_max_amount: j5MaxAmount,
          delivery_fee: Number(order.delivery || 0),
          discount_amount: Number(order.discount || 0),
          three_ds_verified: true
        })
      });

      const itemsPayload = order.items.map((item) => {
        const unit = item.unit === "kg" ? "kg" : "unit";
        const orderedKg = unit === "kg" ? Number(item.weight || 0.5) * Number(item.qty || 1) : Number(item.qty || 1);
        const pricePerKg = unit === "kg"
          ? Number(Number(item.unitPrice || item.price || item.pricePerKg || (item.unitTotal && item.weight ? (Number(item.unitTotal) / Number(item.weight)) : 0)).toFixed(2))
          : Number(Number(item.unitTotal || item.unitPrice || item.price || 0).toFixed(2));
        const cutParts = [unit === "unit" ? (item.packLabel || "מארז / יחידה") : item.cut, item.vacuum ? "ואקום" : ""].filter(Boolean);
        return {
          order_id: inserted.id,
          product_id: item.productId || item.id || null,
          name: item.name,
          unit,
          cut_badge: cutParts.join(" • ") || (unit === "kg" ? "שקילה בקצבייה" : "יחידה"),
          price_per_kg: pricePerKg,
          ordered_kg: Number(orderedKg.toFixed(3)),
          actual_kg: Number(orderedKg.toFixed(3)),
          weighed: false,
          out_of_stock: false
        };
      });

      await sbFetch(sb, "order_items", {
        method: "POST",
        body: JSON.stringify(itemsPayload)
      });

      // Send urgent lock-screen push notification via ntfy.sh JSON API (supports UTF-8 Hebrew cleanly!)
      try {
        const ntfyTopic = process.env.NTFY_TOPIC || "atliz-roni-orders-1970";
        const shortNum = String(orderNumber).replace("AR-", "").slice(-4);
        const itemSummary = order.items.slice(0, 3).map((i) => i.name).join(" • ");
        await fetch("https://ntfy.sh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            topic: ntfyTopic,
            title: `הזמנה חדשה #${shortNum} — אטליז רוני`,
            message: `${order.custName || "לקוח"} • ${order.items.length} פריטים • ${order.slot || (order.deliveryMode === "pickup" ? "איסוף עצמי" : "משלוח")}
${itemSummary}`,
            priority: 5,
            tags: ["rotating_light", "cut_of_meat"],
            click: "https://atlizroni.co.il/likut"
          })
        });
      } catch (pushErr) {
        console.warn("ntfy push warning:", pushErr?.message || pushErr);
      }

      return res.status(200).json({ ok: true, mode: "live", orderId: inserted.id, orderNumber, j5MaxAmount });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  }

  // PATCH: update order status or item weights from KDS
  if (req.method === "PATCH") {
    const { orderId, status, itemUpdate } = req.body || {};
    if (!sb) {
      return res.status(200).json({ ok: true, mode: "local_demo" });
    }
    try {
      if (orderId && status) {
        await sbFetch(sb, `orders?id=eq.${encodeURIComponent(orderId)}`, {
          method: "PATCH",
          body: JSON.stringify({ status, updated_at: new Date().toISOString() })
        });
      }
      if (itemUpdate && itemUpdate.id) {
        await sbFetch(sb, `order_items?id=eq.${encodeURIComponent(itemUpdate.id)}`, {
          method: "PATCH",
          body: JSON.stringify({
            actual_kg: itemUpdate.actualKg,
            weighed: itemUpdate.weighed,
            out_of_stock: itemUpdate.outOfStock
          })
        });
      }
      return res.status(200).json({ ok: true, mode: "live" });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  }

  return res.status(405).json({ ok: false, error: "Method Not Allowed" });
}
