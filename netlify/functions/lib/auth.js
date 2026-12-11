const crypto = require("crypto");

const SESSION_HOURS = 24 * 60; // 60 dias
const COOKIE_NAME = "fe_session";

function getSigningSecret() {
  const secret = process.env.APP_SESSION_SECRET || process.env.MAKE_SHARED_SECRET;
  if (!secret) {
    throw new Error("Falta configurar APP_SESSION_SECRET en Netlify.");
  }
  return secret;
}

function sign(value) {
  return crypto.createHmac("sha256", getSigningSecret()).update(String(value)).digest("hex");
}

function safeEqual(a, b) {
  const bufferA = Buffer.from(String(a == null ? "" : a));
  const bufferB = Buffer.from(String(b == null ? "" : b));
  if (bufferA.length === 0 || bufferA.length !== bufferB.length) return false;
  return crypto.timingSafeEqual(bufferA, bufferB);
}

function getHeader(event, name) {
  const headers = event.headers || {};
  const lower = name.toLowerCase();
  const found = Object.keys(headers).find((key) => key.toLowerCase() === lower);
  return found ? headers[found] : undefined;
}

// ---------- Sesión del navegador (Maggie) ----------

function createSessionCookie() {
  const expiresAt = Date.now() + SESSION_HOURS * 60 * 60 * 1000;
  const value = `${expiresAt}.${sign(`session|${expiresAt}`)}`;
  return [
    `${COOKIE_NAME}=${value}`,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    `Max-Age=${SESSION_HOURS * 60 * 60}`,
  ].join("; ");
}

function clearSessionCookie() {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

function hasSession(event) {
  try {
    const cookieHeader = getHeader(event, "cookie") || "";
    const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`));
    if (!match) return false;

    const [expiresAt, signature] = decodeURIComponent(match[1]).split(".");
    if (!expiresAt || !signature) return false;
    if (!Number(expiresAt) || Number(expiresAt) < Date.now()) return false;

    return safeEqual(signature, sign(`session|${expiresAt}`));
  } catch (error) {
    return false;
  }
}

// ---------- Llave compartida (Make) ----------

function hasSharedSecret(event) {
  try {
    const expected = process.env.MAKE_SHARED_SECRET;
    if (!expected) return false;
    const provided = getHeader(event, "x-make-secret") || event.queryStringParameters?.secret;
    return safeEqual(provided, expected);
  } catch (error) {
    return false;
  }
}

// ---------- Guardas ----------

function unauthorized(message = "No autorizado.") {
  return {
    statusCode: 401,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    body: JSON.stringify({ error: message }),
  };
}

// Navegador con sesión iniciada, o Make con su llave.
function requireAccess(event) {
  if (hasSession(event) || hasSharedSecret(event)) return null;
  return unauthorized();
}

// Solo Make (o una prueba con la llave).
function requireSharedSecret(event) {
  if (hasSharedSecret(event)) return null;
  if (!process.env.MAKE_SHARED_SECRET) {
    return unauthorized("Falta configurar MAKE_SHARED_SECRET en Netlify.");
  }
  return unauthorized();
}

// ---------- Firma de ligas de un solo propósito (botones del correo) ----------

function signPayload(payload) {
  return sign(`link|${payload}`).slice(0, 32);
}

function verifyPayload(payload, signature) {
  try {
    return safeEqual(signature, signPayload(payload));
  } catch (error) {
    return false;
  }
}

module.exports = {
  COOKIE_NAME,
  SESSION_HOURS,
  clearSessionCookie,
  createSessionCookie,
  hasSession,
  hasSharedSecret,
  requireAccess,
  requireSharedSecret,
  safeEqual,
  signPayload,
  unauthorized,
  verifyPayload,
};
