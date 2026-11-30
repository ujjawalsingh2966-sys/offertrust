import { describe, expect, it } from "vitest";
import { authorize } from "../../src/server/http/current-user";

const user = (role: "CANDIDATE" | "HR") =>
  ({
    id: "u",
    role,
    fullName: "A",
    email: "a@b.co",
    institutionId: null,
    status: "ACTIVE",
  }) as const;

describe("authorize", () => {
  it("sends anonymous visitors to login", () => {
    expect(authorize(null, ["HR"])).toBe("login");
  });
  it("forbids other roles and allows listed ones", () => {
    expect(authorize(user("CANDIDATE"), ["HR"])).toBe("forbidden");
    expect(authorize(user("HR"), ["HR", "CANDIDATE"])).toBe("ok");
  });
});
