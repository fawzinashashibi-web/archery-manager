import assert from "node:assert/strict";
import test from "node:test";
import { verifySignupChallenge } from "../lib/security/turnstile";

const env = process.env as Record<string, string | undefined>;

const originalSiteKey = env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const originalSecretKey = env.TURNSTILE_SECRET_KEY;
const originalSiteUrl = env.NEXT_PUBLIC_SITE_URL;
const originalNodeEnv = env.NODE_ENV;
const originalFetch = globalThis.fetch;

function restoreEnvironment() {
  if (originalSiteKey === undefined) delete env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  else env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = originalSiteKey;
  if (originalSecretKey === undefined) delete env.TURNSTILE_SECRET_KEY;
  else env.TURNSTILE_SECRET_KEY = originalSecretKey;
  if (originalSiteUrl === undefined) delete env.NEXT_PUBLIC_SITE_URL;
  else env.NEXT_PUBLIC_SITE_URL = originalSiteUrl;
  if (originalNodeEnv === undefined) delete env.NODE_ENV;
  else env.NODE_ENV = originalNodeEnv;
  globalThis.fetch = originalFetch;
}

test("allows local signup without Turnstile but blocks production signup", async () => {
  delete env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  delete env.TURNSTILE_SECRET_KEY;
  env.NODE_ENV = "test";
  assert.equal(await verifySignupChallenge(""), true);

  env.NODE_ENV = "production";
  assert.equal(await verifySignupChallenge(""), false);
  restoreEnvironment();
});

test("fails closed when only one Turnstile key is configured", async () => {
  env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "public";
  delete env.TURNSTILE_SECRET_KEY;
  assert.equal(await verifySignupChallenge("token"), false);
  restoreEnvironment();
});

test("rejects missing and oversized tokens", async () => {
  env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "public";
  env.TURNSTILE_SECRET_KEY = "secret";
  assert.equal(await verifySignupChallenge(""), false);
  assert.equal(await verifySignupChallenge("x".repeat(2049)), false);
  restoreEnvironment();
});

test("accepts only a successful signup action from the configured hostname", async () => {
  env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "public";
  env.TURNSTILE_SECRET_KEY = "secret";
  env.NEXT_PUBLIC_SITE_URL = "https://archery.example";
  let requestBody = "";
  globalThis.fetch = async (_input, init) => {
    requestBody = String(init?.body ?? "");
    return new Response(JSON.stringify({
      success: true,
      action: "signup",
      hostname: "archery.example",
    }), { status: 200, headers: { "content-type": "application/json" } });
  };

  assert.equal(await verifySignupChallenge("valid-token"), true);
  assert.match(requestBody, /response=valid-token/);
  restoreEnvironment();
});

test("rejects invalid action, hostname, HTTP errors and verification outages", async () => {
  env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "public";
  env.TURNSTILE_SECRET_KEY = "secret";
  env.NEXT_PUBLIC_SITE_URL = "https://archery.example";
  globalThis.fetch = async () => new Response(JSON.stringify({
    success: true,
    action: "login",
    hostname: "archery.example",
  }), { status: 200 });
  assert.equal(await verifySignupChallenge("token"), false);

  globalThis.fetch = async () => new Response(JSON.stringify({
    success: true,
    action: "signup",
    hostname: "attacker.example",
  }), { status: 200 });
  assert.equal(await verifySignupChallenge("token"), false);

  globalThis.fetch = async () => new Response("unavailable", { status: 503 });
  assert.equal(await verifySignupChallenge("token"), false);

  globalThis.fetch = async () => { throw new Error("network unavailable"); };
  assert.equal(await verifySignupChallenge("token"), false);
  restoreEnvironment();
});
