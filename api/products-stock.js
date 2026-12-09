// Vercel Serverless Route: /api/products-stock.js
// Real-time stock & store online status sync between KDS (/likut) and Storefront (index.html)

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

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, PATCH, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();

  const sb = getSupabaseConfig();

  if (req.method === "GET") {
    if (!sb) {
      return res.status(200).json({ ok: true, mode: "local_demo", outOfStock: {}, storeOnline: true });
    }
    try {
      const [oosProducts, settings] = await Promise.all([
        sbFetch(sb, "products?in_stock=eq.false&select=id"),
        sbFetch(sb, "store_settings?id=eq.1&select=is_online")
      ]);
      const outOfStock = {};
      (oosProducts || []).forEach((p) => { outOfStock[p.id] = true; });
      const storeOnline = settings?.[0]?.is_online !== false;
      return res.status(200).json({ ok: true, mode: "live", outOfStock, storeOnline });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  }

  if (req.method === "PATCH") {
    const { productId, name, category, pricePerKg, inStock, restoreAll, storeOnline } = req.body || {};
    if (!sb) {
      return res.status(200).json({ ok: true, mode: "local_demo" });
    }
    try {
      if (typeof storeOnline === "boolean") {
        await sbFetch(sb, "store_settings?id=eq.1", {
          method: "PATCH",
          body: JSON.stringify({ is_online: storeOnline, updated_at: new Date().toISOString() })
        });
      }
      if (restoreAll) {
        await sbFetch(sb, "products?in_stock=eq.false", {
          method: "PATCH",
          body: JSON.stringify({ in_stock: true, updated_at: new Date().toISOString() })
        });
      } else if (productId && typeof inStock === "boolean") {
        await sbFetch(sb, "products", {
          method: "POST",
          prefer: "resolution=merge-duplicates,return=representation",
          body: JSON.stringify({
            id: productId,
            name: name || productId,
            category: category || "כללי",
            price_per_kg: Number(pricePerKg || 0),
            in_stock: inStock,
            updated_at: new Date().toISOString()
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
