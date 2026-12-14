import assert from "node:assert/strict";
import test from "node:test";
import worker from "./worker.mjs";

const origin = "https://leo.github.io";
const env = {
  ALLOWED_ORIGIN: origin,
  GITHUB_REPOSITORY: "leo/farewell",
  GITHUB_TOKEN: "test-token",
  TURNSTILE_SECRET: "test-secret"
};

function createRequest(payload, requestOrigin = origin) {
  return new Request("https://guestbook.example/submit", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Origin": requestOrigin
    },
    body: JSON.stringify(payload)
  });
}

test("rejects requests from an unexpected origin", async () => {
  const response = await worker.fetch(createRequest({}, "https://attacker.example"), env);
  assert.equal(response.status, 403);
});

test("accepts a verified note and dispatches it to GitHub", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  let dispatch;
  globalThis.fetch = async (url, options) => {
    if (url === "https://challenges.cloudflare.com/turnstile/v0/siteverify") {
      return new Response(JSON.stringify({
        success: true,
        hostname: "leo.github.io",
        action: "farewell_message"
      }), { status: 200 });
    }

    assert.equal(url, "https://api.github.com/repos/leo/farewell/dispatches");
    assert.equal(options.headers.Authorization, "Bearer test-token");
    dispatch = JSON.parse(options.body);
    return new Response(null, { status: 204 });
  };

  const response = await worker.fetch(createRequest({
    name: "A teammate",
    message: "All the best, Leo!",
    turnstileToken: "verified-token"
  }), env);

  assert.equal(response.status, 202);
  assert.equal(dispatch.event_type, "publish_farewell_message");
  assert.equal(dispatch.client_payload.name, "A teammate");
  assert.equal(dispatch.client_payload.message, "All the best, Leo!");
  assert.match(dispatch.client_payload.id, /^[0-9a-f-]{36}$/);
});

test("does not dispatch notes that fail Turnstile verification", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  globalThis.fetch = async () => new Response(JSON.stringify({
    success: false,
    hostname: "leo.github.io",
    action: "farewell_message"
  }), { status: 200 });

  const response = await worker.fetch(createRequest({
    name: "A teammate",
    message: "All the best, Leo!",
    turnstileToken: "invalid-token"
  }), env);

  assert.equal(response.status, 403);
  assert.match((await response.json()).error, /Anti-spam verification failed/);
});

test("rejects messages that exceed the input limit before dispatch", async () => {
  const response = await worker.fetch(createRequest({
    name: "A teammate",
    message: "x".repeat(501),
    turnstileToken: "verified-token"
  }), env);

  assert.equal(response.status, 400);
});
