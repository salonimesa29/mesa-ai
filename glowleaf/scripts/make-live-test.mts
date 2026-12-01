// One-creator roster pointed at the owner's own inbox, for a real end-to-end email test.
import * as XLSX from "xlsx";
import { writeFileSync } from "node:fs";
const me = process.argv[2];
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["creator_id", "name", "email", "niche", "standard_fee", "max_fee"], ["C001", "Saloni Test", me.replace("@", "+creator@"), "Skincare", 10000, 14000]]), "Creators");
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"], ["INV-001", "C001", "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", me]]), "Invitations");
writeFileSync(process.argv[3], XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
console.log("written", process.argv[3]);
