import assert from "node:assert/strict";
import { noticeTextSuggestions, summarizeNoticeFile } from "./official-notice-file";

assert.deepEqual(noticeTextSuggestions([
  "Barkod: TEST-123", "Konu: TEST konu", "Gönderen: TEST kurum",
  "Teslim tarihi: 23.11.2026", "Kanuni tebliğ tarihi: 2026-11-22", "Son başvuru tarihi: 30.11.2026",
].join("\r\n")), {
  reference: "TEST-123", title: "TEST konu", institution: "TEST kurum",
  deliveredOn: "2026-11-23", servedOn: "2026-11-22", deadlineCandidateOn: "2026-11-30",
});
assert.equal(noticeTextSuggestions("Tarih: 2026-11-23").servedOn, undefined);
assert.equal(noticeTextSuggestions("Kanuni tebliğ tarihi: 31.02.2026").servedOn, undefined);
assert.equal(noticeTextSuggestions("Teslim tarihi: 2026-11-23\nTeslim tarihi: 2026-11-22").deliveredOn, undefined);
assert.equal(noticeTextSuggestions("Teslim tarihi: 2026-11-23").servedOn, undefined);
assert.equal(noticeTextSuggestions("Kanuni tebliğ tarihi: 2026-11-23").deadlineCandidateOn, undefined);

const text = await summarizeNoticeFile(new File(["Konu: TEST"], "sample.txt"));
assert.match(text.sha256, /^[a-f0-9]{64}$/);
assert.equal(text.suggestions.title, "TEST");
const pdf = await summarizeNoticeFile(new File(["%PDF-1.4\nKonu: TEST"], "sample.pdf"));
assert.deepEqual(pdf.suggestions, {});
await assert.rejects(summarizeNoticeFile(new File(["not-pdf"], "sample.pdf")));
await assert.rejects(summarizeNoticeFile(new File(["TEST"], "sample.html")));
