import handler from "../netlify/functions/instagram-disconnect.mjs";

// Vercel: reaproveita a mesma função (Request -> Response).
export default { fetch: (request) => handler(request) };
