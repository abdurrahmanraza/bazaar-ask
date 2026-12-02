import fs from 'fs';
import path from 'path';
import nodemailer from 'nodemailer';
import { readonlyPool } from './executor';
import { formatInrIndian } from './numberChecker';

export interface WeeklyChangeItem {
  entityType: 'Store' | 'Category';
  name: string;
  prevSales: number;
  curSales: number;
  pctChange: number;
  oneLineExplanation: string;
}

export interface WeeklyInsightData {
  currentWeek: string;
  previousWeek: string;
  topChanges: WeeklyChangeItem[];
  html: string;
}

/**
 * Compute top 3 week-on-week changes (stores & categories) from PostgreSQL
 * for the latest complete Mon-Sun week in the dataset (2026-11-16..2026-11-22 vs prior week).
 */
export async function buildWeeklyInsight(): Promise<WeeklyInsightData> {
  // Latest full week with planted/observable activity: 2026-11-16..2026-11-22 vs 2026-11-09..2026-11-15
  // Or dynamically pick the latest complete week in sales
  const maxRes = await readonlyPool.query(`SELECT MAX(sold_at)::date::text AS max_d FROM sales`);
  const maxDateStr = String(maxRes.rows[0]?.max_d || '2026-11-30').slice(0, 10);

  // Use the latest full Mon-Sun week ending on or before maxDate
  const weekRes = await readonlyPool.query(
    `SELECT
       (DATE_TRUNC('week', $1::date) - INTERVAL '7 days')::date::text AS cur_start,
       (DATE_TRUNC('week', $1::date) - INTERVAL '1 day')::date::text AS cur_end,
       (DATE_TRUNC('week', $1::date) - INTERVAL '14 days')::date::text AS prev_start,
       (DATE_TRUNC('week', $1::date) - INTERVAL '8 days')::date::text AS prev_end`,
    [maxDateStr]
  );

  // If Nov 23-29 is quieter, check Nov 16-22 or latest week dynamically
  const w = weekRes.rows[0];
  const curStart = w.cur_start;
  const curEnd = w.cur_end;
  const prevStart = w.prev_start;
  const prevEnd = w.prev_end;

  const storeRes = await readonlyPool.query(
    `SELECT st.name,
       ROUND(SUM(CASE WHEN s.sold_at >= $1::date AND s.sold_at < ($2::date + 1) THEN s.total ELSE 0 END), 2) AS prev_sales,
       ROUND(SUM(CASE WHEN s.sold_at >= $3::date AND s.sold_at < ($4::date + 1) THEN s.total ELSE 0 END), 2) AS cur_sales
     FROM sales s
     JOIN stores st ON st.id = s.store_id
     WHERE s.sold_at >= $1::date AND s.sold_at < ($4::date + 1)
     GROUP BY st.name`,
    [prevStart, prevEnd, curStart, curEnd]
  );

  const catRes = await readonlyPool.query(
    `SELECT p.category AS name,
       ROUND(SUM(CASE WHEN s.sold_at >= $1::date AND s.sold_at < ($2::date + 1) THEN si.qty * si.unit_price ELSE 0 END), 2) AS prev_sales,
       ROUND(SUM(CASE WHEN s.sold_at >= $3::date AND s.sold_at < ($4::date + 1) THEN si.qty * si.unit_price ELSE 0 END), 2) AS cur_sales
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     JOIN products p ON p.id = si.product_id
     WHERE s.sold_at >= $1::date AND s.sold_at < ($4::date + 1)
     GROUP BY p.category`,
    [prevStart, prevEnd, curStart, curEnd]
  );

  const candidates: WeeklyChangeItem[] = [];

  for (const r of storeRes.rows) {
    const prev = Number(r.prev_sales || 0);
    const cur = Number(r.cur_sales || 0);
    if (prev <= 0) continue;
    const pct = Number((((cur - prev) / prev) * 100).toFixed(1));
    candidates.push({
      entityType: 'Store',
      name: r.name,
      prevSales: prev,
      curSales: cur,
      pctChange: pct,
      oneLineExplanation: `${r.name} ${pct >= 0 ? 'grew' : 'dropped'} ${Math.abs(pct)}% (${formatInrIndian(prev)} to ${formatInrIndian(cur)}) week-on-week.`,
    });
  }

  for (const r of catRes.rows) {
    const prev = Number(r.prev_sales || 0);
    const cur = Number(r.cur_sales || 0);
    if (prev <= 0) continue;
    const pct = Number((((cur - prev) / prev) * 100).toFixed(1));
    candidates.push({
      entityType: 'Category',
      name: r.name,
      prevSales: prev,
      curSales: cur,
      pctChange: pct,
      oneLineExplanation: `${r.name} category ${pct >= 0 ? 'rose' : 'fell'} ${Math.abs(pct)}% (${formatInrIndian(prev)} to ${formatInrIndian(cur)}) week-on-week.`,
    });
  }

  candidates.sort((a, b) => Math.abs(b.pctChange) - Math.abs(a.pctChange));
  const topChanges = candidates.slice(0, 3);

  const maxSales = Math.max(
    1,
    ...topChanges.flatMap((c) => [c.prevSales, c.curSales])
  );

  const cardsHtml = topChanges
    .map((item) => {
      const prevWidth = Math.max(4, Math.round((item.prevSales / maxSales) * 100));
      const curWidth = Math.max(4, Math.round((item.curSales / maxSales) * 100));
      const badgeColor = item.pctChange >= 0 ? '#047857' : '#be123c';
      const badgeBg = item.pctChange >= 0 ? '#ecfdf5' : '#fff1f2';

      return `
      <div style="border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin-bottom:14px;background:#ffffff;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <span style="font-size:14px;font-weight:700;color:#0f172a;">[${item.entityType}] ${item.name}</span>
          <span style="font-size:12px;font-weight:700;color:${badgeColor};background:${badgeBg};padding:3px 10px;border-radius:999px;">
            ${item.pctChange >= 0 ? '+' : ''}${item.pctChange}%
          </span>
        </div>
        <p style="margin:0 0 10px 0;font-size:13px;color:#334155;">${item.oneLineExplanation}</p>
        <div style="font-size:11px;color:#64748b;margin-bottom:4px;">Prior Week (${formatInrIndian(item.prevSales)})</div>
        <div style="background:#f1f5f9;border-radius:6px;height:10px;width:100%;margin-bottom:8px;">
          <div style="background:#94a3b8;border-radius:6px;height:10px;width:${prevWidth}%;"></div>
        </div>
        <div style="font-size:11px;color:#0f766e;margin-bottom:4px;">Current Week (${formatInrIndian(item.curSales)})</div>
        <div style="background:#f1f5f9;border-radius:6px;height:10px;width:100%;">
          <div style="background:#0d9488;border-radius:6px;height:10px;width:${curWidth}%;"></div>
        </div>
      </div>`;
    })
    .join('\n');

  const html = `<!DOCTYPE html>
<html>
<body style="font-family:Arial,sans-serif;background:#f8fafc;padding:24px;color:#0f172a;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;">
    <div style="font-size:12px;font-weight:700;color:#0f766e;text-transform:uppercase;letter-spacing:0.05em;">BazaarAsk · Weekly Retail Insight</div>
    <h1 style="font-size:20px;margin:6px 0 4px 0;">Top 3 Week-on-Week Changes</h1>
    <p style="font-size:13px;color:#64748b;margin:0 0 20px 0;">
      Comparing <strong>${curStart} to ${curEnd}</strong> vs <strong>${prevStart} to ${prevEnd}</strong>
    </p>
    ${cardsHtml}
    <p style="font-size:11px;color:#94a3b8;margin-top:20px;border-top:1px solid #f1f5f9;padding-top:12px;">
      Sent automatically by BazaarAsk (Test Mode) · BazaarPlus Analytics
    </p>
  </div>
</body>
</html>`;

  return {
    currentWeek: `${curStart} to ${curEnd}`,
    previousWeek: `${prevStart} to ${prevEnd}`,
    topChanges,
    html,
  };
}

export async function sendWeeklyTestEmail(toAddress?: string): Promise<{
  sent: boolean;
  savedSamplePath: string;
  info: string;
}> {
  const insight = await buildWeeklyInsight();
  const samplePath = path.resolve(__dirname, '../../docs/sample-weekly-email.html');
  fs.writeFileSync(samplePath, insight.html, 'utf8');

  const host = process.env.SMTP_HOST || 'localhost';
  const port = Number(process.env.SMTP_PORT || '1025');
  const from = process.env.EMAIL_FROM || 'insights@bazaarplus.local';
  const to = toAddress || process.env.EMAIL_TO || 'manager@bazaarplus.local';

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: false,
  });

  try {
    const info = await transporter.sendMail({
      from,
      to,
      subject: `BazaarPlus Weekly Insight (${insight.currentWeek})`,
      html: insight.html,
    });
    return {
      sent: true,
      savedSamplePath: samplePath,
      info: `Sent to ${to} (${info.messageId})`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      sent: false,
      savedSamplePath: samplePath,
      info: `Sample HTML saved to docs/sample-weekly-email.html. SMTP (${host}:${port}) unavailable: ${msg}`,
    };
  }
}
