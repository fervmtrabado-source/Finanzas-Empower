const { createSessionCookie, clearSessionCookie, hasSession, safeEqual } = require("./lib/auth");

const FAILED_ATTEMPT_DELAY_MS = 1200;

exports.handler = async (event) => {
  // GET: el frontend pregunta si la sesión sigue viva.
  if (event.httpMethod === "GET") {
    return json(200, { authenticated: hasSession(event) });
  }

  if (event.httpMethod === "DELETE") {
    return {
      statusCode: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Set-Cookie": clearSessionCookie(),
      },
      body: JSON.stringify({ authenticated: false }),
    };
  }

  if (event.httpMethod !== "POST") {
    return json(405, { error: "Método no permitido." });
  }

  try {
    const expected = process.env.APP_PASSWORD;
    if (!expected) {
      return json(500, { error: "Falta configurar APP_PASSWORD en Netlify." });
    }

    const { password } = JSON.parse(event.body || "{}");

    if (!safeEqual(password, expected)) {
      await wait(FAILED_ATTEMPT_DELAY_MS);
      return json(401, { error: "Contraseña incorrecta." });
    }

    return {
      statusCode: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Set-Cookie": createSessionCookie(),
      },
      body: JSON.stringify({ authenticated: true }),
    };
  } catch (error) {
    return json(500, { error: error.message });
  }
};

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function json(statusCode, body) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    body: JSON.stringify(body),
  };
}
