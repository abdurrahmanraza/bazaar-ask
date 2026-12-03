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

  const appUrl = process.env.CORS_ORIGIN || 'http://localhost:3000';

  const cardsHtml = topChanges
    .map((item, idx) => {
      const isPositive = item.pctChange >= 0;
      const prevWidth = Math.max(6, Math.round((item.prevSales / maxSales) * 100));
      const curWidth = Math.max(6, Math.round((item.curSales / maxSales) * 100));
      const badgeColor = isPositive ? '#15803D' : '#DC2626';
      const badgeBg = isPositive ? '#DCFCE7' : '#FEE2E2';
      const curBarColor = isPositive ? '#0D9488' : '#DC2626';
      const arrow = isPositive ? '&#9650;' : '&#9660;';
      const sign = isPositive ? '+' : '';

      return `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E2E8F0;border-radius:12px;background:#FFFFFF;margin-bottom:14px;border-collapse:separate;">
        <tr>
          <td style="padding:18px 20px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td valign="middle" style="padding-bottom:8px;">
                  <span style="display:inline-block;font-size:10px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#0F766E;background:#F0FDFA;border:1px solid #CCFBF1;padding:3px 8px;border-radius:6px;margin-right:6px;">#${idx + 1} &middot; ${item.entityType}</span>
                </td>
                <td align="right" valign="middle" style="padding-bottom:8px;">
                  <span style="display:inline-block;font-size:12px;font-weight:700;color:${badgeColor};background:${badgeBg};padding:4px 10px;border-radius:999px;">${arrow} ${sign}${item.pctChange}%</span>
                </td>
              </tr>
            </table>
            <div style="font-size:17px;font-weight:700;color:#0F172A;margin:0 0 6px 0;line-height:1.3;">${item.name}</div>
            <p style="margin:0 0 14px 0;font-size:13px;line-height:1.55;color:#475569;">${item.oneLineExplanation}</p>

            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F8FAFC;border:1px solid #F1F5F9;border-radius:8px;">
              <tr>
                <td style="padding:12px 14px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:4px;">
                    <tr>
                      <td style="font-size:11px;font-weight:600;color:#64748B;">Prior Week</td>
                      <td align="right" style="font-size:12px;font-weight:600;color:#475569;">${formatInrIndian(item.prevSales)}</td>
                    </tr>
                  </table>
                  <div style="background:#E2E8F0;border-radius:999px;height:8px;width:100%;margin-bottom:10px;overflow:hidden;">
                    <div style="background:#94A3B8;border-radius:999px;height:8px;width:${prevWidth}%;"></div>
                  </div>

                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:4px;">
                    <tr>
                      <td style="font-size:11px;font-weight:600;color:#0F766E;">Current Week</td>
                      <td align="right" style="font-size:12px;font-weight:700;color:#0F172A;">${formatInrIndian(item.curSales)}</td>
                    </tr>
                  </table>
                  <div style="background:#E2E8F0;border-radius:999px;height:8px;width:100%;overflow:hidden;">
                    <div style="background:${curBarColor};border-radius:999px;height:8px;width:${curWidth}%;"></div>
                  </div>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>`;
    })
    .join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>BazaarAsk Weekly Retail Insight</title>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700&display=swap" rel="stylesheet" />
</head>
<body style="margin:0;padding:0;background-color:#F1F5F9;font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F1F5F9;padding:28px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:16px;overflow:hidden;">
          <!-- Header Banner -->
          <tr>
            <td style="background-color:#0F766E;padding:24px 28px;color:#FFFFFF;">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#CCFBF1;margin-bottom:6px;">
                BazaarAsk &middot; Weekly Retail Digest
              </div>
              <h1 style="margin:0 0 6px 0;font-family:'Plus Jakarta Sans','Inter',sans-serif;font-size:22px;font-weight:700;line-height:1.25;color:#FFFFFF;">
                Top 3 Week-on-Week Movers
              </h1>
              <div style="font-size:13px;color:#E2E8F0;">
                Comparing <strong style="color:#FFFFFF;">${curStart} to ${curEnd}</strong> vs ${prevStart} to ${prevEnd}
              </div>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:24px 24px 12px 24px;background-color:#F8FAFC;">
              <p style="margin:0 0 18px 0;font-size:13px;line-height:1.5;color:#475569;">
                Here are the 3 largest sales shifts across all <strong style="color:#0F172A;">12 BazaarPlus stores</strong> and <strong style="color:#0F172A;">5 product categories</strong> this week:
              </p>
              ${cardsHtml}

              <!-- CTA -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px;margin-bottom:8px;">
                <tr>
                  <td align="center" style="padding:8px 0 4px 0;">
                    <a href="${appUrl}/dashboard" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#0F766E;color:#FFFFFF;text-decoration:none;font-size:13px;font-weight:600;padding:11px 22px;border-radius:10px;">
                      Open Pinned Dashboard &rarr;
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:16px 24px;background-color:#FFFFFF;border-top:1px solid #E2E8F0;text-align:center;">
              <p style="margin:0;font-size:11px;line-height:1.5;color:#64748B;">
                Sent automatically every Monday at 08:00 AM &middot; Verified from BazaarPlus PostgreSQL (Test Mode)
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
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
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.EMAIL_FROM || user || 'insights@bazaarplus.local';
  const to = toAddress || process.env.EMAIL_TO || 'manager@bazaarplus.local';

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    ...(user && pass ? { auth: { user, pass } } : {}),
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
