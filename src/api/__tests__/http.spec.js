// Session expiry handling in the API client (audit: failed refresh left the
// user stranded; a wrong password showed "No refresh token").
import { describe, it, expect, vi, beforeEach } from "vitest";
import axios from "axios";

const router = {
  currentRoute: { value: { name: "orders", fullPath: "/orders?day=1" } },
  replace: vi.fn(),
};
vi.mock("../../router", () => ({ default: router }));

const auth = { setTokens: vi.fn(), clearTokens: vi.fn() };
vi.mock("../../stores/auth", () => ({ useAuthStore: () => auth }));

const { default: http } = await import("../http");

// Fake server: answers by URL; `seen` records the Authorization header used.
let routes;
let seen;
http.defaults.adapter = async (config) => {
  seen.push([config.url, config.headers?.Authorization]);
  const reply = routes[config.url]?.(config) ?? { status: 404, data: {} };
  const res = { ...reply, headers: {}, config, statusText: "" };
  if (reply.status >= 400) {
    const e = new axios.AxiosError("fail", "ERR_BAD_RESPONSE", config, {}, res);
    throw e;
  }
  return res;
};

function axiosErr(status) {
  const res = status ? { status, data: { detail: "nope" }, headers: {}, config: {} } : undefined;
  return new axios.AxiosError("fail", status ? "ERR_BAD_RESPONSE" : "ERR_NETWORK", {}, {}, res);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  router.replace.mockReset();
  auth.setTokens.mockReset();
  auth.clearTokens.mockReset();
  seen = [];
  routes = {};
  vi.restoreAllMocks();
});

describe("API client session handling", () => {
  it("wrong password shows the server's message, no refresh attempt", async () => {
    routes["/auth/login"] = () => ({ status: 401, data: { detail: "Invalid credentials" } });
    const post = vi.spyOn(axios, "post");
    const err = await http.post("/auth/login", {}).catch((e) => e);
    expect(err.response.data.detail).toBe("Invalid credentials");
    expect(post).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("refreshes an expired access token and retries", async () => {
    localStorage.setItem("access_token", "old");
    localStorage.setItem("refresh_token", "r1");
    routes["/orders"] = (c) =>
      c.headers.Authorization === "Bearer new" ? { status: 200, data: ["ok"] } : { status: 401, data: {} };
    vi.spyOn(axios, "post").mockResolvedValue({ data: { access_token: "new", refresh_token: "r2" } });
    const res = await http.get("/orders");
    expect(res.data).toEqual(["ok"]);
    expect(localStorage.getItem("refresh_token")).toBe("r2");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("refresh refused: clears the session and goes to login, coming back after", async () => {
    localStorage.setItem("access_token", "old");
    localStorage.setItem("refresh_token", "revoked");
    routes["/orders"] = () => ({ status: 401, data: {} });
    vi.spyOn(axios, "post").mockRejectedValue(axiosErr(401));
    await http.get("/orders").catch(() => {});
    expect(localStorage.getItem("refresh_token")).toBeNull();
    expect(auth.clearTokens).toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith({ name: "login", query: { redirect: "/orders?day=1" } });
  });

  it("no refresh token: goes to login", async () => {
    routes["/orders"] = () => ({ status: 401, data: {} });
    await http.get("/orders").catch(() => {});
    expect(router.replace).toHaveBeenCalled();
  });

  it("network failure during refresh keeps the session", async () => {
    localStorage.setItem("access_token", "old");
    localStorage.setItem("refresh_token", "r1");
    routes["/orders"] = () => ({ status: 401, data: {} });
    vi.spyOn(axios, "post").mockRejectedValue(axiosErr(0));
    await http.get("/orders").catch(() => {});
    expect(localStorage.getItem("refresh_token")).toBe("r1");
    expect(router.replace).not.toHaveBeenCalled();
  });
});
