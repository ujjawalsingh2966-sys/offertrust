// Writes demo letters to fixtures/: npx tsx scripts/make-samples.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { generateOfficialLetter, type LetterInput } from "../src/server/integrations/letter-pdf";

const genuine: LetterInput = {
  offerCode: "OT-2025-7K3M-Q9XA",
  organizationName: "Acme Technologies Private Limited",
  organizationDomain: "acme.example",
  hrName: "Rita Menon",
  hrEmail: "rita.menon@acme.example",
  candidateName: "Priya Sharma",
  candidateEmail: "priya.sharma@example.com",
  roleTitle: "Software Engineer",
  ctcTotal: 1250000,
  ctcFixed: 900000,
  ctcVariable: 350000,
  joiningDate: "2025-07-01",
  validUntil: "2025-06-20",
  workLocation: "Bengaluru",
  issueDate: "2025-06-02",
  verifyUrl: "https://offertrust.example/verify/OT-2025-7K3M-Q9XA",
};

const samples: Record<string, LetterInput> = {
  genuine,
  // Same code, higher amounts: bytes differ from the issued letter.
  tampered: { ...genuine, ctcTotal: 2250000, ctcFixed: 1500000, ctcVariable: 750000 },
  scam: {
    ...genuine,
    offerCode: "OT-2025-0000-0000",
    organizationName: "Global Hiring Solutions",
    organizationDomain: "gmail.com",
    hrEmail: "global.hiring.hr@gmail.com",
    roleTitle: "Data Entry Executive",
    ctcTotal: 4800000,
    ctcFixed: 4800000,
    ctcVariable: 0,
    verifyUrl: "https://example.invalid/none",
    notice:
      "To confirm your seat, pay a refundable security deposit of Rs. 15,000 within 24 hours. Offer cancelled otherwise.",
  },
};

mkdirSync("fixtures", { recursive: true });
for (const [name, input] of Object.entries(samples)) {
  writeFileSync(`fixtures/${name}.pdf`, await generateOfficialLetter(input));
}
