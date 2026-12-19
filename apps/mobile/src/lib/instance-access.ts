import { resolveInstanceUrlInput } from "@edgeever/shared/mobile-native";

export const INVALID_INSTANCE_SHARE_CODE_MESSAGE = "分享码格式无效：只能包含可见 ASCII 字符，且不能有空格。";

/** WorkBuddy share gateways reject every request that lacks the share code. */
export const SHARE_CODE_HEADER = "X-Share-Code";
/**
 * The same gateways strip `Authorization`, so behind one the session token
 * travels as the cookie the server already accepts.
 */
export const SESSION_COOKIE_NAME = "edgeever_session";
const SHARE_CODE_QUERY_PARAMETER = "sharecode";

export type InstanceAccess = {
  baseUrl: string;
  /** Empty for an instance that is not behind a share gateway. */
  shareCode: string;
};

export type InstanceCredentials = {
  shareCode?: string | null;
  token?: string | null;
};

const readShareCode = (query: string) => {
  for (const pair of query.split("&")) {
    const [name, value = ""] = pair.split("=", 2);
    if (name.toLowerCase() !== SHARE_CODE_QUERY_PARAMETER) {
      continue;
    }
    try {
      return decodeURIComponent(value.replace(/\+/g, " ")).trim();
    } catch {
      return "";
    }
  }
  return "";
};

/** A pasted share link (`https://<instance>/?sharecode=...`); null for any other input. */
export const parseInstanceShareLink = (value: string): InstanceAccess | null => {
  const typed = value.trim();
  if (!typed) {
    return null;
  }
  const withProtocol = /^https?:\/\//i.test(typed) ? typed : `https://${typed}`;
  const [, scheme = "", origin = "", rest = ""] = /^(https?):\/\/([^/?#]+)([^#]*)/i.exec(withProtocol) ?? [];
  const queryStart = rest.indexOf("?");
  if (queryStart === -1) {
    return null;
  }
  const shareCode = readShareCode(rest.slice(queryStart + 1));
  if (!shareCode) {
    return null;
  }
  // A share link points at the instance root; any path belongs to the shared web app.
  return { baseUrl: `${scheme}://${origin}`, shareCode };
};

const isValidShareCode = (value: string) => /^[\x21-\x7e]+$/.test(value);

/** Normalizes the instance address and resolves the share code: a pasted share link wins over the typed code. */
export const resolveInstanceAccess = (baseUrl: string, shareCode?: string | null): InstanceAccess => {
  const typed = resolveInstanceUrlInput(baseUrl).trim();
  if (!typed) {
    return { baseUrl: "", shareCode: "" };
  }
  const resolvedShareCode = (parseInstanceShareLink(typed)?.shareCode || shareCode || "").trim();
  // The code becomes a request header, so line breaks and other control characters are never accepted.
  if (resolvedShareCode && !isValidShareCode(resolvedShareCode)) {
    throw new Error(INVALID_INSTANCE_SHARE_CODE_MESSAGE);
  }
  const shareLink = parseInstanceShareLink(typed);
  const withProtocol = /^https?:\/\//i.test(typed) ? typed : `https://${typed}`;
  return {
    baseUrl: (shareLink?.baseUrl ?? withProtocol).replace(/[?#].*$/, "").replace(/\/+$/, ""),
    shareCode: resolvedShareCode,
  };
};

/** Extra headers every request to a share-gated instance needs; `undefined` leaves ordinary instances untouched. */
export const getInstanceAccessHeaders = ({ shareCode, token }: InstanceCredentials): Record<string, string> | undefined => {
  const code = shareCode?.trim();
  if (!code) {
    return undefined;
  }
  return {
    [SHARE_CODE_HEADER]: code,
    ...(token ? { Cookie: `${SESSION_COOKIE_NAME}=${token}` } : {}),
  };
};

/** Auth headers for instance requests made outside the client transport (images, downloads, video). */
export const buildInstanceResourceHeaders = ({ shareCode, token }: InstanceCredentials): Record<string, string> | undefined => {
  const accessHeaders = getInstanceAccessHeaders({ shareCode, token });
  if (!token && !accessHeaders) {
    return undefined;
  }
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...accessHeaders,
  };
};
