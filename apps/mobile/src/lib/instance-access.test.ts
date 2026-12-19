import { describe, expect, test } from "bun:test";
import { PUBLIC_DEMO_INSTANCE_URL } from "@edgeever/shared/mobile-native";
import {
  buildInstanceResourceHeaders,
  getInstanceAccessHeaders,
  INVALID_INSTANCE_SHARE_CODE_MESSAGE,
  parseInstanceShareLink,
  resolveInstanceAccess,
} from "./instance-access.ts";

const shareLink = "https://notes.app.workbuddy.host/?sharecode=ABC123xyz";

describe("parseInstanceShareLink", () => {
  test("reads the origin and the share code of a pasted share link", () => {
    expect(parseInstanceShareLink(shareLink)).toEqual({ baseUrl: "https://notes.app.workbuddy.host", shareCode: "ABC123xyz" });
    expect(parseInstanceShareLink(" notes.app.workbuddy.host/?sharecode=ABC123xyz ")).toEqual(
      { baseUrl: "https://notes.app.workbuddy.host", shareCode: "ABC123xyz" },
    );
    expect(parseInstanceShareLink("http://127.0.0.1:3000/?sharecode=abc&x=1#top")).toEqual(
      { baseUrl: "http://127.0.0.1:3000", shareCode: "abc" },
    );
    expect(parseInstanceShareLink("https://notes.example.com/notes/memo_1?sharecode=abc")).toEqual(
      { baseUrl: "https://notes.example.com", shareCode: "abc" },
    );
    expect(parseInstanceShareLink("https://notes.example.com/?sharecode=a%26b")).toEqual(
      { baseUrl: "https://notes.example.com", shareCode: "a&b" },
    );
  });

  test("ignores addresses without a share code", () => {
    expect(parseInstanceShareLink("")).toBeNull();
    expect(parseInstanceShareLink("notes.example.com")).toBeNull();
    expect(parseInstanceShareLink("https://notes.example.com/notes/memo_1?x=1")).toBeNull();
    expect(parseInstanceShareLink("https://notes.example.com/?sharecode=")).toBeNull();
  });
});

describe("resolveInstanceAccess", () => {
  test("keeps ordinary instances on the stock request path", () => {
    expect(resolveInstanceAccess(" notes.example.com/// ")).toEqual({ baseUrl: "https://notes.example.com", shareCode: "" });
    expect(resolveInstanceAccess("http://127.0.0.1:8787/", "")).toEqual({ baseUrl: "http://127.0.0.1:8787", shareCode: "" });
    expect(resolveInstanceAccess("demo")).toEqual({ baseUrl: PUBLIC_DEMO_INSTANCE_URL, shareCode: "" });
    expect(resolveInstanceAccess("")).toEqual({ baseUrl: "", shareCode: "" });
    // A stray query or fragment would otherwise be joined into every API path.
    expect(resolveInstanceAccess("https://notes.example.com/?utm=1#top")).toEqual(
      { baseUrl: "https://notes.example.com", shareCode: "" },
    );
  });

  test("takes the share code from the field or from a pasted share link", () => {
    expect(resolveInstanceAccess("https://notes.example.com", " ABC123 ")).toEqual(
      { baseUrl: "https://notes.example.com", shareCode: "ABC123" },
    );
    expect(resolveInstanceAccess(shareLink, undefined)).toEqual(
      { baseUrl: "https://notes.app.workbuddy.host", shareCode: "ABC123xyz" },
    );
    expect(resolveInstanceAccess(shareLink, "typed-code")).toEqual(
      { baseUrl: "https://notes.app.workbuddy.host", shareCode: "ABC123xyz" },
    );
  });

  test("refuses share codes that cannot go into a request header", () => {
    for (const shareCode of ["AB C", "AB\r\nCookie: a=b", "分享码", "\u007f"]) {
      expect(() => resolveInstanceAccess("https://notes.example.com", shareCode)).toThrow(INVALID_INSTANCE_SHARE_CODE_MESSAGE);
    }
  });
});

describe("instance headers", () => {
  test("adds nothing without a share code", () => {
    expect(getInstanceAccessHeaders({ token: "token" })).toBeUndefined();
    expect(getInstanceAccessHeaders({ shareCode: "  ", token: "token" })).toBeUndefined();
    expect(buildInstanceResourceHeaders({ token: "token" })).toEqual({ Authorization: "Bearer token" });
    expect(buildInstanceResourceHeaders({})).toBeUndefined();
  });

  test("sends the share code and the session cookie to a share-gated instance", () => {
    expect(getInstanceAccessHeaders({ shareCode: "ABC123" })).toEqual({ "X-Share-Code": "ABC123" });
    expect(getInstanceAccessHeaders({ shareCode: "ABC123", token: "token" })).toEqual({
      "X-Share-Code": "ABC123",
      Cookie: "edgeever_session=token",
    });
    expect(buildInstanceResourceHeaders({ shareCode: "ABC123", token: "token" })).toEqual({
      Authorization: "Bearer token",
      "X-Share-Code": "ABC123",
      Cookie: "edgeever_session=token",
    });
  });
});
