import { expect, test } from "vitest";
import { photoSources } from "@/lib/propertyMedia";

const id = "0d7066a4-0383-4f45-a851-ff8c93d813b4";
const path = "/api/public/images/" + id;
const cdn = "https://media.example.org";

test("public cards request a thumbnail and keep a same-origin fallback", () => {
  expect(photoSources(path, false, cdn + "/")).toEqual({
    local: path + "?size=card", preferred: cdn + path + "?size=card",
  });
  expect(photoSources(path, true, cdn).preferred).toBe(cdn + path);
  expect(photoSources(path, false, "").preferred).toBe(path + "?size=card");
  expect(photoSources(path, true, "http://example.org").preferred).toBe(path);
});

test("private attachments and unrecognized links never use the public cache", () => {
  for (const src of ["/api/files/" + id, "/api/complaints/photos/" + id,
    "/api/student/admission/photo", path + "?token=x", path + "/..", "https://example.org/" + id]) {
    expect(photoSources(src, false, cdn)).toEqual({ local: src, preferred: src });
  }
});
