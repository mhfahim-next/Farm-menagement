import { recentProducts } from "@/lib/recent-products";

test("newest first, one of each name, only the chosen kind", () => {
  const rows = [
    { record_type: "vaccination", record_date: "2026-01-01", product: "FMD" },
    { record_type: "vaccination", record_date: "2026-03-01", product: "LSD" },
    { record_type: "vaccination", record_date: "2026-02-01", product: "fmd " },
    { record_type: "deworming", record_date: "2026-04-01", product: "Albendazole" },
    { record_type: "vaccination", record_date: "2026-04-02", product: "" },
  ];
  expect(recentProducts(rows, "vaccination")).toEqual(["LSD", "fmd"]);
  expect(recentProducts(rows, "deworming")).toEqual(["Albendazole"]);
  expect(recentProducts(rows, "vaccination", 1)).toEqual(["LSD"]);
});
