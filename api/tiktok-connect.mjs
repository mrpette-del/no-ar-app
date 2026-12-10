import handler from "../netlify/functions/tiktok-connect.mjs";

// Vercel: reaproveita a mesma função (Request -> Response).
export default { fetch: (request) => handler(request) };
