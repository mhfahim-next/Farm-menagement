import { NextResponse, type NextRequest } from "next/server";
import { requireFarm, STAFF } from "@/lib/auth";
import { attachment, toCsv, type Cell } from "@/lib/csv";
import { getI18n } from "@/lib/i18n/server";
import { getPlanContext } from "@/lib/plans";
import { mayRead } from "@/lib/summary-reports";
import { KINDS, reportTable, type Kind } from "@/lib/report-data";

export async function GET(request: NextRequest) {
  const ctx = await requireFarm();
  if (!STAFF.includes(ctx.role)) return new NextResponse("Forbidden", { status: 403 });

  // The plan check is here, not just in the UI: Free farms can't export.
  const { plan } = await getPlanContext();
  const { t } = await getI18n();
  if (!plan?.can_export) return new NextResponse(t("reports.err.locked"), { status: 403 });

  const params = request.nextUrl.searchParams;
  const kind = params.get("kind") as Kind;
  if (KINDS.includes(kind) && !mayRead(kind, ctx.role)) return new NextResponse("Forbidden", { status: 403 });
  if (!KINDS.includes(kind)) return new NextResponse("Unknown report", { status: 400 });

  const report = await reportTable(ctx, kind, params);
  // A sheet has one heading line, so "Milk sold" goes in front of its "Morning"; the summary follows the table.
  const header = report.header.map((h, i) => (report.bands?.[i] ? `${report.bands[i]}: ${h}` : h));
  const footer: Cell[][] = report.footer ? [[], [report.footer.title], ...report.footer.items.map(([label, , value]) => [label, value])] : [];
  // The day sheet: its total, then the figures and the milk stock, each number in a cell of its own.
  const { day } = report;
  if (day) {
    footer.push(
      [t("period.total"), "", ...[2, 3, 4].map((i) => report.totals.get(i) ?? 0)],
      [],
      ...day.figures.map(({ figure: [label, , value] }): Cell[] => [label, value]),
      ...(day.stock ? [[], [day.stock.title], day.stock.cells.map(([label]) => label), day.stock.cells.map(([, , value]) => value)] : []),
    );
  }
  return new NextResponse(toCsv(header, [...report.rows, ...footer]), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": attachment(`${report.fileName}.csv`),
      "Cache-Control": "no-store",
    },
  });
}
