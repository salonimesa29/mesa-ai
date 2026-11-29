// Builds the sample rosters in public/: a clean 12-creator demo, and a broken one that shows validation.
import * as XLSX from "xlsx";
import { DEMO_CREATORS, DEMO_INVITES, DEMO_MANAGER } from "../lib/demo";

const CH = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
const IH = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];

function book(creators: any[][], invites: any[][], sheets = ["Creators", "Invitations"]) {
  const wb = XLSX.utils.book_new();
  if (sheets.includes("Creators")) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([CH, ...creators]), "Creators");
  if (sheets.includes("Invitations")) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([IH, ...invites]), "Invitations");
  return wb;
}

XLSX.writeFile(book(DEMO_CREATORS as any, DEMO_INVITES), "public/glowleaf-demo-roster.xlsx");
XLSX.writeFile(book([["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 10000, 14000]], [["INV-001", "C001", "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", "manager@example.com"]]), "public/glowleaf-roster-template.xlsx");

const broken: any[][] = DEMO_CREATORS.slice(0, 5).map((c) => [...c]);
broken[2][2] = ""; // creator with no email
const brokenInv = DEMO_INVITES.slice(0, 5).map((r) => [...r]);
brokenInv[3][1] = "C099"; // creator not on the list
brokenInv[4][5] = ""; // no manager email
XLSX.writeFile(book(broken, brokenInv), "public/glowleaf-broken-roster.xlsx");
console.log("samples written", DEMO_MANAGER);
