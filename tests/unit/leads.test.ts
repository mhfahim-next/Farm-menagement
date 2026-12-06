import { strict as assert } from "node:assert";
import { test } from "node:test";
import { leadStatusFrom, leadsFromSheet, telHref } from "../../src/lib/leads.ts";

const head = ["name", "farm_type", "district", "division", "phone", "whatsapp_url", "website", "lat", "lng", "maps_url", "status", "source"];

test("leads: a spreadsheet becomes clean rows", () => {
  const { rows, skipped, missing } = leadsFromSheet([
    head,
    ["FAJA EGG FARM", "Poultry / Layer", "Barguna", "Barishal", "01711-061095", "https://wa.me/8801711061095", "", "21.95", "90.27", "https://maps.example/x", "Not contacted", "google_maps_2026_12"],
    ["  ", "", "", "", "", "", "", "", "", "", "", ""],
    ["", "Duck", "x", "", "", "", "", "", "", "", "", ""],
    ["Odd farm", "Fish pond", "Dhaka", "dhaka", "", "javascript:alert(1)", "ftp://x", "500", "abc", "http://insecure", "Called - no answer", ""],
  ]);
  assert.deepEqual(missing, []);
  assert.equal(skipped, 1, "a row with cells but no name is counted, a blank row is not");
  assert.equal(rows.length, 2);
  assert.deepEqual(
    { ...rows[0] },
    {
      name: "FAJA EGG FARM", farm_type: "Poultry / Layer", district: "Barguna", division: "Barishal", phone: "01711-061095",
      operator: null, whatsapp_url: "https://wa.me/8801711061095", email: null, website: null, address: null, google_category: null,
      country: null, lat: 21.95, lng: 90.27, maps_url: "https://maps.example/x", status: "not_contacted", notes: null, source: "google_maps_2026_12",
    },
  );
  const odd = rows[1];
  assert.equal(odd.farm_type, "Other farm");
  assert.equal(odd.division, "Dhaka");
  assert.equal(odd.whatsapp_url, null);
  assert.equal(odd.website, null);
  assert.equal(odd.maps_url, null);
  assert.equal(odd.lat, null);
  assert.equal(odd.lng, null);
  assert.equal(odd.status, "no_answer");
});

test("leads: a file without a name column is refused", () => {
  assert.deepEqual(leadsFromSheet([["farm", "phone"], ["x", "1"]]).missing, ["name"]);
});

test("leads: status words and keys", () => {
  assert.equal(leadStatusFrom("Follow up"), "follow_up");
  assert.equal(leadStatusFrom("do_not_contact"), "do_not_contact");
  assert.equal(leadStatusFrom("Do not contact"), "do_not_contact");
  assert.equal(leadStatusFrom("Customer"), "customer");
  assert.equal(leadStatusFrom("whatever"), "not_contacted");
  assert.equal(leadStatusFrom(undefined), "not_contacted");
});

test("leads: phone numbers become tel: links", () => {
  assert.equal(telHref("01711-061095"), "tel:+8801711061095");
  assert.equal(telHref("+880 1711 061095"), "tel:+8801711061095");
  assert.equal(telHref("8801711061095"), "tel:+8801711061095");
  assert.equal(telHref("02-9876543"), "tel:029876543");
  assert.equal(telHref("+1 415-555-0100"), "tel:+14155550100");
  assert.equal(telHref(""), null);
  assert.equal(telHref("call me"), null);
});
