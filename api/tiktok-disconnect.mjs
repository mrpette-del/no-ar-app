import handler from "../netlify/functions/tiktok-disconnect.mjs";

// Vercel: reaproveita a mesma função (Request -> Response).
export default { fetch: (request) => handler(request) };
