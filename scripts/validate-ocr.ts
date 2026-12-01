// Reproducible local image-only PDF check; no live data, secrets or database.
import { createCanvas } from "@napi-rs/canvas";
import { PDFDocument } from "pdf-lib";
import { ocrPdfBytes } from "../src/server/integrations/ocr";
import { extractPdfText } from "../src/server/integrations/pdf-text";
const canvas = createCanvas(1200, 800);
const context = canvas.getContext("2d");
context.fillStyle = "white";
context.fillRect(0, 0, 1200, 800);
context.fillStyle = "black";
context.font = "36px sans-serif";
[
  "FICTIONAL TEST LETTER",
  "Company: Sample Labs",
  "Role: Engineer",
  "Annual CTC: INR 1200000",
].forEach((line, i) => context.fillText(line, 60, 100 + i * 90));
const pdf = await PDFDocument.create();
const image = await pdf.embedPng(canvas.toBuffer("image/png"));
pdf.addPage([600, 400]).drawImage(image, { x: 0, y: 0, width: 600, height: 400 });
const bytes = await pdf.save();
if ((await extractPdfText(bytes)).trim()) throw new Error("Fixture must be image-only");
const start = Date.now();
const text = await ocrPdfBytes(bytes);
const passed = /Sample Labs/i.test(text) && /1200000/.test(text);
console.log(
  JSON.stringify({
    fixture: "generated fictional image-only PDF",
    ocrPassed: passed,
    elapsedMs: Date.now() - start,
    textLength: text.length,
  }),
);
if (!passed) process.exitCode = 1;
