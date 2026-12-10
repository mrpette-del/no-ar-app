import handler from "../netlify/functions/profile.mjs";

// Vercel: reaproveita a mesma função (Request -> Response).
export default { fetch: (request) => handler(request) };
