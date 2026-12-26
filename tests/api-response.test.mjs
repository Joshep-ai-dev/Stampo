import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const filename = require.resolve("../services/api.ts");
const compiled = ts.transpileModule(readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const apiModule = new Module(filename);
let storedToken = null;
apiModule.require = (name) => name === "react-native" ? { Platform: { OS: "android" } } : ({
  storeAuthToken: async (token) => { storedToken = token; },
  getStoredAuthToken: async () => storedToken,
  deleteStoredAuthToken: async () => { storedToken = null; },
});
apiModule._compile(compiled, filename);
const { api, ApiError } = apiModule.exports;

test("signup and email sign-in persist a session for the same Passport", async () => {
  const originalFetch = globalThis.fetch;
  const user = { id: "member-1", name: "Avery", email: "avery@example.com" };
  const calls = [];
  try {
    globalThis.fetch = async (url, options) => {
      const path = new URL(url).pathname.split("/members/")[1];
      calls.push({ path, authorization: options.headers.Authorization, ...(path === "signup" ? { body: JSON.parse(options.body) } : {}) });
      if (path === "logout") return new Response(null, { status: 204 });
      if (path === "sign-in/code") return Response.json({ message: "Check your email" });
      if (path === "current") return Response.json(user);
      return Response.json({ user, token: path === "signup" ? "signup-token" : "sign-in-token" });
    };

    assert.deepEqual(await api.signup(user.name, user.email, " INVITE123 "), user);
    assert.equal(storedToken, "signup-token");
    assert.deepEqual(await api.restoreSession(), user);
    await api.logout();
    assert.equal(storedToken, null);
    await api.requestSignInCode(user.email);
    assert.deepEqual(await api.verifySignInCode(user.email, "123456"), user);
    assert.equal(storedToken, "sign-in-token");
    assert.deepEqual(calls, [
      { path: "signup", authorization: undefined, body: { name: user.name, email: user.email, referralCode: "INVITE123" } },
      { path: "current", authorization: "Bearer signup-token" },
      { path: "logout", authorization: "Bearer signup-token" },
      { path: "sign-in/code", authorization: undefined },
      { path: "sign-in/verify", authorization: undefined },
    ]);
    await api.logout();
  } finally {
    globalThis.fetch = originalFetch;
  }
});
test("API handles JSON and HTML responses without exposing parser errors", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('<html>Proxy page</html>', { status: 200 });
    await assert.rejects(api.currentUser(), (error) =>
      error instanceof ApiError && error.message.includes("unexpected response"));
    globalThis.fetch = async () => new Response('<html>Unavailable</html>', { status: 503 });
    await assert.rejects(api.currentUser(), (error) =>
      error instanceof ApiError && error.status === 503 && error.message.includes("temporarily unavailable"));
    globalThis.fetch = async () => new Response(JSON.stringify({
      message: "Invalid input", errors: { code: ["This code has expired."] },
    }), { status: 422 });
    await assert.rejects(api.currentUser(), (error) => error.message === "This code has expired.");
    globalThis.fetch = async () => new Response(JSON.stringify({ id: "member-1" }));
    assert.deepEqual(await api.currentUser(), { id: "member-1" });
    globalThis.fetch = async () => new Response(null, { status: 204 });
    assert.equal(await api.deleteVisit("visit-1"), undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
