const MAX_BODY_BYTES = 4096;
const MAX_NAME_LENGTH = 60;
const MAX_MESSAGE_LENGTH = 500;
const TURNSTILE_ACTION = "farewell_message";

function jsonResponse(origin, status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
      "Vary": "Origin"
    }
  });
}

function cleanText(value, maxLength) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (
    text.length === 0 ||
    text.length > maxLength ||
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(text)
  ) {
    return null;
  }
  return text;
}

async function verifyTurnstile(token, request, env) {
  const body = new URLSearchParams({
    secret: env.TURNSTILE_SECRET,
    response: token
  });
  const clientIp = request.headers.get("CF-Connecting-IP");
  if (clientIp) body.set("remoteip", clientIp);

  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body
  });
  if (!response.ok) return false;

  const result = await response.json();
  const hostname = new URL(env.ALLOWED_ORIGIN).hostname;
  return result.success === true &&
    result.hostname === hostname &&
    result.action === TURNSTILE_ACTION;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    if (!origin || origin !== env.ALLOWED_ORIGIN) {
      return new Response("Forbidden", { status: 403 });
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Max-Age": "86400",
          "Vary": "Origin"
        }
      });
    }

    if (request.method !== "POST" || new URL(request.url).pathname !== "/submit") {
      return jsonResponse(origin, 405, { error: "Method not allowed." });
    }

    if (!env.GITHUB_TOKEN || !env.TURNSTILE_SECRET || !env.GITHUB_REPOSITORY) {
      return jsonResponse(origin, 503, { error: "The guestbook service is not configured." });
    }

    const contentLength = Number(request.headers.get("Content-Length") || 0);
    if (contentLength > MAX_BODY_BYTES) {
      return jsonResponse(origin, 413, { error: "Submission is too large." });
    }

    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
      return jsonResponse(origin, 413, { error: "Submission is too large." });
    }

    let data;
    try {
      data = JSON.parse(rawBody);
    } catch {
      return jsonResponse(origin, 400, { error: "Submission must be valid JSON." });
    }

    const submittedName = data && data.name !== undefined ? data.name : "";
    const name = submittedName === "" ? "" : cleanText(submittedName, MAX_NAME_LENGTH);
    const message = cleanText(data && data.message, MAX_MESSAGE_LENGTH);
    const turnstileToken = cleanText(data && data.turnstileToken, 2048);
    if (name === null || message === null || turnstileToken === null) {
      return jsonResponse(origin, 400, { error: "Enter a name of up to 60 characters and a message of up to 500 characters." });
    }

    let verified;
    try {
      verified = await verifyTurnstile(turnstileToken, request, env);
    } catch (error) {
      console.error("Turnstile verification request failed.", error);
      return jsonResponse(origin, 502, { error: "Could not verify the submission. Please try again." });
    }
    if (!verified) {
      return jsonResponse(origin, 403, { error: "Anti-spam verification failed. Please try again." });
    }

    const repository = env.GITHUB_REPOSITORY;
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) {
      return jsonResponse(origin, 503, { error: "The guestbook repository is not configured correctly." });
    }

    const payload = {
      event_type: "publish_farewell_message",
      client_payload: {
        id: crypto.randomUUID(),
        name: name || "Anonymous",
        message,
        submittedAt: new Date().toISOString()
      }
    };

    let githubResponse;
    try {
      githubResponse = await fetch(`https://api.github.com/repos/${repository}/dispatches`, {
        method: "POST",
        headers: {
          "Accept": "application/vnd.github+json",
          "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
          "Content-Type": "application/json",
          "User-Agent": "leo-farewell-guestbook",
          "X-GitHub-Api-Version": "2022-11-28"
        },
        body: JSON.stringify(payload)
      });
    } catch (error) {
      console.error("GitHub dispatch request failed.", error);
      return jsonResponse(origin, 502, { error: "Could not submit your message. Please try again." });
    }

    if (!githubResponse.ok) {
      console.error("GitHub dispatch returned status", githubResponse.status);
      return jsonResponse(origin, 502, { error: "Could not submit your message. Please try again." });
    }

    return jsonResponse(origin, 202, { message: "Your message was submitted." });
  }
};
